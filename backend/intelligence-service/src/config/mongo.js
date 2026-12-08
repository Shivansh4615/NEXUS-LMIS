import { MongoClient } from 'mongodb';
import { env } from './env.js';

export const DEFAULT_MONGO_OPTIONS = {
  maxPoolSize: 10,
  minPoolSize: 1,
  maxIdleTimeMS: 30000,
  connectTimeoutMS: 2000,
  serverSelectionTimeoutMS: 2000,
  socketTimeoutMS: 10000,
  retryReads: true,
  retryWrites: true
};

let client = null;
let connectPromise = null;

/**
 * Lazily returns a singleton MongoClient configured with pooling and fast failure timeouts.
 */
export function getMongoClient({ ClientClass = MongoClient, uri = env.mongodbUri, options = {} } = {}) {
  if (!client) {
    client = new ClientClass(uri, {
      ...DEFAULT_MONGO_OPTIONS,
      ...options
    });
  }
  return client;
}

/**
 * Connects using the singleton MongoClient once, deduplicating concurrent connect() calls.
 */
export async function getConnectedMongoClient(providerOptions = {}) {
  if (!connectPromise) {
    const instance = getMongoClient(providerOptions);
    connectPromise = instance.connect().catch(async (error) => {
      await closeMongoClient();
      throw error;
    });
  }
  return connectPromise;
}

/**
 * Pings MongoDB using the pooled singleton connection (resetting cleanly if unreachable).
 * @returns {Promise<'up' | 'degraded' | 'unreachable'>}
 */
export async function pingMongo({ clientProvider = getConnectedMongoClient, dbName = env.mongoDbName } = {}) {
  try {
    const activeClient = await clientProvider();
    const res = await activeClient.db(dbName).command({ ping: 1 });
    return res?.ok === 1 ? 'up' : 'degraded';
  } catch {
    await closeMongoClient();
    return 'unreachable';
  }
}

export async function closeMongoClient() {
  connectPromise = null;
  if (client) {
    const active = client;
    client = null;
    await active.close().catch(() => {});
  }
}
