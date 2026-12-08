import { logger } from '../config/logger.js';
import {
  closeMongoClient,
  connectMongo,
  registerMongoShutdownHooks
} from '../config/mongo.js';
import { ensureMongoCollectionsAndIndexes } from '../services/mongoSetupService.js';

async function main() {
  registerMongoShutdownHooks();
  const { db } = await connectMongo();
  try {
    const summary = await ensureMongoCollectionsAndIndexes(db);
    console.log(JSON.stringify({ status: 'ok', collections: summary }, null, 2));
  } finally {
    await closeMongoClient();
  }
}

main().catch((err) => {
  logger.error('MongoDB index initialization failed', { message: err.message });
  process.exit(1);
});
