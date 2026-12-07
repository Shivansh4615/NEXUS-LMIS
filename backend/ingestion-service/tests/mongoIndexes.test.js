import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  COLLECTION_INDEXES,
  COLLECTIONS,
  MongoIngestionRepository,
  ensureMongoCollectionsAndIndexes
} from '../src/index.js';

describe('MongoDB Collections, Indexes & Idempotent Persistence', () => {
  it('defines all 10 required domain collections with unique and compound indexes', () => {
    const expectedCollections = [
      COLLECTIONS.DISTRICTS,
      COLLECTIONS.SECTORS,
      COLLECTIONS.TRADES,
      COLLECTIONS.JOB_POSTINGS,
      COLLECTIONS.TRAINING_CENTRES,
      COLLECTIONS.TRAINING_CAPACITY,
      COLLECTIONS.SKILLED_CANDIDATES,
      COLLECTIONS.HISTORICAL_DEMAND,
      COLLECTIONS.DATA_SOURCES,
      COLLECTIONS.INGESTION_JOBS,
      COLLECTIONS.GEOGRAPHY_REFERENCE,
      COLLECTIONS.SECTOR_REFERENCE,
      COLLECTIONS.TRADE_REFERENCE,
      COLLECTIONS.NORMALIZATION_JOBS
    ];

    assert.deepEqual(Object.keys(COLLECTION_INDEXES).sort(), expectedCollections.sort());
    assert.ok(COLLECTION_INDEXES[COLLECTIONS.JOB_POSTINGS].some((i) => i.unique && i.key.dedupKey === 1));
    assert.ok(
      COLLECTION_INDEXES[COLLECTIONS.HISTORICAL_DEMAND].some(
        (i) => i.key.districtId === 1 && i.key.tradeId === 1 && i.key.reportingPeriod === 1
      )
    );
  });

  it('ensureMongoCollectionsAndIndexes creates missing collections and applies all indexes', async () => {
    const createdCollections = [];
    const createdIndexes = [];

    const mockDb = {
      listCollections: () => ({
        toArray: async () => [{ name: COLLECTIONS.DISTRICTS }]
      }),
      createCollection: async (name) => {
        createdCollections.push(name);
      },
      collection: (name) => ({
        createIndex: async (key, options) => {
          createdIndexes.push({ collection: name, key, options });
        }
      })
    };

    const summary = await ensureMongoCollectionsAndIndexes(mockDb);

    assert.equal(summary.length, 14);
    assert.equal(createdCollections.length, 13);
    assert.ok(!createdCollections.includes(COLLECTIONS.DISTRICTS));
    assert.ok(createdIndexes.some((idx) => idx.collection === COLLECTIONS.JOB_POSTINGS && idx.options.unique));
  });

  it('MongoIngestionRepository uses $setOnInsert bulkWrite for idempotent persistence', async () => {
    const capturedBulkOps = [];
    const insertedJobs = [];

    const mockDb = {
      collection: (name) => ({
        find: () => ({
          toArray: async () => [{ dedupKey: 'existing-key' }]
        }),
        bulkWrite: async (ops, options) => {
          capturedBulkOps.push({ name, ops, options });
          return { upsertedCount: ops.length };
        },
        insertOne: async (doc) => {
          insertedJobs.push({ name, doc });
          return { acknowledged: true };
        }
      })
    };

    const repo = new MongoIngestionRepository(mockDb);
    const existing = await repo.findExistingDedupKeys(COLLECTIONS.JOB_POSTINGS, ['existing-key', 'new-key']);
    assert.equal(existing.has('existing-key'), true);
    assert.equal(existing.has('new-key'), false);

    const writeRes = await repo.insertIdempotentRecords(COLLECTIONS.JOB_POSTINGS, [
      { jobRecordId: 'JOB-1', dedupKey: 'new-key' }
    ]);
    assert.equal(writeRes.insertedCount, 1);
    assert.equal(writeRes.duplicatesSkipped, 0);
    assert.equal(capturedBulkOps[0].ops[0].updateOne.update.$setOnInsert.jobRecordId, 'JOB-1');
    assert.equal(capturedBulkOps[0].ops[0].updateOne.upsert, true);

    await repo.saveIngestionJob({ ingestionId: 'ING-1' });
    assert.equal(insertedJobs[0].name, COLLECTIONS.INGESTION_JOBS);
  });

  it('MongoIngestionRepository handles concurrent E11000 bulkWrite duplicate races gracefully', async () => {
    const duplicateRaceError = Object.assign(new Error('E11000 duplicate key error'), {
      name: 'MongoBulkWriteError',
      code: 11000,
      writeErrors: [{ code: 11000, index: 1 }],
      result: {
        upsertedCount: 1,
        getUpsertedIds: () => [{ index: 0, _id: 'mock-id-0' }]
      }
    });

    const mockDb = {
      collection: () => ({
        bulkWrite: async () => {
          throw duplicateRaceError;
        }
      })
    };

    const repo = new MongoIngestionRepository(mockDb);
    const res = await repo.insertIdempotentRecords(COLLECTIONS.JOB_POSTINGS, [
      { jobRecordId: 'JOB-1', dedupKey: 'k1' },
      { jobRecordId: 'JOB-2', dedupKey: 'k2' }
    ]);

    assert.equal(res.insertedCount, 1);
    assert.equal(res.duplicatesSkipped, 1);
    assert.equal(res.insertedRecords.length, 1);
    assert.equal(res.insertedRecords[0].jobRecordId, 'JOB-1');
  });
});
