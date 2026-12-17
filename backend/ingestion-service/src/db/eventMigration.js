import { logger } from '../config/logger.js';
import {
  KAFKA_EVENT_COLLECTIONS,
  KAFKA_EVENT_INDEXES,
  KAFKA_EVENT_VALIDATORS
} from './eventProcessingSchema.js';

export const DAY7_MIGRATION_KEY = 'schema_migration_day_07';
export const DAY7_MIGRATION_VERSION = '2026.12.17-day7-v1';

export async function validateExistingEventDocuments(db) {
  const existingCollections = new Set(
    (await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name)
  );

  const details = [];
  let invalidDocumentsTotal = 0;

  for (const collectionName of Object.values(KAFKA_EVENT_COLLECTIONS)) {
    if (!existingCollections.has(collectionName)) {
      details.push({
        collection: collectionName,
        exists: false,
        totalDocuments: 0,
        invalidDocuments: 0
      });
      continue;
    }

    const validator = KAFKA_EVENT_VALIDATORS[collectionName];
    const collection = db.collection(collectionName);
    const totalDocuments = await collection.countDocuments({});
    const invalidDocuments = validator
      ? await collection.countDocuments({ $nor: [validator] })
      : 0;

    invalidDocumentsTotal += invalidDocuments;
    details.push({
      collection: collectionName,
      exists: true,
      totalDocuments,
      invalidDocuments
    });
  }

  return {
    totalCollections: Object.values(KAFKA_EVENT_COLLECTIONS).length,
    invalidDocumentsTotal,
    details
  };
}

export async function ensureEventCollectionsAndIndexes(
  db,
  { applyValidators = true, validationLevel = 'strict', validationAction = 'error' } = {}
) {
  if (!db || typeof db.collection !== 'function' || typeof db.listCollections !== 'function') {
    throw new TypeError('ensureEventCollectionsAndIndexes requires a valid MongoDB Db instance');
  }

  const existingCollections = new Set(
    (await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name)
  );
  const supportsDbCommand = typeof db.command === 'function';
  const summary = [];

  for (const [collectionName, indexes] of Object.entries(KAFKA_EVENT_INDEXES)) {
    const validator = applyValidators ? KAFKA_EVENT_VALIDATORS[collectionName] : null;
    let validatorApplied = false;

    if (!existingCollections.has(collectionName)) {
      await db.createCollection(
        collectionName,
        validator ? { validator, validationLevel, validationAction } : undefined
      );
      validatorApplied = Boolean(validator);
    } else if (validator && supportsDbCommand) {
      await db.command({
        collMod: collectionName,
        validator,
        validationLevel,
        validationAction
      });
      validatorApplied = true;
    }

    const collection = db.collection(collectionName);
    const createdIndexes = [];

    for (const indexSpec of indexes) {
      const options = { name: indexSpec.name };
      if (indexSpec.unique) options.unique = true;
      await collection.createIndex(indexSpec.key, options);
      createdIndexes.push(indexSpec.name);
    }

    summary.push({
      collection: collectionName,
      validatorApplied,
      indexesEnsured: createdIndexes
    });
  }

  logger.info('Ensured MongoDB Day 7 event processing collection and indexes', {
    collectionCount: summary.length
  });

  return summary;
}

