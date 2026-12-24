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
import { MongoEventProcessingRepository } from '../repositories/eventProcessingRepository.js';
import { MongoIngestionRepository } from '../repositories/ingestionRepository.js';
import { ensureMongoCollectionsAndIndexes } from '../services/mongoSetupService.js';
import { loadTaxonomyIndex } from '../validators/taxonomyIndex.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SAMPLE_DIR = path.resolve(__dirname, '../../../../data/sample');

async function seedTaxonomyIfEmpty(repository, taxonomy) {
  await repository.upsertTaxonomyRecords(COLLECTIONS.DISTRICTS, 'districtId', taxonomy.raw.districts);
  await repository.upsertTaxonomyRecords(COLLECTIONS.SECTORS, 'sectorId', taxonomy.raw.sectors);
  await repository.upsertTaxonomyRecords(COLLECTIONS.TRADES, 'tradeId', taxonomy.raw.trades);
  await repository.upsertTaxonomyRecords(COLLECTIONS.DATA_SOURCES, 'sourceId', taxonomy.raw.sources);
}

async function main() {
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
    cacheInvalidator
  });

  const shutdown = async (signal) => {
    logger.info('Received shutdown signal for Kafka ingestion worker', { signal });
    await consumer.stop();
    await closeMongoClient();
    process.exit(0);
  };

  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));

  await consumer.start();
}

main().catch(async (error) => {
  logger.error('Fatal Kafka ingestion worker startup failure', {
    error: error.message
  });
  await closeMongoClient().catch(() => {});
  process.exit(1);
});
