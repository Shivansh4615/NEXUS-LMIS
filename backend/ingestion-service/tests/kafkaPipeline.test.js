import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  IngestionDlqEventSchema,
  IngestionRequestedEventSchema,
  KafkaEventValidationError,
  parseVersionedKafkaEvent
} from '../../../data/schemas/index.js';
import { parseEnv } from '../src/config/env.js';
import {
  KAFKA_TOPICS,
  KafkaIngestionConsumer,
  KafkaInfrastructureError,
  KafkaProducerService,
  TransientIngestionError,
  UnsafeFileReferenceError,
  buildIngestionRequestedEvent,
  calculateBackoffDelayMs,
  ensureKafkaTopics,
  executeWithRetry,
  replayDlqEvent,
  resolveApprovedFileReference,
  sanitizeEventForDlq
} from '../src/index.js';
import { InMemoryEventProcessingRepository } from '../src/repositories/eventProcessingRepository.js';
import { InMemoryIngestionRepository } from '../src/repositories/ingestionRepository.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_ROOT = path.resolve(__dirname, '../../../data');

function createSilentLogger() {
  return {
    debug: () => {},
    info: () => {},
    warn: () => {},
    error: () => {}
  };
}

function createFakeBroker() {
  const publishedByTopic = new Map();
  let connectCount = 0;
  let disconnectCount = 0;
  let failNextConnect = false;
  let failNextSend = false;

  const producer = {
    async connect() {
      if (failNextConnect) {
        failNextConnect = false;
        throw new Error('Broker ECONNREFUSED');
      }
      connectCount += 1;
    },
    async disconnect() {
      disconnectCount += 1;
    },
    async send({ topic, messages }) {
      if (failNextSend) {
        failNextSend = false;
        throw new Error('LEADER_NOT_AVAILABLE');
      }
      if (!publishedByTopic.has(topic)) {
        publishedByTopic.set(topic, []);
      }
      const list = publishedByTopic.get(topic);
      const offset = list.length;
      for (const msg of messages) {
        list.push(msg);
      }
      return [{ topicName: topic, partition: 0, errorCode: 0, baseOffset: String(offset) }];
    }
  };

  return {
    producer,
    publishedByTopic,
    getStats: () => ({ connectCount, disconnectCount }),
    setFailNextConnect: (val = true) => {
      failNextConnect = val;
    },
    setFailNextSend: (val = true) => {
      failNextSend = val;
    }
  };
}

describe('Day 7 Kafka Topic Design, Event Contracts & Path Safety', () => {
  it('ensures only missing Kafka topics with expected DLQ and pipeline partitions', async () => {
    const createdCalls = [];
    const fakeAdmin = {
      async listTopics() {
        return [KAFKA_TOPICS.REQUESTED];
      },
      async createTopics(payload) {
        createdCalls.push(payload);
      }
    };

    const result = await ensureKafkaTopics(fakeAdmin, { partitions: 3, replicationFactor: 1 });
    assert.deepEqual(result.existing, [KAFKA_TOPICS.REQUESTED]);
    assert.equal(result.created.length, 4);
    assert.equal(createdCalls.length, 1);

    const dlqDef = createdCalls[0].topics.find((t) => t.topic === KAFKA_TOPICS.DLQ);
    assert.equal(dlqDef.numPartitions, 1);
  });

  it('validates v1 events, rejects unsupported eventVersion, and blocks raw bulk CSV or traversal', async () => {
    const valid = buildIngestionRequestedEvent({
      datasetType: 'job_demand',
      sourceId: 'pilot-demo',
      fileReference: 'pilot:job_demand',
      isSynthetic: true
    });
    const parsed = parseVersionedKafkaEvent(IngestionRequestedEventSchema, JSON.stringify(valid));
    assert.equal(parsed.eventVersion, 1);
    assert.equal(parsed.isSynthetic, true);

    assert.throws(
      () => parseVersionedKafkaEvent(IngestionRequestedEventSchema, { ...valid, eventVersion: 2 }),
      (err) => err instanceof KafkaEventValidationError && err.code === 'UNSUPPORTED_EVENT_VERSION'
    );

    assert.throws(
      () =>
        parseVersionedKafkaEvent(IngestionRequestedEventSchema, {
          ...valid,
          csvContent: 'secret,raw,rows'
        }),
      (err) => err instanceof KafkaEventValidationError && err.code === 'INVALID_EVENT_CONTRACT'
    );

    await assert.rejects(
      () => resolveApprovedFileReference('../.env', { dataRoot: DATA_ROOT }),
      (err) => err instanceof UnsafeFileReferenceError && err.code === 'UNSAFE_FILE_REFERENCE'
    );

    const resolved = await resolveApprovedFileReference('pilot:job_demand', { dataRoot: DATA_ROOT });
    assert.equal(resolved.fileName, 'job_demand_pilot.csv');
  });

  it('validates Kafka SASL placeholder secrets in production without exposing passwords', () => {
    const leaked = 'secret_sasl_pw_never_leak';
    assert.throws(
      () =>
        parseEnv({
          NODE_ENV: 'production',
          MONGODB_URI: 'mongodb://nexus_prod:RealStrongPassword99!@mongo:27017/nexus_lmis',
          KAFKA_SASL_MECHANISM: 'plain',
          KAFKA_SASL_USERNAME: 'worker',
          KAFKA_SASL_PASSWORD: `change_me_${leaked}`
        }),
      (err) =>
        err.fieldErrors?.KAFKA_SASL_PASSWORD &&
        !err.message.includes(leaked)
    );
  });
});

