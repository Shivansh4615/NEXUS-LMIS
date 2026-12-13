import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import {
  DEFAULT_MONGO_OPTIONS,
  MongoConnectionError,
  closeMongoClient,
  getConnectedMongoClient,
  sanitizeMongoUri
} from '../src/config/mongo.js';
import {
  DAY6_MIGRATION_KEY,
  applyDay6AuthMigration,
  auditAuthDatabaseState,
  ensureAuthCollectionsAndIndexes,
  rollbackDay6AuthMigration,
  validateExistingAuthDocuments
} from '../src/db/authMigration.js';
import { AUTH_COLLECTIONS, AUTH_INDEXES, AUTH_VALIDATORS } from '../src/db/authSchemas.js';
import { MongoRefreshTokenRepository } from '../src/repositories/refreshTokenRepository.js';
import { MongoUserRepository } from '../src/repositories/userRepository.js';

describe('Day 6 Auth MongoDB Schemas, Indexes, Migrations & Repositories', () => {
  afterEach(async () => {
    await closeMongoClient();
  });

  it('defines strict $jsonSchema validators and 9 indexes (unique, partial googleSub, TTL expiresAt)', () => {
    assert.deepEqual(Object.keys(AUTH_VALIDATORS).sort(), ['refresh_tokens', 'users']);
    assert.equal(AUTH_VALIDATORS.users.$jsonSchema.bsonType, 'object');
    assert.equal(
      AUTH_VALIDATORS.refresh_tokens.$jsonSchema.properties.tokenHash.pattern,
      '^[a-f0-9]{64}$'
    );

    const totalIndexes = Object.values(AUTH_INDEXES).reduce((acc, list) => acc + list.length, 0);
    assert.equal(totalIndexes, 9);

    const googleSubIndex = AUTH_INDEXES.users.find((i) => i.name === 'uniq_user_google_sub_partial');
    assert.equal(googleSubIndex.unique, true);
    assert.deepEqual(googleSubIndex.partialFilterExpression, { googleSub: { $type: 'string' } });

    const ttlIndex = AUTH_INDEXES.refresh_tokens.find((i) => i.name === 'idx_refresh_expires_ttl');
    assert.equal(ttlIndex.expireAfterSeconds, 0);
  });

  it('applies Day 6 migration idempotently, aborts on invalid pre-existing docs, and supports rollback', async () => {
    const commands = [];
    const createdCollections = [];
    const createdIndexes = [];
    const upserts = [];

    const makeMockDb = ({ existing = false, invalidCount = 0 } = {}) => ({
      databaseName: 'nexus_lmis_test',
      listCollections: () => ({
        toArray: async () =>
          existing
            ? Object.values(AUTH_COLLECTIONS).map((name) => ({
                name,
                options: {
                  validator: AUTH_VALIDATORS[name],
                  validationLevel: 'strict',
                  validationAction: 'error'
                }
              }))
            : []
      }),
      createCollection: async (name) => {
        createdCollections.push(name);
      },
      command: async (cmd) => {
        commands.push(cmd);
        return { ok: 1 };
      },
      collection: (name) => ({
        countDocuments: async (filter) =>
          filter?.$nor ? (name === AUTH_COLLECTIONS.USERS ? invalidCount : 0) : 1,
        indexes: async () => [
          { name: '_id_', key: { _id: 1 } },
          ...(AUTH_INDEXES[name] || [])
        ],
        createIndex: async (key, options) => {
          createdIndexes.push({ collection: name, key, options });
        },
        updateOne: async (filter, update) => {
          upserts.push({ collection: name, filter, update });
          return { acknowledged: true };
        }
      })
    });

    await assert.rejects(
      () => applyDay6AuthMigration(makeMockDb({ existing: true, invalidCount: 1 })),
      /Pre-migration auth validation failed for 1 document/
    );

    const freshDb = makeMockDb({ existing: false, invalidCount: 0 });
    const summary = await ensureAuthCollectionsAndIndexes(freshDb);
    assert.equal(summary.length, 2);
    assert.equal(createdCollections.length, 2);
    assert.equal(createdIndexes.length, 9);

    const existingDb = makeMockDb({ existing: true, invalidCount: 0 });
    const preCheck = await validateExistingAuthDocuments(existingDb);
    assert.equal(preCheck.invalidDocumentsTotal, 0);

    const applied = await applyDay6AuthMigration(existingDb);
    assert.equal(applied.status, 'applied');
    assert.equal(applied.audit.validatorsActive, 2);
    assert.equal(applied.audit.totalCustomIndexes, 9);
    assert.equal(upserts[0].filter.key, DAY6_MIGRATION_KEY);

    const audit = await auditAuthDatabaseState(existingDb);
    assert.equal(audit.authCollectionCount, 2);

    const rolledBack = await rollbackDay6AuthMigration(existingDb);
    assert.equal(rolledBack.status, 'rolled_back');
    assert.ok(commands.some((c) => c.validationLevel === 'off'));
  });

  it('MongoUserRepository & MongoRefreshTokenRepository handle duplicates and atomic rotation safely', async () => {
    const userRepo = new MongoUserRepository(async () => ({
      collection: () => ({
        insertOne: async () => {
          const err = new Error('E11000 duplicate key');
          err.code = 11000;
          err.keyPattern = { email: 1 };
          throw err;
        }
      })
    }));

    await assert.rejects(
      () => userRepo.createUser({ email: 'dup@example.com' }),
      (err) => err.statusCode === 409 && err.code === 'EMAIL_ALREADY_EXISTS'
    );

    const refreshRepo = new MongoRefreshTokenRepository(async () => ({
      collection: () => ({
        countDocuments: async () => 0,
        updateOne: async (_filter) => ({ modifiedCount: 0 }),
        updateMany: async () => ({ modifiedCount: 1 })
      })
    }));

    const rotRes = await refreshRepo.rotateToken({
      oldTokenHash: 'a'.repeat(64),
      newTokenDoc: { tokenId: 'next', tokenFamilyId: 'fam-1' }
    });
    assert.equal(rotRes.rotated, false);

    // Post-insert compromise fence must catch mid-rotation family compromise and fail rotation
    let callNum = 0;
    const midRaceRepo = new MongoRefreshTokenRepository(async () => ({
      collection: () => ({
        countDocuments: async () => {
          callNum += 1;
          return callNum === 1 ? 0 : 1;
        },
        updateOne: async (filter) => {
          assert.ok(filter.expiresAt?.$gt instanceof Date);
          return { modifiedCount: 1 };
        },
        insertOne: async () => ({ acknowledged: true }),
        updateMany: async () => ({ modifiedCount: 1 })
      })
    }));
    const raceOutcome = await midRaceRepo.rotateToken({
      oldTokenHash: 'a'.repeat(64),
      newTokenDoc: { tokenId: 'next', tokenFamilyId: 'fam-2', tokenHash: 'b'.repeat(64) }
    });
    assert.equal(raceOutcome.rotated, false);
  });

  it('hardens gateway MongoClient singleton pooling, URI redaction, and failure cleanup', async () => {
    assert.equal(
      sanitizeMongoUri('mongodb://admin:top_secret@mongodb:27017/nexus_lmis?authSource=admin'),
      'mongodb://***:***@mongodb:27017/nexus_lmis?authSource=admin'
    );
    assert.ok(DEFAULT_MONGO_OPTIONS.maxPoolSize >= 10);

    let connectCount = 0;
    class HealthyClient {
      async connect() {
        connectCount += 1;
        return this;
      }
      async close() {}
    }

    const [c1, c2] = await Promise.all([
      getConnectedMongoClient({ ClientClass: HealthyClient, uri: 'mongodb://u:p@host:27017/db' }),
      getConnectedMongoClient({ ClientClass: HealthyClient, uri: 'mongodb://u:p@host:27017/db' })
    ]);
    assert.equal(connectCount, 1);
    assert.equal(c1, c2);

    await closeMongoClient();

    class FailingClient {
      async connect() {
        throw new Error('ECONNREFUSED');
      }
      async close() {}
    }

    await assert.rejects(
      () =>
        getConnectedMongoClient({
          ClientClass: FailingClient,
          uri: 'mongodb://admin:secret_pw@down-host:27017/db'
        }),
      (err) => err instanceof MongoConnectionError && !err.message.includes('secret_pw')
    );
  });
});
