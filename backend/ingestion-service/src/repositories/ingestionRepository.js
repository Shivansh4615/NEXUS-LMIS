import { COLLECTIONS } from '../constants/collections.js';

/**
 * Isolated in-memory repository for unit tests and dry-run validation.
 */
export class InMemoryIngestionRepository {
  constructor() {
    this.collections = new Map();
    for (const name of Object.values(COLLECTIONS)) {
      this.collections.set(name, []);
    }
  }

  async findExistingDedupKeys(collectionName, dedupKeys) {
    const docs = this.collections.get(collectionName) || [];
    const existing = new Set(docs.map((doc) => doc.dedupKey));
    return new Set(dedupKeys.filter((key) => existing.has(key)));
  }

  async insertIdempotentRecords(collectionName, records) {
    if (!this.collections.has(collectionName)) {
      this.collections.set(collectionName, []);
    }
    const store = this.collections.get(collectionName);
    const existingKeys = new Set(store.map((doc) => doc.dedupKey));

    let insertedCount = 0;
    let duplicatesSkipped = 0;

    for (const record of records) {
      if (existingKeys.has(record.dedupKey)) {
        duplicatesSkipped += 1;
      } else {
        existingKeys.add(record.dedupKey);
        store.push(record);
        insertedCount += 1;
      }
    }

    return { insertedCount, duplicatesSkipped };
  }

  async upsertTaxonomyRecords(collectionName, idField, records) {
    if (!this.collections.has(collectionName)) {
      this.collections.set(collectionName, []);
    }
    const store = this.collections.get(collectionName);
    let upsertedCount = 0;
    for (const rec of records) {
      const idx = store.findIndex((item) => item[idField] === rec[idField]);
      if (idx === -1) {
        store.push(rec);
        upsertedCount += 1;
      } else {
        store[idx] = rec;
      }
    }
    return { upsertedCount };
  }

  async saveIngestionJob(jobRecord) {
    const jobs = this.collections.get(COLLECTIONS.INGESTION_JOBS);
    jobs.push(jobRecord);
    return jobRecord;
  }

  getCollection(collectionName) {
    return this.collections.get(collectionName) || [];
  }
}

/**
 * MongoDB-backed repository using $setOnInsert bulkWrite for database-level idempotency.
 */
export class MongoIngestionRepository {
  constructor(db) {
    this.db = db;
  }

  async findExistingDedupKeys(collectionName, dedupKeys) {
    if (dedupKeys.length === 0) return new Set();
    const cursor = this.db
      .collection(collectionName)
      .find({ dedupKey: { $in: dedupKeys } }, { projection: { dedupKey: 1, _id: 0 } });
    const docs = await cursor.toArray();
    return new Set(docs.map((d) => d.dedupKey));
  }

  async insertIdempotentRecords(collectionName, records) {
    if (records.length === 0) {
      return { insertedCount: 0, duplicatesSkipped: 0 };
    }

    const operations = records.map((record) => ({
      updateOne: {
        filter: { dedupKey: record.dedupKey },
        update: { $setOnInsert: record },
        upsert: true
      }
    }));

    const result = await this.db.collection(collectionName).bulkWrite(operations, { ordered: false });
    const insertedCount = result.upsertedCount || 0;
    const duplicatesSkipped = records.length - insertedCount;

    return { insertedCount, duplicatesSkipped };
  }

  async upsertTaxonomyRecords(collectionName, idField, records) {
    if (records.length === 0) return { upsertedCount: 0 };
    const operations = records.map((record) => ({
      updateOne: {
        filter: { [idField]: record[idField] },
        update: { $set: record },
        upsert: true
      }
    }));
    const result = await this.db.collection(collectionName).bulkWrite(operations, { ordered: false });
    return { upsertedCount: result.upsertedCount || 0 };
  }

  async saveIngestionJob(jobRecord) {
    await this.db.collection(COLLECTIONS.INGESTION_JOBS).insertOne(jobRecord);
    return jobRecord;
  }
}