describe('Day 7 Kafka Producer Service Lifecycle & Error Handling', () => {
  it('publishes validated events cleanly, reuses connection, and disconnects cleanly', async () => {
    const broker = createFakeBroker();
    const service = new KafkaProducerService({
      producer: broker.producer,
      log: createSilentLogger()
    });

    const res1 = await service.publishIngestionRequested({
      datasetType: 'job_demand',
      sourceId: 'pilot-src',
      fileReference: 'pilot:job_demand',
      isSynthetic: true
    });
    const res2 = await service.publishIngestionRequested({
      datasetType: 'training_capacity',
      sourceId: 'pilot-src',
      fileReference: 'pilot:training_capacity',
      isSynthetic: true
    });

    assert.equal(res1.status, 'published');
    assert.equal(res1.topic, KAFKA_TOPICS.REQUESTED);
    assert.equal(res2.status, 'published');
    assert.equal(broker.getStats().connectCount, 1);
    assert.equal(broker.publishedByTopic.get(KAFKA_TOPICS.REQUESTED).length, 2);

    await service.disconnect();
    assert.equal(broker.getStats().disconnectCount, 1);
  });

  it('rejects invalid events before contacting broker and wraps broker outages explicitly', async () => {
    const broker = createFakeBroker();
    const service = new KafkaProducerService({
      producer: broker.producer,
      log: createSilentLogger()
    });

    await assert.rejects(
      () =>
        service.publishEvent({
          topic: KAFKA_TOPICS.REQUESTED,
          event: { eventVersion: 1, badField: true }
        }),
      (err) => err instanceof KafkaEventValidationError
    );
    assert.equal(broker.getStats().connectCount, 0);

    broker.setFailNextConnect(true);
    await assert.rejects(
      () =>
        service.publishIngestionRequested({
          datasetType: 'job_demand',
          sourceId: 'pilot-src',
          fileReference: 'pilot:job_demand'
        }),
      (err) => err instanceof KafkaInfrastructureError && err.operation === 'producer.connect'
    );

    broker.setFailNextSend(true);
    await assert.rejects(
      () =>
        service.publishIngestionRequested({
          datasetType: 'job_demand',
          sourceId: 'pilot-src',
          fileReference: 'pilot:job_demand'
        }),
      (err) => err instanceof KafkaInfrastructureError && err.operation === 'producer.send'
    );
  });
});

