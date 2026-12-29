import http from 'node:http';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { closeMongoClient, getGatewayDb } from './config/mongo.js';
import { closeRedisClient } from './config/redis.js';
import { applyDay6AuthMigration } from './db/authMigration.js';
import { gatewayMetrics } from './observability/metrics.js';
import { disconnectGatewayKafkaProducer } from './routes/index.js';

const app = createApp();
const METRICS_PORT = Number(process.env.API_GATEWAY_METRICS_PORT || 9101);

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

// Separate internal-only metrics server so /metrics is never reachable on the public API port
const metricsServer = http.createServer(async (req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  if (urlPath === '/metrics') {
    res.setHeader('Content-Type', gatewayMetrics.register.contentType);
    res.writeHead(200);
    res.end(await gatewayMetrics.register.metrics());
    return;
  }
  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ status: 'not_found' }));
});
metricsServer.listen(METRICS_PORT, () => {
  logger.info('NEXUS API Gateway internal metrics server started', { port: METRICS_PORT });
});

async function shutdown(signal) {
  logger.info('Shutdown signal received', { signal });
  await disconnectGatewayKafkaProducer();
  await closeRedisClient();
  await closeMongoClient();
  metricsServer.close(() => {});
  server.close(() => {
    logger.info('HTTP server closed cleanly');
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
