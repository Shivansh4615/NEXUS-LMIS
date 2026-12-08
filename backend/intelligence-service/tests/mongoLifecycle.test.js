import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import {
  DEFAULT_MONGO_OPTIONS,
  closeMongoClient,
  getConnectedMongoClient,
  pingMongo
} from '../src/config/mongo.js';
import { SystemMetadataRepository } from '../src/repositories/systemMetadataRepository.js';
import { AppError } from '../src/utils/AppError.js';

describe('Intelligence Service MongoDB Connection Lifecycle & Repository Hardening', () => {
  afterEach(async () => {
    await closeMongoClient();
  });

  it('reuses a pooled singleton MongoClient across concurrent callers and closes cleanly', async () => {
    let connectCalls = 0;
    let closeCalls = 0;
    let pingCalls = 0;

    class MockMongoClient {
      async connect() {
        connectCalls += 1;
        return this;
      }
      db() {
        return {
          command: async (cmd) => {
            if (cmd.ping === 1) pingCalls += 1;
            return { ok: 1 };
          }
        };
      }
      async close() {
        closeCalls += 1;
      }
    }

    assert.ok(DEFAULT_MONGO_OPTIONS.maxPoolSize >= 5);
    assert.ok(DEFAULT_MONGO_OPTIONS.serverSelectionTimeoutMS > 0);

    const [c1, c2] = await Promise.all([
      getConnectedMongoClient({ ClientClass: MockMongoClient, uri: 'mongodb://mock:27017/test' }),
      getConnectedMongoClient({ ClientClass: MockMongoClient, uri: 'mongodb://mock:27017/test' })
    ]);

    assert.equal(connectCalls, 1);
    assert.equal(c1, c2);

    const status = await pingMongo({
      clientProvider: () => Promise.resolve(c1),
      dbName: 'nexus_lmis'
    });
    assert.equal(status, 'up');
    assert.equal(pingCalls, 1);

    await closeMongoClient();
    assert.equal(closeCalls, 1);
  });

  it('pingMongo resets singleton state and returns unreachable on failure', async () => {
    let closeCalls = 0;

    class FailingMongoClient {
      async connect() {
        throw new Error('topology timeout');
      }
      async close() {
        closeCalls += 1;
      }
    }

    const status = await pingMongo({
      clientProvider: () =>
        getConnectedMongoClient({ ClientClass: FailingMongoClient, uri: 'mongodb://down:27017/test' })
    });

    assert.equal(status, 'unreachable');
    assert.equal(closeCalls, 1);
  });

  it('SystemMetadataRepository validates inputs, reads/upserts metadata, and wraps DB failures as AppError', async () => {
    const store = new Map();
    const mockClient = {
      db: () => ({
        collection: () => ({
          findOne: async ({ key }) => store.get(key) || null,
          updateOne: async ({ key }, { $set }) => {
            store.set(key, $set);
            return { acknowledged: true };
          }
        })
      })
    };

    const repo = new SystemMetadataRepository(async () => mockClient, 'nexus_lmis');
    await assert.rejects(() => repo.findByKey('   '), (err) => err instanceof AppError && err.statusCode === 400);

    await repo.upsertKey('schema_version', 'day-04');
    const found = await repo.findByKey('schema_version');
    assert.equal(found.value, 'day-04');

    const brokenRepo = new SystemMetadataRepository(async () => {
      throw new Error('socket reset');
    }, 'nexus_lmis');
    await assert.rejects(
      () => brokenRepo.findByKey('schema_version'),
      (err) => err instanceof AppError && err.statusCode === 503 && err.code === 'MONGODB_READ_ERROR'
    );
  });
});
