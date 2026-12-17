import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DAY7_MIGRATION_KEY,
  KAFKA_EVENT_COLLECTIONS,
  KAFKA_EVENT_INDEXES,
  KAFKA_EVENT_VALIDATORS,
  MongoEventProcessingRepository,
  applyDay7EventMigration,
  rollbackDay7EventMigration
} from '../src/index.js';

function createMockDb({ initialDocs = [], initialCollections = [], failUnique = false } = {}) {
  const store = new Map();
  for (const name of initialCollections) {
    store.set(name, { docs: [], indexes: [{ key: { _id: 1 }, name: '_id_' }], options: {} });
  }
  if (!store.has('system_metadata')) {
    store.set('system_metadata', { docs: [], indexes: [{ key: { _id: 1 }, name: '_id_' }], options: {} });
  }
  if (initialDocs.length > 0) {
    store.set(KAFKA_EVENT_COLLECTIONS.EVENT_PROCESSING_RECORDS, {
      docs: [...initialDocs],
      indexes: [{ key: { _id: 1 }, name: '_id_' }],
      options: {}
    });
  }

  return {
    databaseName: 'nexus_lmis_test',
    store,
    listCollections(filter = {}, opts = {}) {
      return {
        toArray: async () =>
          Array.from(store.entries()).map(([name, meta]) =>
            opts.nameOnly ? { name } : { name, options: meta.options }
          )
      };
    },
    async createCollection(name, options = {}) {
      store.set(name, { docs: [], indexes: [{ key: { _id: 1 }, name: '_id_' }], options });
    },
    async command(cmd) {
      if (cmd.collMod && store.has(cmd.collMod)) {
        const entry = store.get(cmd.collMod);
        entry.options = {
          validator: cmd.validator,
          validationLevel: cmd.validationLevel,
          validationAction: cmd.validationAction
        };
      }
      return { ok: 1 };
    },
    collection(name) {
      if (!store.has(name)) {
        store.set(name, { docs: [], indexes: [{ key: { _id: 1 }, name: '_id_' }], options: {} });
      }
      const entry = store.get(name);
      return {
        indexes: async () => entry.indexes,
        createIndex: async (key, options) => {
          if (!entry.indexes.some((i) => i.name === options.name)) {
            entry.indexes.push({ key, ...options });
          }
          return options.name;
        },
        dropIndex: async (indexName) => {
          entry.indexes = entry.indexes.filter((i) => i.name !== indexName);
        },
        countDocuments: async (query = {}) => {
          if (query.$nor) {
            return entry.docs.filter((d) => !d.eventId || !d.correlationId).length;
          }
          return entry.docs.length;
        },
        find: () => ({
          sort: () => ({ limit: () => ({ toArray: async () => entry.docs }) })
        }),
        findOne: async (filter) =>
          entry.docs.find((d) => d.eventId === filter.eventId) || null,
        updateOne: async (filter, update, opts = {}) => {
          const idx = entry.docs.findIndex((d) =>
            Object.entries(filter).every(([k, v]) => d[k] === v)
          );
          if (idx === -1 && opts.upsert) {
            entry.docs.push({ ...(update.$setOnInsert || {}), ...(update.$set || {}) });
          } else if (idx !== -1) {
            entry.docs[idx] = { ...entry.docs[idx], ...(update.$set || {}) };
          }
        },
        findOneAndUpdate: async (filter, update) => {
          if (failUnique) {
            const err = new Error('E11000 duplicate key error');
            err.code = 11000;
            throw err;
          }
          const idx = entry.docs.findIndex((d) => d.eventId === filter.eventId);
          if (idx === -1) {
            const doc = {
              ...(update.$setOnInsert || {}),
              ...(update.$set || {}),
              attemptCount: 1
            };
            entry.docs.push(doc);
            return doc;
          }
          entry.docs[idx] = {
            ...entry.docs[idx],
            ...(update.$set || {}),
            attemptCount: (entry.docs[idx].attemptCount || 0) + (update.$inc?.attemptCount || 0)
          };
          return entry.docs[idx];
        }
      };
    }
  };
}

describe('Day 7 Event Processing MongoDB Schemas, Indexes & Migration', () => {
  it('defines strict $jsonSchema validator and 4 indexes for event_processing_records', () => {
    const schema =
      KAFKA_EVENT_VALIDATORS[KAFKA_EVENT_COLLECTIONS.EVENT_PROCESSING_RECORDS].$jsonSchema;
    assert.deepEqual(schema.required, [
      'eventId',
      'ingestionId',
      'datasetId',
      'status',
      'attemptCount',
      'receivedAt',
      'correlationId',
      'isSynthetic'
    ]);
    assert.equal(KAFKA_EVENT_INDEXES[KAFKA_EVENT_COLLECTIONS.EVENT_PROCESSING_RECORDS].length, 4);
    assert.equal(
      KAFKA_EVENT_INDEXES[KAFKA_EVENT_COLLECTIONS.EVENT_PROCESSING_RECORDS][0].unique,
      true
    );
  });

  it('applies idempotent migration, aborts on invalid pre-existing docs, and supports safe rollback', async () => {
    const dirtyDb = createMockDb({
      initialCollections: [KAFKA_EVENT_COLLECTIONS.EVENT_PROCESSING_RECORDS],
      initialDocs: [{ brokenDoc: true }]
    });
    await assert.rejects(() => applyDay7EventMigration(dirtyDb), /Pre-migration Day 7/);

    const cleanDb = createMockDb();
    const first = await applyDay7EventMigration(cleanDb);
    assert.equal(first.status, 'applied');
    assert.equal(first.audit.validatorsActive, 1);
    assert.equal(first.audit.totalCustomIndexes, 4);

    // Preserve unique index & event data on rollback
    const col = cleanDb.collection(KAFKA_EVENT_COLLECTIONS.EVENT_PROCESSING_RECORDS);
    await col.updateOne({ eventId: 'evt-1' }, { $set: { eventId: 'evt-1' } }, { upsert: true });

    const rollback = await rollbackDay7EventMigration(cleanDb);
    assert.equal(rollback.status, 'rolled_back');
    assert.equal(rollback.dataPreserved, true);
    assert.equal(rollback.droppedIndexes.length, 3);
    assert.ok(cleanDb.store.get('system_metadata').docs.some((d) => d.key === DAY7_MIGRATION_KEY));
  });

  it('MongoEventProcessingRepository inspects existing document when E11000 conflict occurs on claim', async () => {
    const db = createMockDb({
      initialCollections: [KAFKA_EVENT_COLLECTIONS.EVENT_PROCESSING_RECORDS],
      initialDocs: [{ eventId: 'evt-done', status: 'completed' }],
      failUnique: true
    });
    const repo = new MongoEventProcessingRepository(db);
    const res = await repo.claimEvent({
      eventId: 'evt-done',
      ingestionId: 'ING-123',
      datasetId: 'job_demand',
      correlationId: 'corr-1'
    });
    assert.equal(res.outcome, 'already_completed');
  });
});
