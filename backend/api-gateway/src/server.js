import { createApp } from './app.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { closeMongoClient, getGatewayDb } from './config/mongo.js';
import { closeRedisClient } from './config/redis.js';
import { applyDay6AuthMigration } from './db/authMigration.js';
import { disconnectGatewayKafkaProducer } from './routes/index.js';

const app = createApp();

if (env.mongodbUri) {
  getGatewayDb()
    .then((db) => applyDay6AuthMigration(db))
    .then((res) => {
      logger.info('API Gateway Day 6 auth collections ready', {
        collections: res.audit.authCollectionCount,
        validatorsActive: res.audit.validatorsActive,
        customIndexes: res.audit.totalCustomIndexes
      });
    })
    .catch((err) => {
      logger.warn('Deferred API Gateway auth DB initialization retry on first request', {
        message: err.message
      });
    });
}

const server = app.listen(env.port, () => {
  logger.info('NEXUS API Gateway started', {
    port: env.port,
    environment: env.nodeEnv
  });
});

async function shutdown(signal) {
  logger.info('Shutdown signal received', { signal });
  await disconnectGatewayKafkaProducer();
  await closeRedisClient();
  await closeMongoClient();
  server.close(() => {
    logger.info('HTTP server closed cleanly');
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
