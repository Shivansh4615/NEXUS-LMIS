import { env } from '../config/env.js';
import { getMongoClient } from '../config/mongo.js';

const COLLECTION = 'system_metadata';

export class SystemMetadataRepository {
  constructor(clientProvider = getMongoClient) {
    this.clientProvider = clientProvider;
  }

  async findByKey(key) {
    const client = this.clientProvider();
    await client.connect();
    return client.db(env.mongoDbName).collection(COLLECTION).findOne({ key });
  }
}
