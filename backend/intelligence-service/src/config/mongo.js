import { MongoClient } from 'mongodb';
import { env } from './env.js';

let client = null;

/**
 * Lazily returns a singleton MongoClient configured with fast failure timeouts.
 */
export function getMongoClient() {
  if (!client) {
    client = new MongoClient(env.mongodbUri, {
      connectTimeoutMS: 2000,
      serverSelectionTimeoutMS: 2000
    });
  }
  return client;
}

/**
 * Pings MongoDB using a dedicated short-timeout check.
 * @returns {Promise<'up' | 'degraded' | 'unreachable'>}
 */
export async function pingMongo() {
  const probeClient = new MongoClient(env.mongodbUri, {
    connectTimeoutMS: 1500,
    serverSelectionTimeoutMS: 1500
  });

  try {
    await probeClient.connect();
    const res = await probeClient.db(env.mongoDbName).command({ ping: 1 });
    return res?.ok === 1 ? 'up' : 'degraded';
  } catch {
    return 'unreachable';
  } finally {
    await probeClient.close().catch(() => {});
  }
}

export async function closeMongoClient() {
  if (client) {
    await client.close().catch(() => {});
    client = null;
  }
}
