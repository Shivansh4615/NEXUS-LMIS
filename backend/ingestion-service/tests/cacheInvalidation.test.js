import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  IngestionCacheInvalidator,
  KAFKA_TOPICS,
  KafkaIngestionConsumer,
  KafkaProducerService,
  buildIngestionRequestedEvent
} from '../src/index.js';
import { InMemoryEventProcessingRepository } from '../src/repositories/eventProcessingRepository.js';
import { InMemoryIngestionRepository } from '../src/repositories/ingestionRepository.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_ROOT = path.resolve(__dirname, '../../../data');

describe('Day 8 Post-Ingestion Redis Cache Invalidation', () => {
  it('increments affected namespace version keys via INCR and handles outages gracefully', async () => {
    const counters = new Map();
    const fakeRedisClient = {
      isOpen: true,
      on: () => {},
      connect: async () => {},
      quit: async () => {},
      incr: async (k) => {
        const next = (counters.get(k) || 0) + 1;
        counters.set(k, next);
        return next;
      }
    };

    const invalidator = new IngestionCacheInvalidator({
      redisUrl: 'redis://localhost:6379',
      clientFactory: () => fakeRedisClient,
      log: { info: () => {}, warn: () => {} }
    });

    const res = await invalidator.invalidateForDataset('job_demand', { ingestionId: 'ING-1' });
    assert.equal(res.invalidated, true);
    assert.equal(counters.get('nexus:ver:overview'), 1);
    assert.equal(counters.get('nexus:ver:geography'), 1);
    assert.equal(counters.get('nexus:ver:sector'), 1);
    assert.equal(counters.get('nexus:ver:trade'), 1);
    assert.equal(counters.get('nexus:ver:data_sources'), 1);
    assert.equal(counters.get('nexus:ver:forecast'), 1);
    assert.equal(counters.get('nexus:ver:gaps'), 1);
    assert.equal(counters.get('nexus:ver:alerts'), 1);
    assert.equal(counters.get('nexus:ver:recommendations'), 1);
    await invalidator.close();

    // Unconfigured REDIS_URL skips safely without throwing
    const unconf = new IngestionCacheInvalidator({ redisUrl: null });
    assert.equal((await unconf.invalidateForDataset('job_demand')).reason, 'redis_unconfigured');

    // Unreachable Redis logs warning and returns invalidated=false without failing caller
    const downInvalidator = new IngestionCacheInvalidator({
      redisUrl: 'redis://localhost:6379',
      clientFactory: () => ({
        isOpen: false,
        on: () => {},
        connect: async () => {
          throw new Error('ECONNREFUSED');
        }
      }),
      log: { info: () => {}, warn: () => {} }
    });
    const downRes = await downInvalidator.invalidateForDataset('job_demand');
    assert.equal(downRes.invalidated, false);
  });

  it('triggers cache invalidation strictly after completed MongoDB ingestion, never on DLQ failures', async () => {
    const invalidatedDatasets = [];
    const fakeInvalidator = {
      invalidateForDataset: async (ds) => {
        invalidatedDatasets.push(ds);
        return { invalidated: true };
      },
      close: async () => {}
    };

    const producerService = new KafkaProducerService({
      producer: {
        connect: async () => {},
        disconnect: async () => {},
        send: async ({ topic }) => [{ topicName: topic, partition: 0, baseOffset: '0' }]
      },
      log: { debug: () => {}, info: () => {}, warn: () => {}, error: () => {} }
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
      ingestionRepository: new InMemoryIngestionRepository(),
      eventRepository: new InMemoryEventProcessingRepository(),
      dataRoot: DATA_ROOT,
      cacheInvalidator: fakeInvalidator,
      log: { debug: () => {}, info: () => {}, warn: () => {}, error: () => {} }
    });

    // Invalid event goes to DLQ -> MUST NOT invalidate caches
    await consumer.processMessage({
      topic: KAFKA_TOPICS.REQUESTED,
      partition: 0,
      message: { offset: '0', value: Buffer.from('{bad-json') }
    });
    assert.equal(invalidatedDatasets.length, 0);

    // Valid event persists -> MUST invalidate affected namespaces
    const valid = buildIngestionRequestedEvent({
      datasetType: 'job_demand',
      sourceId: 'pilot-src',
      fileReference: 'pilot:job_demand',
      isSynthetic: true
    });
    const outcome = await consumer.processMessage({
      topic: KAFKA_TOPICS.REQUESTED,
      partition: 0,
      message: { offset: '1', value: Buffer.from(JSON.stringify(valid)) }
    });
    assert.equal(outcome.status, 'completed');
    assert.deepEqual(invalidatedDatasets, ['job_demand']);
  });

  it('retains cacheInvalidationPending on Redis outage and recovers automatically on replay and startup flush', async () => {
    let redisOnline = false;
    let invalidationCalls = 0;

    const flakyInvalidator = {
      invalidateForDataset: async () => {
        invalidationCalls += 1;
        if (!redisOnline) {
          return { invalidated: false, reason: 'ECONNREFUSED', scopes: [] };
        }
        return { invalidated: true, scopes: ['overview'], versions: { overview: 1 } };
      },
      close: async () => {}
    };

    const eventRepo = new InMemoryEventProcessingRepository();
    const ingestionRepo = new InMemoryIngestionRepository();
    const producerService = new KafkaProducerService({
      producer: {
        connect: async () => {},
        disconnect: async () => {},
        send: async ({ topic }) => [{ topicName: topic, partition: 0, baseOffset: '0' }]
      },
      log: { debug: () => {}, info: () => {}, warn: () => {}, error: () => {} }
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
      cacheInvalidator: flakyInvalidator,
      log: { debug: () => {}, info: () => {}, warn: () => {}, error: () => {} }
    });

    const event = buildIngestionRequestedEvent({
      datasetType: 'job_demand',
      sourceId: 'pilot-src',
      fileReference: 'pilot:job_demand',
      isSynthetic: true
    });

    // 1. Redis down during initial completion -> pending flag persists
    const first = await consumer.processMessage({
      topic: KAFKA_TOPICS.REQUESTED,
      partition: 0,
      message: { offset: '0', value: Buffer.from(JSON.stringify(event)) }
    });
    assert.equal(first.status, 'completed');
    const afterOutage = await eventRepo.findByEventId(event.eventId);
    assert.equal(afterOutage.cacheInvalidationPending, true);
    assert.equal(afterOutage.cacheInvalidatedAt, null);
    assert.equal(invalidationCalls, 1);
    const docsAfterFirst = ingestionRepo.getCollection('job_postings').length;

    // 2. Redis recovers -> replaying completed event drains invalidation WITHOUT re-ingesting rows
    redisOnline = true;
    const replay = await consumer.processMessage({
      topic: KAFKA_TOPICS.REQUESTED,
      partition: 0,
      message: { offset: '0', value: Buffer.from(JSON.stringify(event)) }
    });
    assert.equal(replay.status, 'duplicate_skipped');
    assert.equal(invalidationCalls, 2);
    assert.equal(ingestionRepo.getCollection('job_postings').length, docsAfterFirst);
    const afterRecovery = await eventRepo.findByEventId(event.eventId);
    assert.equal(afterRecovery.cacheInvalidationPending, false);
    assert.ok(afterRecovery.cacheInvalidatedAt);

    // 3. Startup flushPendingCacheInvalidations recovers simulated crash between markCompleted and invalidation
    await eventRepo.claimEvent({
      eventId: 'evt-crash-pending',
      ingestionId: 'ING-CRASH-1',
      datasetId: 'training_capacity',
      correlationId: 'corr-crash'
    });
    await eventRepo.markCompleted({
      eventId: 'evt-crash-pending',
      resultSummary: { ok: true },
      cacheInvalidationPending: true
    });
    const flushed = await consumer.flushPendingCacheInvalidations();
    assert.deepEqual(flushed, { checked: 1, flushed: 1, remaining: 0 });
    assert.equal((await eventRepo.findByEventId('evt-crash-pending')).cacheInvalidationPending, false);
  });
});
