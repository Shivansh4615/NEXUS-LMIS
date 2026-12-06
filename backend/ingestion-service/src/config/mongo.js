import { MongoClient } from 'mongodb';
import { env } from './env.js';

export async function connectMongo(uri = env.mongodbUri, dbName = env.mongoDbName) {
  const client = new MongoClient(uri, {
    connectTimeoutMS: 3000,
    serverSelectionTimeoutMS: 3000
  });
  await client.connect();
  const db = client.db(dbName);
  return { client, db };
}
