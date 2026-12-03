import { createApp } from './app.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { closeMongoClient } from './config/mongo.js';

const app = createApp();

const server = app.listen(env.port, () => {
  logger.info('NEXUS Intelligence Service started', {
    port: env.port,
    environment: env.nodeEnv,
    runtime: 'nodejs'
  });
});

async function shutdown(signal) {
  logger.info('Shutdown signal received', { signal });
  await closeMongoClient();
  server.close(() => {
    logger.info('HTTP server closed cleanly');
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