export async function auditEventDatabaseState(db) {
  const collectionInfos = await db.listCollections({}).toArray();
  const infoMap = new Map(collectionInfos.map((info) => [info.name, info]));
  const compliance = await validateExistingEventDocuments(db);

  const collections = [];
  let validatorsActive = 0;
  let totalCustomIndexes = 0;
  let totalAllIndexes = 0;

  for (const collectionName of Object.values(KAFKA_EVENT_COLLECTIONS)) {
    const info = infoMap.get(collectionName);
    const complianceRow = compliance.details.find((d) => d.collection === collectionName);
    const indexes = info ? await db.collection(collectionName).indexes() : [];
    const customIndexes = indexes.filter((idx) => idx.name !== '_id_');

    totalCustomIndexes += customIndexes.length;
    totalAllIndexes += indexes.length;

    const hasValidator = Boolean(info?.options?.validator?.$jsonSchema);
    if (hasValidator) validatorsActive += 1;

    collections.push({
      collection: collectionName,
      exists: Boolean(info),
      hasValidator,
      validationLevel: info?.options?.validationLevel || null,
      validationAction: info?.options?.validationAction || null,
      documentCount: complianceRow?.totalDocuments ?? 0,
      invalidDocuments: complianceRow?.invalidDocuments ?? 0,
      customIndexCount: customIndexes.length,
      totalIndexCount: indexes.length,
      customIndexNames: customIndexes.map((idx) => idx.name)
    });
  }

  return {
    databaseName: db.databaseName,
    eventCollectionCount: Object.values(KAFKA_EVENT_COLLECTIONS).length,
    validatorsActive,
    totalCustomIndexes,
    totalAllIndexes,
    invalidDocumentsTotal: compliance.invalidDocumentsTotal,
    collections
  };
}

export async function applyDay7EventMigration(db) {
  const preCheck = await validateExistingEventDocuments(db);
  if (preCheck.invalidDocumentsTotal > 0) {
    const failing = preCheck.details.filter((d) => d.invalidDocuments > 0);
    throw new Error(
      `Pre-migration Day 7 event validation failed for ${preCheck.invalidDocumentsTotal} document(s): ${JSON.stringify(failing)}`
    );
  }

  await ensureEventCollectionsAndIndexes(db, {
    applyValidators: true,
    validationLevel: 'strict',
    validationAction: 'error'
  });

  const postAudit = await auditEventDatabaseState(db);
  const appliedAt = new Date();

  await db.collection('system_metadata').updateOne(
    { key: DAY7_MIGRATION_KEY },
    {
      $set: {
        key: DAY7_MIGRATION_KEY,
        version: DAY7_MIGRATION_VERSION,
        status: 'applied',
        eventCollectionCount: postAudit.eventCollectionCount,
        validatorsActive: postAudit.validatorsActive,
        totalCustomIndexes: postAudit.totalCustomIndexes,
        updatedAt: appliedAt
      },
      $setOnInsert: {
        appliedAt
      }
    },
    { upsert: true }
  );

  return {
    migrationKey: DAY7_MIGRATION_KEY,
    version: DAY7_MIGRATION_VERSION,
    status: 'applied',
    audit: postAudit
  };
}

/**
 * Safely rolls back Day 7 event validator tightening without deleting event records.
 */
export async function rollbackDay7EventMigration(db) {
  const existingCollections = new Set(
    (await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name)
  );
  const supportsDbCommand = typeof db.command === 'function';
  const colName = KAFKA_EVENT_COLLECTIONS.EVENT_PROCESSING_RECORDS;
  const nonUniqueIndexes = ['idx_evt_ingestion_status', 'idx_evt_status_received', 'idx_evt_correlation'];
  const droppedIndexes = [];

  if (existingCollections.has(colName)) {
    const col = db.collection(colName);
    const existingIdx = await col.indexes();
    const idxNames = new Set(existingIdx.map((i) => i.name));

    for (const indexName of nonUniqueIndexes) {
      if (idxNames.has(indexName)) {
        await col.dropIndex(indexName);
        droppedIndexes.push(indexName);
      }
    }

    if (supportsDbCommand) {
      await db.command({
        collMod: colName,
        validator: {},
        validationLevel: 'off',
        validationAction: 'warn'
      });
    }
  }

  await db.collection('system_metadata').updateOne(
    { key: DAY7_MIGRATION_KEY },
    {
      $set: {
        key: DAY7_MIGRATION_KEY,
        version: DAY7_MIGRATION_VERSION,
        status: 'rolled_back',
        rolledBackAt: new Date()
      }
    },
    { upsert: true }
  );

  return {
    migrationKey: DAY7_MIGRATION_KEY,
    status: 'rolled_back',
    droppedIndexes,
    dataPreserved: true
  };
}
