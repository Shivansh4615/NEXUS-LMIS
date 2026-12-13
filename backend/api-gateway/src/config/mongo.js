import { MongoClient } from 'mongodb';
import { env } from './env.js';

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

let client = null;
let clientUri = null;
let connectPromise = null;

export class MongoConnectionError extends Error {
  constructor(message, cause) {
    super(message);
    this.name = 'MongoConnectionError';
    this.code = 'MONGO_CONNECTION_ERROR';
    if (cause) this.cause = cause;
  }
}

export function sanitizeMongoUri(uri) {
  return String(uri || '').replace(/\/\/([^@/]+)@/, '//***:***@');
}

export function getMongoClient({
  ClientClass = MongoClient,
  uri = env.mongodbUri,
  options = {}
} = {}) {
  if (!uri || typeof uri !== 'string') {
    throw new MongoConnectionError('MONGODB_URI is not configured for API Gateway');
  }

  if (client && clientUri === uri) {
    return client;
  }

  clientUri = uri;
  client = new ClientClass(uri, {
    ...DEFAULT_MONGO_OPTIONS,
    ...options
  });
  return client;
}

export async function getConnectedMongoClient(providerOptions = {}) {
  const targetUri = providerOptions.uri || env.mongodbUri;
  if (!connectPromise || (targetUri && clientUri !== targetUri)) {
    const instance = getMongoClient(providerOptions);
    connectPromise = instance.connect().catch(async (error) => {
      await closeMongoClient();
      throw new MongoConnectionError(
        `Failed to connect API Gateway to MongoDB (${sanitizeMongoUri(targetUri)}): ${error.message}`,
        error
      );
    });
  }
  return connectPromise;
}

export async function getGatewayDb({
  uri = env.mongodbUri,
  dbName = env.mongoDbName,
  ClientClass = MongoClient
} = {}) {
  const activeClient = await getConnectedMongoClient({ uri, ClientClass });
  return activeClient.db(dbName);
}

export async function pingMongo({ dbName = env.mongoDbName } = {}) {
  if (!env.mongodbUri) return 'unconfigured';
  try {
    const activeClient = await getConnectedMongoClient();
    const res = await activeClient.db(dbName).command({ ping: 1 });
    return res?.ok === 1 ? 'up' : 'degraded';
  } catch {
    await closeMongoClient();
    return 'unreachable';
  }
}

export async function closeMongoClient() {
  connectPromise = null;
  clientUri = null;
  if (client) {
    const active = client;
    client = null;
    if (typeof active.close === 'function') {
      await active.close().catch(() => {});
    }
  }
}
