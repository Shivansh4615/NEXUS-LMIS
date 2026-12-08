import { env } from '../config/env.js';
import { getConnectedMongoClient } from '../config/mongo.js';
import { SystemMetadataSchema } from '../models/systemMetadataModel.js';
import { AppError } from '../utils/AppError.js';

const COLLECTION = 'system_metadata';

export class SystemMetadataRepository {
  constructor(clientProvider = getConnectedMongoClient, dbName = env.mongoDbName) {
    if (typeof clientProvider !== 'function') {
      throw new TypeError('SystemMetadataRepository requires a clientProvider function');
    }
    this.clientProvider = clientProvider;
    this.dbName = dbName;
  }

  async _resolveCollection() {
    const client = await Promise.resolve(this.clientProvider());
    if (typeof client.db !== 'function') {
      throw new AppError('Invalid MongoDB client instance', 503, 'MONGODB_CLIENT_INVALID');
    }
    return client.db(this.dbName).collection(COLLECTION);
  }

  async findByKey(key) {
    if (typeof key !== 'string' || !key.trim()) {
      throw new AppError('Metadata key must be a non-empty string', 400, 'INVALID_METADATA_KEY');
    }

    try {
      const collection = await this._resolveCollection();
      return await collection.findOne({ key: key.trim() });
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw new AppError(
        `Failed to read system metadata key "${key}": ${error.message}`,
        503,
        'MONGODB_READ_ERROR'
      );
    }
  }

  async upsertKey(key, value) {
    const parsed = SystemMetadataSchema.parse({
      key,
      value: typeof value === 'string' ? value : JSON.stringify(value),
      updatedAt: new Date()
    });

    try {
      const collection = await this._resolveCollection();
      await collection.updateOne(
        { key: parsed.key },
        { $set: parsed },
        { upsert: true }
      );
      return parsed;
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw new AppError(
        `Failed to write system metadata key "${parsed.key}": ${error.message}`,
        503,
        'MONGODB_WRITE_ERROR'
      );
    }
  }
}
