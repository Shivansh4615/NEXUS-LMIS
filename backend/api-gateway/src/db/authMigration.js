import { logger } from '../config/logger.js';
import { AUTH_COLLECTIONS, AUTH_INDEXES, AUTH_VALIDATORS } from './authSchemas.js';

export const DAY6_MIGRATION_KEY = 'schema_migration_day_06';
export const DAY6_MIGRATION_VERSION = '2026.12.13-day6-v1';

export async function validateExistingAuthDocuments(db) {
  const existingCollections = new Set(
    (await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name)
  );

  const details = [];
  let invalidDocumentsTotal = 0;

  for (const collectionName of Object.values(AUTH_COLLECTIONS)) {
    if (!existingCollections.has(collectionName)) {
      details.push({
        collection: collectionName,
        exists: false,
        totalDocuments: 0,
        invalidDocuments: 0
      });
      continue;
    }

    const validator = AUTH_VALIDATORS[collectionName];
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
    totalCollections: Object.values(AUTH_COLLECTIONS).length,
    invalidDocumentsTotal,
    details
  };
}

export async function ensureAuthCollectionsAndIndexes(
  db,
  { applyValidators = true, validationLevel = 'strict', validationAction = 'error' } = {}
) {
  if (!db || typeof db.collection !== 'function' || typeof db.listCollections !== 'function') {
    throw new TypeError('ensureAuthCollectionsAndIndexes requires a valid MongoDB Db instance');
  }

  const existingCollections = new Set(
    (await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name)
  );
  const supportsDbCommand = typeof db.command === 'function';
  const summary = [];

  for (const [collectionName, indexes] of Object.entries(AUTH_INDEXES)) {
    const validator = applyValidators ? AUTH_VALIDATORS[collectionName] : null;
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
      if (indexSpec.partialFilterExpression) {
        options.partialFilterExpression = indexSpec.partialFilterExpression;
      }
      if (typeof indexSpec.expireAfterSeconds === 'number') {
        options.expireAfterSeconds = indexSpec.expireAfterSeconds;
      }

      await collection.createIndex(indexSpec.key, options);
      createdIndexes.push(indexSpec.name);
    }

    summary.push({
      collection: collectionName,
      validatorApplied,
      indexesEnsured: createdIndexes
    });
  }

  logger.info('Ensured MongoDB Day 6 auth collections and indexes', {
    collectionCount: summary.length
  });

  return summary;
}

export async function auditAuthDatabaseState(db) {
  const collectionInfos = await db.listCollections({}).toArray();
  const infoMap = new Map(collectionInfos.map((info) => [info.name, info]));
  const compliance = await validateExistingAuthDocuments(db);

  const collections = [];
  let validatorsActive = 0;
  let totalCustomIndexes = 0;
  let totalAllIndexes = 0;

  for (const collectionName of Object.values(AUTH_COLLECTIONS)) {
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
    authCollectionCount: Object.values(AUTH_COLLECTIONS).length,
    validatorsActive,
    totalCustomIndexes,
    totalAllIndexes,
    invalidDocumentsTotal: compliance.invalidDocumentsTotal,
    collections
  };
}

export async function applyDay6AuthMigration(db) {
  const preCheck = await validateExistingAuthDocuments(db);
  if (preCheck.invalidDocumentsTotal > 0) {
    const failing = preCheck.details.filter((d) => d.invalidDocuments > 0);
    throw new Error(
      `Pre-migration auth validation failed for ${preCheck.invalidDocumentsTotal} document(s): ${JSON.stringify(failing)}`
    );
  }

  const setupSummary = await ensureAuthCollectionsAndIndexes(db);
  const audit = await auditAuthDatabaseState(db);
  const appliedAt = new Date();

  await db.collection('system_metadata').updateOne(
    { key: DAY6_MIGRATION_KEY },
    {
      $set: {
        key: DAY6_MIGRATION_KEY,
        value: JSON.stringify({
          version: DAY6_MIGRATION_VERSION,
          status: 'applied',
          authCollections: audit.authCollectionCount,
          validatorsActive: audit.validatorsActive,
          totalCustomIndexes: audit.totalCustomIndexes,
          appliedAt: appliedAt.toISOString()
        }),
        updatedAt: appliedAt
      }
    },
    { upsert: true }
  );

  return {
    status: 'applied',
    version: DAY6_MIGRATION_VERSION,
    setupSummary,
    audit
  };
}

export async function rollbackDay6AuthMigration(db) {
  const existingCollections = new Set(
    (await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name)
  );

  const revertedCollections = [];

  for (const collectionName of Object.values(AUTH_COLLECTIONS)) {
    if (!existingCollections.has(collectionName)) continue;

    await db.command({
      collMod: collectionName,
      validator: {},
      validationLevel: 'off'
    });

    revertedCollections.push({ collection: collectionName, validatorCleared: true });
  }

  const rolledBackAt = new Date();
  await db.collection('system_metadata').updateOne(
    { key: DAY6_MIGRATION_KEY },
    {
      $set: {
        key: DAY6_MIGRATION_KEY,
        value: JSON.stringify({
          version: DAY6_MIGRATION_VERSION,
          status: 'rolled_back',
          rolledBackAt: rolledBackAt.toISOString()
        }),
        updatedAt: rolledBackAt
      }
    },
    { upsert: true }
  );

  return {
    status: 'rolled_back',
    version: DAY6_MIGRATION_VERSION,
    revertedCollections
  };
}
