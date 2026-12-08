import { MongoClient } from 'mongodb';
import { env } from './env.js';
import { logger } from './logger.js';

export const DEFAULT_MONGO_OPTIONS = {
  maxPoolSize: 15,
  minPoolSize: 1,
  maxIdleTimeMS: 30000,
  connectTimeoutMS: 3000,
  serverSelectionTimeoutMS: 3000,
  socketTimeoutMS: 15000,
  retryWrites: true,
  retryReads: true
};

let sharedClient = null;
let sharedUri = null;
let connectPromise = null;
let shutdownHooksRegistered = false;

export class MongoConnectionError extends Error {
  constructor(message, cause) {
    super(message);
    this.name = 'MongoConnectionError';
    this.code = 'MONGO_CONNECTION_ERROR';
    if (cause) this.cause = cause;
  }
}

/**
 * Redacts embedded credentials before logging any MongoDB URI.
 */
export function sanitizeMongoUri(uri) {
  return String(uri || '').replace(/\/\/([^@/]+)@/, '//***:***@');
}

/**
 * Lazily returns or initializes a singleton MongoClient for the configured URI.
 */
export function getSharedMongoClient(
  uri = env.mongodbUri,
  { ClientClass = MongoClient, options = {} } = {}
) {
  if (!uri || typeof uri !== 'string') {
    throw new MongoConnectionError('MongoDB URI must be a non-empty string');
  }

  if (sharedClient && sharedUri === uri) {
    return sharedClient;
  }

  sharedUri = uri;
  sharedClient = new ClientClass(uri, {
    ...DEFAULT_MONGO_OPTIONS,
    ...options
  });
  return sharedClient;
}

/**
 * Connects using the pooled singleton MongoClient (deduplicating concurrent connect calls).
 */
export async function connectMongo(
  uri = env.mongodbUri,
  dbName = env.mongoDbName,
  clientFactoryOptions = {}
) {
  if (!connectPromise || sharedUri !== uri) {
    const client = getSharedMongoClient(uri, clientFactoryOptions);
    connectPromise = client.connect().catch(async (error) => {
      await closeMongoClient();
      throw new MongoConnectionError(
        `Failed to connect to MongoDB (${sanitizeMongoUri(uri)}): ${error.message}`,
        error
      );
    });
  }

  const client = await connectPromise;
  const db = client.db(dbName);
  return { client, db };
}

export async function pingMongo(uri = env.mongodbUri, dbName = env.mongoDbName) {
  try {
    const { db } = await connectMongo(uri, dbName);
    const result = await db.command({ ping: 1 });
    return result?.ok === 1 ? 'up' : 'degraded';
  } catch {
    await closeMongoClient();
    return 'unreachable';
  }
}

export async function closeMongoClient() {
  connectPromise = null;
  sharedUri = null;
  if (sharedClient) {
    const closing = sharedClient;
    sharedClient = null;
    await closing.close().catch(() => {});
  }
}

/**
 * Registers idempotent SIGINT/SIGTERM listeners for standalone CLI scripts.
 */
export function registerMongoShutdownHooks() {
  if (shutdownHooksRegistered) return;
  shutdownHooksRegistered = true;

  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, async () => {
      logger.info('Closing ingestion MongoDB client cleanly', { signal });
      await closeMongoClient();
    });
  }
}
