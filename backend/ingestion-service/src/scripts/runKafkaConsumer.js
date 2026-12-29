import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { closeMongoClient, connectMongo } from '../config/mongo.js';
import { COLLECTIONS } from '../constants/collections.js';
import { applyDay7EventMigration } from '../db/eventMigration.js';
import { IngestionCacheInvalidator } from '../kafka/cacheInvalidator.js';
import { KafkaIngestionConsumer } from '../kafka/consumerService.js';
import { createKafkaClient } from '../kafka/kafkaClient.js';
import { ensureKafkaTopics } from '../kafka/topics.js';
import { createWorkerPromMetrics } from '../observability/workerMetrics.js';
import { MongoEventProcessingRepository } from '../repositories/eventProcessingRepository.js';
import { MongoIngestionRepository } from '../repositories/ingestionRepository.js';
import { ensureMongoCollectionsAndIndexes } from '../services/mongoSetupService.js';
import { loadTaxonomyIndex } from '../validators/taxonomyIndex.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SAMPLE_DIR = path.resolve(__dirname, '../../../../data/sample');
const WORKER_PORT = Number(process.env.INGESTION_WORKER_PORT || 9100);

async function seedTaxonomyIfEmpty(repository, taxonomy) {
  await repository.upsertTaxonomyRecords(COLLECTIONS.DISTRICTS, 'districtId', taxonomy.raw.districts);
  await repository.upsertTaxonomyRecords(COLLECTIONS.SECTORS, 'sectorId', taxonomy.raw.sectors);
  await repository.upsertTaxonomyRecords(COLLECTIONS.TRADES, 'tradeId', taxonomy.raw.trades);
  await repository.upsertTaxonomyRecords(COLLECTIONS.DATA_SOURCES, 'sourceId', taxonomy.raw.sources);
}

function startWorkerOpsServer({ promMetrics, isReady, isHealthy }) {
  const server = http.createServer(async (req, res) => {
    const urlPath = (req.url || '/').split('?')[0];
    if (urlPath === '/health') {
      const ok = isHealthy();
      res.writeHead(ok ? 200 : 503, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: ok ? 'ok' : 'stopping', service: 'ingestion-worker' }));
      return;
    }
    if (urlPath === '/ready') {
      const ok = isReady();
      res.writeHead(ok ? 200 : 503, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: ok ? 'ready' : 'not_ready', service: 'ingestion-worker' }));
      return;
    }
    if (urlPath === '/metrics') {
      res.writeHead(200, { 'Content-Type': promMetrics.contentType() });
      res.end(await promMetrics.metricsText());
      return;
    }
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'not_found' }));
  });

  server.listen(WORKER_PORT, () => {
    logger.info('Ingestion worker internal ops server listening', { port: WORKER_PORT });
  });
  return server;
}

async function main() {
  const promMetrics = createWorkerPromMetrics();
  let healthy = true;
  let ready = false;
  let shuttingDown = false;

  const opsServer = startWorkerOpsServer({
    promMetrics,
    isHealthy: () => healthy && !shuttingDown,
    isReady: () => ready && !shuttingDown
  });

  const { db } = await connectMongo();
  await ensureMongoCollectionsAndIndexes(db);
  await applyDay7EventMigration(db);

  const taxonomy = await loadTaxonomyIndex(SAMPLE_DIR);
  const ingestionRepository = new MongoIngestionRepository(db);
  await seedTaxonomyIfEmpty(ingestionRepository, taxonomy);

  const eventRepository = new MongoEventProcessingRepository(db);
  const kafkaClient = createKafkaClient();
  const admin = kafkaClient.admin();

  await admin.connect();
  try {
    const topicResult = await ensureKafkaTopics(admin, {
      partitions: env.kafka.topicPartitions,
      replicationFactor: env.kafka.replicationFactor
    });
    logger.info('Ensured Kafka ingestion topics', topicResult);
  } finally {
    await admin.disconnect().catch(() => {});
  }

  const cacheInvalidator = new IngestionCacheInvalidator();

  const consumer = new KafkaIngestionConsumer({
    kafkaClient,
    ingestionRepository,
    eventRepository,
    taxonomy,
    cacheInvalidator,
    promMetrics,
    recoveryIntervalMs: Number(process.env.WORKER_RECOVERY_INTERVAL_MS || 15000)
  });

  const shutdown = async (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    healthy = false;
    ready = false;
    promMetrics.setWorkerUp(false);
    logger.info('Received shutdown signal for Kafka ingestion worker', { signal });
    await consumer.stop().catch(() => {});
    await closeMongoClient().catch(() => {});
    await new Promise((resolve) => opsServer.close(() => resolve()));
    process.exit(0);
  };

  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));

  await consumer.start();
  ready = true;
  logger.info('Persistent Kafka ingestion worker is ready');
}

main().catch(async (error) => {
  logger.error('Fatal Kafka ingestion worker startup failure', {
    error: error.message
  });
  await closeMongoClient().catch(() => {});
  process.exit(1);
});
