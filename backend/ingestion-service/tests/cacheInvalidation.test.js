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
});
