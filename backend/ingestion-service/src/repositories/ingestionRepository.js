import { COLLECTIONS } from '../constants/collections.js';

export class DatabaseOperationError extends Error {
  constructor(operation, collection, message, cause) {
    super(`MongoDB ${operation} failed on ${collection}: ${message}`);
    this.name = 'DatabaseOperationError';
    this.code = 'DATABASE_OPERATION_ERROR';
    this.operation = operation;
    this.collection = collection;
    if (cause) this.cause = cause;
  }
}

/**
 * In-memory repository implementing the same interface as MongoIngestionRepository
 * for offline testing and fallback validation.
 */
export class InMemoryIngestionRepository {
  constructor() {
    this.collections = new Map();
  }

  _getMap(collectionName) {
    if (!this.collections.has(collectionName)) {
      this.collections.set(collectionName, new Map());
    }
    return this.collections.get(collectionName);
  }

  async findExistingDedupKeys(collectionName, dedupKeys) {
    const store = this._getMap(collectionName);
    const existing = new Set();
    for (const key of dedupKeys) {
      if (store.has(key)) {
        existing.add(key);
      }
    }
    return existing;
  }

  async insertIdempotentRecords(collectionName, records) {
    const store = this._getMap(collectionName);
    let insertedCount = 0;
    let duplicatesSkipped = 0;
    const insertedRecords = [];

    for (const record of records) {
      if (store.has(record.dedupKey)) {
        duplicatesSkipped += 1;
        continue;
      }
      store.set(record.dedupKey, record);
      insertedRecords.push(record);
      insertedCount += 1;
    }

    return { insertedCount, duplicatesSkipped, insertedRecords };
  }

  async upsertTaxonomyRecords(collectionName, idField, records) {
    const store = this._getMap(collectionName);
    for (const record of records) {
      store.set(record[idField], record);
    }
    return { upsertedCount: records.length };
  }

  async saveIngestionJob(jobRecord) {
    const store = this._getMap(COLLECTIONS.INGESTION_JOBS);
    store.set(jobRecord.ingestionId, jobRecord);
    return jobRecord;
  }

  async saveNormalizationJob(jobRecord) {
    const store = this._getMap(COLLECTIONS.NORMALIZATION_JOBS);
    store.set(jobRecord.normalizationId, jobRecord);
    return jobRecord;
  }

  getCollection(collectionName) {
    return Array.from(this._getMap(collectionName).values());
  }
}

/**
 * MongoDB-backed repository using $setOnInsert bulkWrite for database-level idempotency
 * and structured error wrapping.
 */
export class MongoIngestionRepository {
  constructor(db) {
    if (!db || typeof db.collection !== 'function') {
      throw new TypeError('MongoIngestionRepository requires a valid MongoDB Db instance');
    }
    this.db = db;
  }

  async findExistingDedupKeys(collectionName, dedupKeys) {
    if (!Array.isArray(dedupKeys) || dedupKeys.length === 0) return new Set();

    try {
      const cursor = this.db
        .collection(collectionName)
        .find({ dedupKey: { $in: dedupKeys } }, { projection: { dedupKey: 1, _id: 0 } });
      const docs = await cursor.toArray();
      return new Set(docs.map((d) => d.dedupKey));
    } catch (error) {
      throw new DatabaseOperationError('findExistingDedupKeys', collectionName, error.message, error);
    }
  }

  async insertIdempotentRecords(collectionName, records) {
    if (!Array.isArray(records) || records.length === 0) {
      return { insertedCount: 0, duplicatesSkipped: 0, insertedRecords: [] };
    }

    const operations = records.map((record) => ({
      updateOne: {
        filter: { dedupKey: record.dedupKey },
        update: { $setOnInsert: record },
        upsert: true
      }
    }));

    try {
      const result = await this.db.collection(collectionName).bulkWrite(operations, { ordered: false });
      const insertedCount = result.upsertedCount || 0;
      const duplicatesSkipped = records.length - insertedCount;
      const upsertedIndices = new Set(Object.keys(result.upsertedIds || {}).map(Number));
      const insertedRecords =
        upsertedIndices.size > 0
          ? records.filter((_, idx) => upsertedIndices.has(idx))
          : insertedCount === records.length
          ? records
          : [];

      return { insertedCount, duplicatesSkipped, insertedRecords };
    } catch (error) {
      // Handle concurrent unique index race (E11000) cleanly without failing idempotency
      const writeErrors = error?.writeErrors || [];
      const isOnlyDuplicateKeyErrors =
        (error?.code === 11000 && writeErrors.length === 0) ||
        (writeErrors.length > 0 && writeErrors.every((we) => we.code === 11000));

      if (!isOnlyDuplicateKeyErrors) {
        throw new DatabaseOperationError('insertIdempotentRecords', collectionName, error.message, error);
      }

      const result = error.result;
      const insertedCount = result?.upsertedCount || 0;
      const duplicatesSkipped = records.length - insertedCount;
      const upsertedIds = result?.getUpsertedIds ? result.getUpsertedIds() : [];
      const upsertedIndices = new Set(upsertedIds.map((entry) => entry.index));
      const insertedRecords =
        upsertedIndices.size > 0
          ? records.filter((_, idx) => upsertedIndices.has(idx))
          : [];

      return { insertedCount, duplicatesSkipped, insertedRecords };
    }
  }

  async upsertTaxonomyRecords(collectionName, idField, records) {
    if (!Array.isArray(records) || records.length === 0) return { upsertedCount: 0 };

    const operations = records.map((record) => ({
      updateOne: {
        filter: { [idField]: record[idField] },
        update: { $set: record },
        upsert: true
      }
    }));

    try {
      const result = await this.db.collection(collectionName).bulkWrite(operations, { ordered: false });
      return { upsertedCount: result.upsertedCount || 0 };
    } catch (error) {
      throw new DatabaseOperationError('upsertTaxonomyRecords', collectionName, error.message, error);
    }
  }

  async saveIngestionJob(jobRecord) {
    try {
      await this.db.collection(COLLECTIONS.INGESTION_JOBS).insertOne(jobRecord);
      return jobRecord;
    } catch (error) {
      if (error?.code === 11000) {
        return jobRecord;
      }
      throw new DatabaseOperationError(
        'saveIngestionJob',
        COLLECTIONS.INGESTION_JOBS,
        error.message,
        error
      );
    }
  }

  async saveNormalizationJob(jobRecord) {
    try {
      await this.db.collection(COLLECTIONS.NORMALIZATION_JOBS).insertOne(jobRecord);
      return jobRecord;
    } catch (error) {
      if (error?.code === 11000) {
        return jobRecord;
      }
      throw new DatabaseOperationError(
        'saveNormalizationJob',
        COLLECTIONS.NORMALIZATION_JOBS,
        error.message,
        error
      );
    }
  }
}
