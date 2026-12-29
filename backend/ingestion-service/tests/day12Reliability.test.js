import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  KAFKA_TOPICS,
  KafkaIngestionConsumer,
  buildIngestionRequestedEvent
} from '../src/index.js';
import { createWorkerPromMetrics } from '../src/observability/workerMetrics.js';
import { InMemoryEventProcessingRepository } from '../src/repositories/eventProcessingRepository.js';
import { InMemoryIngestionRepository } from '../src/repositories/ingestionRepository.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_ROOT = path.resolve(__dirname, '../../../data');

describe('Day 12 Kafka Reliability, Lease Fencing, Recovery Sweep & Worker Metrics', () => {
  it('fences expired worker attempts so stale workers cannot overwrite newer claims', async () => {
    const repo = new InMemoryEventProcessingRepository();
    const baseTime = new Date('2026-12-29T00:00:00Z');
    const claimA = await repo.claimEvent({
      eventId: 'evt-fence-1',
      ingestionId: 'ING-FENCE-1',
      datasetId: 'job_demand',
      correlationId: 'CORR-FENCE-1',
      leaseMs: 1000,
      now: baseTime
    });
    assert.equal(claimA.record.attemptCount, 1);

    // Worker B reclaims after lease expires
    const claimB = await repo.claimEvent({
      eventId: 'evt-fence-1',
      ingestionId: 'ING-FENCE-1',
      datasetId: 'job_demand',
      correlationId: 'CORR-FENCE-1',
      leaseMs: 1000,
      now: new Date(baseTime.getTime() + 5000)
    });
    assert.equal(claimB.record.attemptCount, 2);

    // Stale Worker A tries to markCompleted and markRetryableFailure with attemptCount 1 -> rejected
    const staleComplete = await repo.markCompleted({
      eventId: 'evt-fence-1',
      expectedAttempt: 1,
      resultSummary: { stale: true }
    });
    assert.equal(staleComplete, null);
    const staleFail = await repo.markRetryableFailure({
      eventId: 'evt-fence-1',
      expectedAttempt: 1,
      errorCode: 'TIMEOUT',
      errorMessage: 'stale'
    });
    assert.equal(staleFail, null);

    // Active Worker B succeeds with attemptCount 2
    const activeComplete = await repo.markCompleted({
      eventId: 'evt-fence-1',
      expectedAttempt: 2,
      resultSummary: { winner: 'B' }
    });
    assert.equal(activeComplete.status, 'completed');
    assert.equal(activeComplete.resultSummary.winner, 'B');
  });

  it('recovers deferred completion-event publication and pending cache invalidation via periodic sweep', async () => {
    const eventRepo = new InMemoryEventProcessingRepository();
    const ingestionRepo = new InMemoryIngestionRepository();
    const promMetrics = createWorkerPromMetrics();
    promMetrics.setWorkerUp(true);

    let failCompletionPublish = true;
    let failCacheInvalidation = true;
    const completedEvents = [];

    const producerService = {
      connect: async () => {},
      disconnect: async () => {},
      publishEvent: async ({ topic, event }) => {
        if (topic === KAFKA_TOPICS.COMPLETED) {
          if (failCompletionPublish) {
            throw new Error('Kafka leader unavailable');
          }
          completedEvents.push(event);
        }
        return [{ topicName: topic, partition: 0, baseOffset: '0' }];
      }
    };

    const cacheInvalidator = {
      invalidateForDataset: async () =>
        failCacheInvalidation ? { invalidated: false, reason: 'redis_down' } : { invalidated: true },
      close: async () => {}
    };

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
      cacheInvalidator,
      promMetrics,
      recoveryIntervalMs: 0,
      log: { debug: () => {}, info: () => {}, warn: () => {}, error: () => {} }
    });

    const evt = buildIngestionRequestedEvent({
      datasetType: 'job_demand',
      sourceId: 'pilot-src',
      fileReference: 'pilot:job_demand',
      isSynthetic: true
    });

    const res = await consumer.processMessage({
      topic: KAFKA_TOPICS.REQUESTED,
      partition: 0,
      message: { offset: '0', value: Buffer.from(JSON.stringify(evt)) }
    });
    assert.equal(res.status, 'completed');

    const storedAfterOutage = await eventRepo.findByEventId(evt.eventId);
    assert.equal(storedAfterOutage.status, 'completed');
    assert.equal(storedAfterOutage.cacheInvalidationPending, true);
    assert.equal(storedAfterOutage.completionPublishPending, true);
    const deterministicId = storedAfterOutage.completionEventPayload.eventId;
    assert.ok(deterministicId);
    assert.equal(completedEvents.length, 0);

    // First sweep while still down keeps pending counts = 1
    const downSweep = await consumer.runRecoverySweep();
    assert.equal(downSweep.cache.remaining, 1);
    assert.equal(downSweep.completion.remaining, 1);

    // Dependencies recover -> sweep clears both markers and publishes exact deterministic eventId
    failCompletionPublish = false;
    failCacheInvalidation = false;
    const recoveredSweep = await consumer.runRecoverySweep();
    assert.equal(recoveredSweep.cache.flushed, 1);
    assert.equal(recoveredSweep.completion.flushed, 1);
    assert.equal(recoveredSweep.cache.remaining, 0);
    assert.equal(recoveredSweep.completion.remaining, 0);
    assert.equal(completedEvents.length, 1);
    assert.equal(completedEvents[0].eventId, deterministicId);

    const text = await promMetrics.metricsText();
    assert.match(text, /nexus_worker_up\{[^}]*\} 1/);
    assert.match(text, /nexus_ingestion_events_completed_total\{[^}]*dataset="job_demand"[^}]*\} 1/);
    assert.match(text, /nexus_ingestion_pending_cache_invalidations\{[^}]*\} 0/);
    assert.match(text, /nexus_ingestion_pending_completion_publications\{[^}]*\} 0/);
  });
});