describe('Day 7 Consumer Orchestration, Idempotency, Crash Recovery, Retry & DLQ', () => {
  it('processes valid Kafka ingestion event end-to-end with Mongo/in-memory dedup & provenance', async () => {
    const broker = createFakeBroker();
    const producerService = new KafkaProducerService({
      producer: broker.producer,
      log: createSilentLogger()
    });
    const ingestionRepo = new InMemoryIngestionRepository();
    const eventRepo = new InMemoryEventProcessingRepository();
    const consumer = new KafkaIngestionConsumer({
      consumer: {
        connect: async () => {},
        subscribe: async () => {},
        run: async () => {},
        commitOffsets: async () => {},
        stop: async () => {},
        disconnect: async () => {}
      },
      producerService,
      ingestionRepository: ingestionRepo,
      eventRepository: eventRepo,
      dataRoot: DATA_ROOT,
      log: createSilentLogger()
    });

    const event = buildIngestionRequestedEvent({
      datasetType: 'job_demand',
      sourceId: 'pilot-src',
      fileReference: 'pilot:job_demand',
      isSynthetic: true
    });

    const outcome = await consumer.processMessage({
      topic: KAFKA_TOPICS.REQUESTED,
      partition: 0,
      message: { offset: '0', value: Buffer.from(JSON.stringify(event)) }
    });

    assert.equal(outcome.status, 'completed');
    assert.equal(outcome.shouldCommitOffset, true);
    assert.ok(ingestionRepo.getCollection('job_postings').length > 0);
    assert.ok(
      ingestionRepo.getCollection('job_postings').every((doc) => doc.provenance.isSynthetic === true)
    );
    assert.equal(broker.publishedByTopic.get(KAFKA_TOPICS.PROCESSING).length, 1);
    assert.equal(broker.publishedByTopic.get(KAFKA_TOPICS.COMPLETED).length, 1);

    // Duplicate Kafka redelivery of same eventId must be skipped cleanly without re-ingesting
    const beforeCount = ingestionRepo.getCollection('job_postings').length;
    const redeliveryOutcome = await consumer.processMessage({
      topic: KAFKA_TOPICS.REQUESTED,
      partition: 0,
      message: { offset: '0', value: Buffer.from(JSON.stringify(event)) }
    });
    assert.equal(redeliveryOutcome.status, 'duplicate_skipped');
    assert.equal(redeliveryOutcome.shouldCommitOffset, true);
    assert.equal(ingestionRepo.getCollection('job_postings').length, beforeCount);

    // Distinct eventId pointing at same dataset must skip all duplicate CSV rows via dedupKey
    const secondEvent = buildIngestionRequestedEvent({
      datasetType: 'job_demand',
      sourceId: 'pilot-src',
      fileReference: 'pilot:job_demand',
      isSynthetic: true
    });
    const secondOutcome = await consumer.processMessage({
      topic: KAFKA_TOPICS.REQUESTED,
      partition: 0,
      message: { offset: '1', value: Buffer.from(JSON.stringify(secondEvent)) }
    });
    assert.equal(secondOutcome.status, 'completed');
    assert.equal(ingestionRepo.getCollection('job_postings').length, beforeCount);
    assert.equal(consumer.metrics.snapshot().duplicateEventsSkipped, 1);
  });

  it('recovers idempotently from an expired crashed lease and rejects concurrent active leases', async () => {
    const broker = createFakeBroker();
    const producerService = new KafkaProducerService({
      producer: broker.producer,
      log: createSilentLogger()
    });
    const ingestionRepo = new InMemoryIngestionRepository();
    const eventRepo = new InMemoryEventProcessingRepository();

    const event = buildIngestionRequestedEvent({
      datasetType: 'job_demand',
      sourceId: 'pilot-src',
      fileReference: 'pilot:job_demand',
      isSynthetic: true
    });

    // Simulate Worker A claiming event cleanly with an expired lease from a simulated crash
    await eventRepo.claimEvent({
      eventId: event.eventId,
      ingestionId: event.ingestionId,
      datasetId: event.datasetId,
      correlationId: event.correlationId,
      isSynthetic: true,
      leaseMs: 1,
      now: new Date(Date.now() - 10000)
    });

    const consumer = new KafkaIngestionConsumer({
      consumer: {
        connect: async () => {},
        subscribe: async () => {},
        run: async () => {},
        commitOffsets: async () => {},
        stop: async () => {},
        disconnect: async () => {}
      },
      producerService,
      ingestionRepository: ingestionRepo,
      eventRepository: eventRepo,
      dataRoot: DATA_ROOT,
      log: createSilentLogger()
    });

    const recovered = await consumer.processMessage({
      topic: KAFKA_TOPICS.REQUESTED,
      partition: 1,
      message: { offset: '5', value: Buffer.from(JSON.stringify(event)) }
    });

    assert.equal(recovered.status, 'completed');
    const storedEvent = await eventRepo.findByEventId(event.eventId);
    assert.equal(storedEvent.status, 'completed');
    assert.equal(storedEvent.attemptCount, 2);

    // Simulate active concurrent lease conflict
    const liveEvent = buildIngestionRequestedEvent({
      datasetType: 'job_demand',
      sourceId: 'pilot-src',
      fileReference: 'pilot:job_demand'
    });
    await eventRepo.claimEvent({
      eventId: liveEvent.eventId,
      ingestionId: liveEvent.ingestionId,
      datasetId: liveEvent.datasetId,
      correlationId: liveEvent.correlationId,
      leaseMs: 60000
    });
    const activeClaim = await eventRepo.claimEvent({
      eventId: liveEvent.eventId,
      ingestionId: liveEvent.ingestionId,
      datasetId: liveEvent.datasetId,
      correlationId: liveEvent.correlationId,
      leaseMs: 60000
    });
    assert.equal(activeClaim.outcome, 'in_progress');
  });

  it('retries transient failures with bounded exponential backoff + jitter and succeeds on recovery', async () => {
    const delays = [];
    let attempts = 0;

    const result = await executeWithRetry(
      async () => {
        attempts += 1;
        if (attempts < 3) {
          throw new TransientIngestionError('ETIMEDOUT', 'Temporary Mongo socket reset');
        }
        return 'ok';
      },
      {
        maxRetries: 3,
        baseDelayMs: 100,
        maxDelayMs: 1000,
        randomFn: () => 0.5,
        sleepFn: async (ms) => {
          delays.push(ms);
        }
      }
    );

    assert.equal(result.value, 'ok');
    assert.equal(result.attemptCount, 3);
    assert.deepEqual(delays, [100, 200]);

    const bounded = calculateBackoffDelayMs(10, {
      baseDelayMs: 250,
      maxDelayMs: 1000,
      randomFn: () => 1
    });
    assert.ok(bounded <= 1000);
  });

  it('routes permanent validation errors and retry-exhausted transient failures to sanitized DLQ and replays cleanly', async () => {
    const broker = createFakeBroker();
    const producerService = new KafkaProducerService({
      producer: broker.producer,
      log: createSilentLogger()
    });
    const ingestionRepo = new InMemoryIngestionRepository();
    const eventRepo = new InMemoryEventProcessingRepository();
    let disconnected = 0;

    const consumer = new KafkaIngestionConsumer({
      consumer: {
        connect: async () => {},
        subscribe: async () => {},
        run: async () => {},
        commitOffsets: async () => {},
        stop: async () => {},
        disconnect: async () => {
          disconnected += 1;
        }
      },
      producerService,
      ingestionRepository: ingestionRepo,
      eventRepository: eventRepo,
      dataRoot: DATA_ROOT,
      maxRetries: 2,
      retryBaseDelayMs: 10,
      retryMaxDelayMs: 50,
      sleepFn: async () => {},
      ingestFileFn: async () => {
        throw new TransientIngestionError('MONGO_CONNECTION_ERROR', 'MongoDB unreachable');
      },
      log: createSilentLogger()
    });
    consumer.running = true;

    // 1. Permanent unsupported version goes straight to DLQ without retries
    const v2Event = {
      ...buildIngestionRequestedEvent({
        datasetType: 'job_demand',
        sourceId: 'pilot-src',
        fileReference: 'pilot:job_demand'
      }),
      eventVersion: 2
    };
    const permanentOut = await consumer.processMessage({
      topic: KAFKA_TOPICS.REQUESTED,
      partition: 0,
      message: { offset: '0', value: Buffer.from(JSON.stringify(v2Event)) }
    });
    assert.equal(permanentOut.status, 'dlq');
    assert.equal(permanentOut.failureCode, 'UNSUPPORTED_EVENT_VERSION');
    assert.equal(permanentOut.shouldCommitOffset, true);

    // 2. Transient retry exhaustion -> DLQ after 1 initial attempt + 2 retries = 3 attempts
    const validEvent = buildIngestionRequestedEvent({
      datasetType: 'job_demand',
      sourceId: 'pilot-src',
      fileReference: 'pilot:job_demand'
    });
    const exhaustedOut = await consumer.processMessage({
      topic: KAFKA_TOPICS.REQUESTED,
      partition: 2,
      message: { offset: '9', value: Buffer.from(JSON.stringify(validEvent)) }
    });
    assert.equal(exhaustedOut.status, 'dlq');
    assert.equal(exhaustedOut.attemptCount, 3);
    assert.equal(exhaustedOut.shouldCommitOffset, true);

    const dlqMessages = broker.publishedByTopic.get(KAFKA_TOPICS.DLQ);
    assert.equal(dlqMessages.length, 2);
    const parsedDlq = IngestionDlqEventSchema.parse(JSON.parse(dlqMessages[1].value));
    assert.equal(parsedDlq.originalPartition, 2);
    assert.equal(parsedDlq.originalOffset, '9');
    assert.equal(parsedDlq.attemptCount, 3);

    // Secret scrubbing verification
    const scrubbed = sanitizeEventForDlq({
      eventId: 'evt-1',
      password: 'plain',
      nested: { jwtSecret: 'abc', safeField: 'keep-me' },
      csvContent: 'col1,col2\n1,2'
    });
    assert.equal(scrubbed.password, '[REDACTED]');
    assert.equal(scrubbed.nested.jwtSecret, '[REDACTED]');
    assert.equal(scrubbed.nested.safeField, 'keep-me');
    assert.equal(scrubbed.csvContent, '[OMITTED_BULK_DATA]');

    // Replay DLQ envelope
    const replayRes = await replayDlqEvent({
      dlqEnvelope: parsedDlq,
      eventRepository: eventRepo,
      producerService
    });
    assert.equal(replayRes.replayedEventId, validEvent.eventId);
    assert.equal(replayRes.replayCount, 1);
    const resetRecord = await eventRepo.findByEventId(validEvent.eventId);
    assert.equal(resetRecord.status, 'received');

    // Graceful consumer shutdown
    await consumer.stop();
    assert.equal(disconnected, 1);
  });
});
