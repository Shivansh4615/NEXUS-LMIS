import {
  COLLECTION_INDEXES,
  COLLECTIONS
} from '../constants/collections.js';
import { COLLECTION_VALIDATORS } from '../constants/collectionValidators.js';
import { ensureMongoCollectionsAndIndexes } from './mongoSetupService.js';
import { logger } from '../config/logger.js';

export const DAY4_MIGRATION_KEY = 'schema_migration_day_04';
export const DAY4_MIGRATION_VERSION = '2026.12.08-day4-v1';

const DAY4_ADDED_INDEXES = {
  [COLLECTIONS.JOB_POSTINGS]: ['idx_job_state_sector_date'],
  [COLLECTIONS.TRAINING_CAPACITY]: ['idx_cap_state_period_sector', 'idx_cap_sector_period_district'],
  [COLLECTIONS.SKILLED_CANDIDATES]: ['idx_cand_state_period_sector', 'idx_cand_sector_period']
};

/**
 * Validates every existing document in existing canonical collections against its Day 4 $jsonSchema
 * without mutating any data.
 *
 * @param {import('mongodb').Db} db
 */
export async function validateExistingDocuments(db) {
  const existingCollections = new Set(
    (await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name)
  );

  const details = [];
  let invalidDocumentsTotal = 0;

  for (const collectionName of Object.values(COLLECTIONS)) {
    if (!existingCollections.has(collectionName)) {
      details.push({
        collection: collectionName,
        exists: false,
        totalDocuments: 0,
        invalidDocuments: 0
      });
      continue;
    }

    const validator = COLLECTION_VALIDATORS[collectionName];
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
    totalCollections: Object.values(COLLECTIONS).length,
    invalidDocumentsTotal,
    details
  };
}

/**
 * Audits live collections, validators, custom/total index counts, and schema compliance.
 * @param {import('mongodb').Db} db
 */
export async function auditDatabaseState(db) {
  const collectionInfos = await db.listCollections({}).toArray();
  const infoMap = new Map(collectionInfos.map((info) => [info.name, info]));
  const compliance = await validateExistingDocuments(db);

  const collections = [];
  let totalCustomIndexes = 0;
  let totalAllIndexes = 0;
  let validatorsActive = 0;

  for (const collectionName of Object.values(COLLECTIONS)) {
    const info = infoMap.get(collectionName);
    const complianceRow = compliance.details.find((d) => d.collection === collectionName);
    let indexes = [];
    if (info) {
      indexes = await db.collection(collectionName).indexes();
    }

    const customIndexes = indexes.filter((idx) => idx.name !== '_id_');
    totalCustomIndexes += customIndexes.length;
    totalAllIndexes += indexes.length;

    const hasValidator = Boolean(info?.options?.validator?.$jsonSchema);
    if (hasValidator) {
      validatorsActive += 1;
    }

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
    canonicalCollectionCount: Object.values(COLLECTIONS).length,
    validatorsActive,
    totalCustomIndexes,
    totalAllIndexes,
    invalidDocumentsTotal: compliance.invalidDocumentsTotal,
    collections
  };
}

/**
 * Applies Day 4 database hardening migration idempotently:
 * 1. Verifies 0 existing documents violate $jsonSchema
 * 2. Applies $jsonSchema validators and optimized/partial indexes
 * 3. Records schema migration state in system_metadata
 *
 * @param {import('mongodb').Db} db
 */
export async function applyDay4HardeningMigration(db) {
  const preCheck = await validateExistingDocuments(db);
  if (preCheck.invalidDocumentsTotal > 0) {
    const failing = preCheck.details.filter((d) => d.invalidDocuments > 0);
    throw new Error(
      `Pre-migration schema validation failed for ${preCheck.invalidDocumentsTotal} document(s): ${JSON.stringify(failing)}`
    );
  }

  const setupSummary = await ensureMongoCollectionsAndIndexes(db, {
    applyValidators: true,
    dropDeprecatedIndexes: true,
    validationLevel: 'strict',
    validationAction: 'error'
  });

  const postAudit = await auditDatabaseState(db);
  const appliedAt = new Date();

  await db.collection('system_metadata').updateOne(
    { key: DAY4_MIGRATION_KEY },
    {
      $set: {
        key: DAY4_MIGRATION_KEY,
        value: JSON.stringify({
          version: DAY4_MIGRATION_VERSION,
          status: 'applied',
          canonicalCollections: postAudit.canonicalCollectionCount,
          validatorsActive: postAudit.validatorsActive,
          totalCustomIndexes: postAudit.totalCustomIndexes,
          appliedAt: appliedAt.toISOString()
        }),
        updatedAt: appliedAt
      }
    },
    { upsert: true }
  );

  logger.info('Applied Day 4 MongoDB hardening migration', {
    version: DAY4_MIGRATION_VERSION,
    validatorsActive: postAudit.validatorsActive,
    totalCustomIndexes: postAudit.totalCustomIndexes
  });

  return {
    status: 'applied',
    version: DAY4_MIGRATION_VERSION,
    setupSummary,
    audit: postAudit
  };
}

/**
 * Reversible rollback helper:
 * - Clears $jsonSchema validators (sets validationLevel='off', validator={})
 * - Drops Day 4 added compound indexes without touching any domain documents
 *
 * @param {import('mongodb').Db} db
 */
export async function rollbackDay4HardeningMigration(db) {
  const existingCollections = new Set(
    (await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name)
  );

  const revertedCollections = [];

  for (const collectionName of Object.keys(COLLECTION_INDEXES)) {
    if (!existingCollections.has(collectionName)) {
      continue;
    }

    await db.command({
      collMod: collectionName,
      validator: {},
      validationLevel: 'off'
    });

    const collection = db.collection(collectionName);
    const currentIndexes = await collection.indexes();
    const currentNames = new Set(currentIndexes.map((idx) => idx.name));
    const droppedDay4Indexes = [];

    for (const indexName of DAY4_ADDED_INDEXES[collectionName] || []) {
      if (currentNames.has(indexName)) {
        await collection.dropIndex(indexName);
        droppedDay4Indexes.push(indexName);
      }
    }

    revertedCollections.push({
      collection: collectionName,
      validatorCleared: true,
      droppedDay4Indexes
    });
  }

  const rolledBackAt = new Date();
  await db.collection('system_metadata').updateOne(
    { key: DAY4_MIGRATION_KEY },
    {
      $set: {
        key: DAY4_MIGRATION_KEY,
        value: JSON.stringify({
          version: DAY4_MIGRATION_VERSION,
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
    version: DAY4_MIGRATION_VERSION,
    revertedCollections
  };
}
