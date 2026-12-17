import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  COLLECTIONS,
  KAFKA_TOPICS,
  KafkaIngestionConsumer,
  KafkaProducerService,
  MongoEventProcessingRepository,
  MongoIngestionRepository,
  applyDay4HardeningMigration,
  applyDay7EventMigration,
  closeMongoClient,
  connectMongo,
  createKafkaClient,
  ensureKafkaTopics,
  loadTaxonomyIndex
} from '../../src/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_ROOT = path.resolve(__dirname, '../../../../data');
const SAMPLE_DIR = path.join(DATA_ROOT, 'sample');

const LIVE_MONGODB_URI =
  process.env.MONGODB_URI ||
  'mongodb://nexus_admin:change_me_mongo_password@127.0.0.1:27017/nexus_lmis?authSource=admin';
const LIVE_KAFKA_BROKERS = (process.env.KAFKA_BROKERS || '127.0.0.1:29092')
  .split(',')
  .map((b) => b.trim())
  .filter(Boolean);

describe('Day 7 Live Kafka + MongoDB Integration Suite', () => {
  it('publishes to live Kafka, consumes idempotently into MongoDB, emits completed, and routes invalid events to DLQ', async () => {
    const kafkaConfig = {
      brokers: LIVE_KAFKA_BROKERS,
      clientId: `nexus-int-test-${Date.now()}`,
      requestTimeoutMs: 10000,
      maxRetries: 2,
      retryBaseDelayMs: 250,
      retryMaxDelayMs: 2000,
      ssl: false
    };

    const { db } = await connectMongo(LIVE_MONGODB_URI, 'nexus_lmis');
    await applyDay4HardeningMigration(db);
    await applyDay7EventMigration(db);

    const taxonomy = await loadTaxonomyIndex(SAMPLE_DIR);
    const ingestionRepository = new MongoIngestionRepository(db);
    await ingestionRepository.upsertTaxonomyRecords(COLLECTIONS.DISTRICTS, 'districtId', taxonomy.raw.districts);
    await ingestionRepository.upsertTaxonomyRecords(COLLECTIONS.SECTORS, 'sectorId', taxonomy.raw.sectors);
    await ingestionRepository.upsertTaxonomyRecords(COLLECTIONS.TRADES, 'tradeId', taxonomy.raw.trades);
    await ingestionRepository.upsertTaxonomyRecords(COLLECTIONS.DATA_SOURCES, 'sourceId', taxonomy.raw.sources);

    const eventRepository = new MongoEventProcessingRepository(db);
    const kafkaClient = createKafkaClient({ kafkaConfig });
    const admin = kafkaClient.admin();
    await admin.connect();
    await ensureKafkaTopics(admin, { partitions: 3, replicationFactor: 1 });
    await admin.disconnect();

    const completedEvents = [];
    const dlqEvents = [];
    const observerConsumer = kafkaClient.consumer({ groupId: `nexus-observer-${Date.now()}` });
    await observerConsumer.connect();
    await observerConsumer.subscribe({ topic: KAFKA_TOPICS.COMPLETED, fromBeginning: false });
    await observerConsumer.subscribe({ topic: KAFKA_TOPICS.DLQ, fromBeginning: false });
    await observerConsumer.run({
      eachMessage: async ({ topic, message }) => {
        const parsed = JSON.parse(message.value.toString('utf8'));
        if (topic === KAFKA_TOPICS.COMPLETED) completedEvents.push(parsed);
        if (topic === KAFKA_TOPICS.DLQ) dlqEvents.push(parsed);
      }
    });

    const consumerGroup = `nexus-int-worker-${Date.now()}`;
    const worker = new KafkaIngestionConsumer({
      kafkaClient,
      ingestionRepository,
      eventRepository,
      taxonomy,
      dataRoot: DATA_ROOT,
      consumerGroup,
      maxRetries: 1,
      retryBaseDelayMs: 100,
      retryMaxDelayMs: 500
    });
    const externalProducer = new KafkaProducerService({ kafkaClient });

    const testEventId = crypto.randomUUID();
    const malformedEventId = `bad-evt-${crypto.randomUUID().slice(0, 8)}`;

    try {
      await worker.start();

      // Allow consumer group rebalance to stabilize briefly
      await new Promise((r) => setTimeout(r, 1500));

      // 1. Publish real ingestion request
      const publishMeta = await externalProducer.publishIngestionRequested({
        eventId: testEventId,
        datasetType: 'job_demand',
        sourceId: 'src-pilot-01',
        fileReference: 'pilot:job_demand',
        isSynthetic: true
      });
      assert.equal(publishMeta.status, 'published');

      // Wait up to 20s for event_processing_records & completed Kafka event
      const deadline = Date.now() + 20000;
      let eventDoc = null;
      while (Date.now() < deadline) {
        eventDoc = await eventRepository.findByEventId(testEventId);
        if (
          eventDoc?.status === 'completed' &&
          completedEvents.some((e) => e.sourceEventId === testEventId)
        ) {
          break;
        }
        await new Promise((r) => setTimeout(r, 300));
      }

      assert.ok(eventDoc, 'Expected event_processing_records document in MongoDB');
      assert.equal(eventDoc.status, 'completed');
      assert.equal(eventDoc.isSynthetic, true);
      assert.ok(
        completedEvents.some((e) => e.sourceEventId === testEventId),
        'Expected nexus.ingestion.completed event from live Kafka'
      );

      const postCountAfterFirstRun = await db.collection(COLLECTIONS.JOB_POSTINGS).countDocuments({});
      assert.ok(postCountAfterFirstRun > 0);

      // 2. Duplicate eventId replay via Kafka must not increase job_postings count
      await externalProducer.publishIngestionRequested({
        eventId: testEventId,
        ingestionId: eventDoc.ingestionId,
        datasetType: 'job_demand',
        sourceId: 'src-pilot-01',
        fileReference: 'pilot:job_demand',
        isSynthetic: true
      });

      await new Promise((r) => setTimeout(r, 2000));
      const postCountAfterDuplicate = await db.collection(COLLECTIONS.JOB_POSTINGS).countDocuments({});
      assert.equal(postCountAfterDuplicate, postCountAfterFirstRun);

      // 3. Invalid v99 event -> routed to live nexus.ingestion.dlq
      const rawKafkaProducer = kafkaClient.producer();
      await rawKafkaProducer.connect();
      await rawKafkaProducer.send({
        topic: KAFKA_TOPICS.REQUESTED,
        messages: [
          {
            key: malformedEventId,
            value: JSON.stringify({
              eventId: malformedEventId,
              eventType: 'ingestion.requested',
              eventVersion: 99
            })
          }
        ]
      });
      await rawKafkaProducer.disconnect();

      const dlqDeadline = Date.now() + 15000;
      while (Date.now() < dlqDeadline) {
        if (dlqEvents.some((e) => e.originalEventId === malformedEventId)) break;
        await new Promise((r) => setTimeout(r, 300));
      }
      assert.ok(
        dlqEvents.some((e) => e.originalEventId === malformedEventId && e.failureCode === 'UNSUPPORTED_EVENT_VERSION'),
        'Expected malformed event in live nexus.ingestion.dlq topic'
      );
    } finally {
      await worker.stop();
      await externalProducer.disconnect();
      await observerConsumer.stop().catch(() => {});
      await observerConsumer.disconnect().catch(() => {});
      // Clean only temporary integration-test event_processing_records rows; keep pilot domain datasets intact
      await db
        .collection('event_processing_records')
        .deleteMany({ eventId: { $in: [testEventId, malformedEventId] } });
      await closeMongoClient();
    }
  });
});
