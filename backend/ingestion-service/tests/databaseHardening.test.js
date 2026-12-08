import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import {
  COLLECTION_INDEXES,
  COLLECTION_VALIDATORS,
  COLLECTIONS,
  DAY4_MIGRATION_KEY,
  DEPRECATED_COLLECTION_INDEXES,
  DatabaseOperationError,
  DEFAULT_MONGO_OPTIONS,
  MongoConnectionError,
  MongoIngestionRepository,
  applyDay4HardeningMigration,
  auditDatabaseState,
  closeMongoClient,
  connectMongo,
  ensureMongoCollectionsAndIndexes,
  getCollectionValidator,
  pingMongo,
  rollbackDay4HardeningMigration,
  sanitizeMongoUri,
  validateExistingDocuments
} from '../src/index.js';

describe('Day 4 MongoDB Hardening, Schema Validators, Index Optimization & Lifecycle', () => {
  afterEach(async () => {
    await closeMongoClient();
  });

  it('defines strict $jsonSchema validators for all 14 canonical collections with numeric/date rules', () => {
    const allCollections = Object.values(COLLECTIONS).sort();
    assert.equal(allCollections.length, 14);
    assert.deepEqual(Object.keys(COLLECTION_VALIDATORS).sort(), allCollections);

    for (const collectionName of allCollections) {
      const validator = getCollectionValidator(collectionName);
      assert.ok(validator?.$jsonSchema, `${collectionName} missing $jsonSchema`);
      assert.equal(validator.$jsonSchema.bsonType, 'object');
      assert.ok(Array.isArray(validator.$jsonSchema.required));
      assert.ok(validator.$jsonSchema.required.length > 0);
    }

    const jobProps = COLLECTION_VALIDATORS[COLLECTIONS.JOB_POSTINGS].$jsonSchema.properties;
    assert.deepEqual(jobProps.vacancyCount, { bsonType: ['int', 'long'], minimum: 0 });
    assert.ok(jobProps.postingDate.pattern.includes('\\d{4}-\\d{2}-\\d{2}'));

    const capProps = COLLECTION_VALIDATORS[COLLECTIONS.TRAINING_CAPACITY].$jsonSchema.properties;
    assert.equal(capProps.reportingPeriod.pattern, '^\\d{4}-(0[1-9]|1[0-2])$');
    assert.deepEqual(capProps.availableSeats, { bsonType: ['int', 'long'], minimum: 0 });

    const candSchema = COLLECTION_VALIDATORS[COLLECTIONS.SKILLED_CANDIDATES].$jsonSchema;
    for (const counterField of [
      'certifiedCandidatesCount',
      'trainingGraduatesCount',
      'availableJobSeekersCount',
      'activelySeekingCount',
      'employedWorkersCount'
    ]) {
      assert.ok(candSchema.required.includes(counterField));
      assert.deepEqual(candSchema.properties[counterField], { bsonType: ['int', 'long'], minimum: 0 });
    }
  });

  it('defines 51 custom indexes including partial string indexes and query-aligned compounds', () => {
    const totalCustom = Object.values(COLLECTION_INDEXES).reduce((acc, list) => acc + list.length, 0);
    assert.equal(totalCustom, 51);

    const districtLgd = COLLECTION_INDEXES[COLLECTIONS.DISTRICTS].find(
      (i) => i.name === 'idx_lgd_code_partial'
    );
    assert.equal(districtLgd.unique, true);
    assert.deepEqual(districtLgd.partialFilterExpression, { lgdCode: { $type: 'string' } });

    const geoRefLgd = COLLECTION_INDEXES[COLLECTIONS.GEOGRAPHY_REFERENCE].find(
      (i) => i.name === 'idx_ref_lgd_code_partial'
    );
    assert.equal(geoRefLgd.unique, true);
    assert.deepEqual(geoRefLgd.partialFilterExpression, { lgdCode: { $type: 'string' } });

    assert.ok(
      COLLECTION_INDEXES[COLLECTIONS.JOB_POSTINGS].some(
        (i) => i.name === 'idx_job_state_sector_date'
      )
    );
    assert.ok(
      COLLECTION_INDEXES[COLLECTIONS.TRAINING_CAPACITY].some(
        (i) => i.name === 'idx_cap_state_period_sector'
      )
    );
    assert.ok(
      COLLECTION_INDEXES[COLLECTIONS.SKILLED_CANDIDATES].some(
        (i) => i.name === 'idx_cand_status_district_period'
      )
    );
  });

  it('ensureMongoCollectionsAndIndexes applies collMod validators, drops deprecated sparse indexes, and passes partialFilterExpression', async () => {
    const collModCalls = [];
    const droppedCalls = [];
    const createdIndexCalls = [];

    const existingList = Object.values(COLLECTIONS).map((name) => ({ name }));
    const mockDb = {
      listCollections: () => ({ toArray: async () => existingList }),
      createCollection: async () => {
        throw new Error('Should not call createCollection when collection already exists');
      },
      command: async (cmd) => {
        collModCalls.push(cmd);
        return { ok: 1 };
      },
      collection: (name) => ({
        indexes: async () => {
          const legacy = DEPRECATED_COLLECTION_INDEXES[name] || [];
          return [
            { name: '_id_', key: { _id: 1 } },
            ...legacy.map((legacyName) => ({ name: legacyName, key: { legacy: 1 }, sparse: true }))
          ];
        },
        dropIndex: async (indexName) => {
          droppedCalls.push({ collection: name, indexName });
        },
        createIndex: async (key, options) => {
          createdIndexCalls.push({ collection: name, key, options });
        }
      })
    };

    const summary = await ensureMongoCollectionsAndIndexes(mockDb);

    assert.equal(summary.length, 14);
    assert.equal(collModCalls.length, 14);
    assert.ok(collModCalls.every((c) => c.validationLevel === 'strict' && c.validationAction === 'error'));
    assert.equal(droppedCalls.length, 7);
    assert.equal(createdIndexCalls.length, 51);
    const partialCall = createdIndexCalls.find((c) => c.options.name === 'idx_lgd_code_partial');
    assert.deepEqual(partialCall.options.partialFilterExpression, { lgdCode: { $type: 'string' } });
  });

  it('validates existing documents before migration, aborts on violations, and supports reversible rollback', async () => {
    const commands = [];
    const dropped = [];
    const upserts = [];

    const makeMockDb = ({ invalidCount = 0 } = {}) => ({
      databaseName: 'nexus_lmis_test',
      listCollections: () => ({
        toArray: async () =>
          Object.values(COLLECTIONS).map((name) => ({
            name,
            options: {
              validator: COLLECTION_VALIDATORS[name],
              validationLevel: 'strict',
              validationAction: 'error'
            }
          }))
      }),
      createCollection: async () => {},
      command: async (cmd) => {
        commands.push(cmd);
        return { ok: 1 };
      },
      collection: (name) => ({
        countDocuments: async (filter) => {
          if (filter?.$nor) {
            return name === COLLECTIONS.JOB_POSTINGS ? invalidCount : 0;
          }
          return 5;
        },
        indexes: async () => [
          { name: '_id_', key: { _id: 1 } },
          ...(COLLECTION_INDEXES[name] || []).map((idx) => ({
            name: idx.name,
            key: idx.key,
            unique: Boolean(idx.unique),
            partialFilterExpression: idx.partialFilterExpression
          }))
        ],
        dropIndex: async (indexName) => {
          dropped.push({ collection: name, indexName });
        },
        createIndex: async () => {},
        updateOne: async (filter, update) => {
          upserts.push({ collection: name, filter, update });
          return { acknowledged: true };
        }
      })
    });

    await assert.rejects(
      () => applyDay4HardeningMigration(makeMockDb({ invalidCount: 2 })),
      /Pre-migration schema validation failed for 2 document/
    );

    const healthyDb = makeMockDb({ invalidCount: 0 });
    const preCheck = await validateExistingDocuments(healthyDb);
    assert.equal(preCheck.invalidDocumentsTotal, 0);

    const applied = await applyDay4HardeningMigration(healthyDb);
    assert.equal(applied.status, 'applied');
    assert.equal(applied.audit.validatorsActive, 14);
    assert.equal(applied.audit.totalCustomIndexes, 51);
    assert.equal(upserts[0].filter.key, DAY4_MIGRATION_KEY);

    const audit = await auditDatabaseState(healthyDb);
    assert.equal(audit.canonicalCollectionCount, 14);

    const rolledBack = await rollbackDay4HardeningMigration(healthyDb);
    assert.equal(rolledBack.status, 'rolled_back');
    assert.ok(commands.some((c) => c.validationLevel === 'off'));
    assert.equal(dropped.length, 5);
  });

  it('MongoIngestionRepository wraps unexpected DB errors cleanly while preserving E11000 idempotency', async () => {
    assert.throws(() => new MongoIngestionRepository(null), TypeError);

    const nonDupErrorDb = {
      collection: () => ({
        find: () => ({
          toArray: async () => {
            throw new Error('network socket closed');
          }
        }),
        bulkWrite: async () => {
          throw new Error('primary stepped down');
        },
        insertOne: async () => {
          const err = new Error('write concern timeout');
          err.code = 64;
          throw err;
        }
      })
    };

    const repo = new MongoIngestionRepository(nonDupErrorDb);
    await assert.rejects(
      () => repo.findExistingDedupKeys(COLLECTIONS.JOB_POSTINGS, ['k1']),
      (err) => err instanceof DatabaseOperationError && err.operation === 'findExistingDedupKeys'
    );
    await assert.rejects(
      () => repo.insertIdempotentRecords(COLLECTIONS.JOB_POSTINGS, [{ jobRecordId: '1', dedupKey: 'k1' }]),
      (err) => err instanceof DatabaseOperationError && err.operation === 'insertIdempotentRecords'
    );
    await assert.rejects(
      () => repo.saveIngestionJob({ ingestionId: 'ING-ERR' }),
      (err) => err instanceof DatabaseOperationError && err.operation === 'saveIngestionJob'
    );
  });

  it('hardens connection pooling, URI credential redaction, failure wrapping, and clean close', async () => {
    assert.equal(
      sanitizeMongoUri('mongodb://nexus_admin:super_secret@mongodb:27017/nexus_lmis?authSource=admin'),
      'mongodb://***:***@mongodb:27017/nexus_lmis?authSource=admin'
    );
    assert.ok(DEFAULT_MONGO_OPTIONS.maxPoolSize >= 10);
    assert.ok(DEFAULT_MONGO_OPTIONS.serverSelectionTimeoutMS > 0);

    let connectCount = 0;
    let closeCount = 0;

    class MockHealthyClient {
      async connect() {
        connectCount += 1;
        return this;
      }
      db(name) {
        return {
          databaseName: name,
          command: async () => ({ ok: 1 })
        };
      }
      async close() {
        closeCount += 1;
      }
    }

    const first = connectMongo('mongodb://user:pass@localhost:27017/nexus_lmis', 'nexus_lmis', {
      ClientClass: MockHealthyClient
    });
    const second = connectMongo('mongodb://user:pass@localhost:27017/nexus_lmis', 'nexus_lmis', {
      ClientClass: MockHealthyClient
    });
    const [res1, res2] = await Promise.all([first, second]);
    assert.equal(connectCount, 1);
    assert.equal(res1.client, res2.client);
    assert.equal(await pingMongo('mongodb://user:pass@localhost:27017/nexus_lmis', 'nexus_lmis'), 'up');

    await closeMongoClient();
    assert.equal(closeCount, 1);

    class MockFailingClient {
      async connect() {
        throw new Error('ECONNREFUSED 127.0.0.1:27017');
      }
      async close() {
        closeCount += 1;
      }
    }

    await assert.rejects(
      () =>
        connectMongo('mongodb://admin:topsecret@bad-host:27017/nexus_lmis', 'nexus_lmis', {
          ClientClass: MockFailingClient
        }),
      (err) =>
        err instanceof MongoConnectionError &&
        !err.message.includes('topsecret') &&
        err.message.includes('***:***')
    );
  });
});
