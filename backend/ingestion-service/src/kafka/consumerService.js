import crypto from 'node:crypto';
import {
  IngestionRequestedEventSchema,
  KAFKA_EVENT_TYPES,
  SUPPORTED_KAFKA_EVENT_VERSION,
  parseVersionedKafkaEvent
} from '../../../../data/schemas/index.js';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { ingestCsvFile } from '../services/ingestionService.js';
import { publishToDlq } from './dlqService.js';
import { resolveApprovedFileReference } from './fileReferenceResolver.js';
import { createKafkaClient } from './kafkaClient.js';
import { IngestionMetricsTracker } from './metrics.js';
import { KafkaProducerService } from './producerService.js';
import {
  PermanentIngestionError,
  TransientIngestionError,
  classifyProcessingError,
  executeWithRetry
} from './retryPolicy.js';
import { KAFKA_TOPICS } from './topics.js';

function tryParseRawObject(rawText) {
  try {
    const parsed = JSON.parse(rawText);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? parsed
      : { rawPreview: String(rawText).slice(0, 120) };
  } catch {
    return { rawMalformedJson: true, previewLength: String(rawText || '').length };
  }
}

/**
 * Reliable, idempotent Kafka ingestion consumer handling contract verification,
 * atomic MongoDB lease claiming, bounded retries, DLQ publication, and graceful shutdown.
 */
export class KafkaIngestionConsumer {
  constructor({
    kafkaClient,
    consumer,
    producerService,
    ingestionRepository,
    eventRepository,
    taxonomy,
    dataRoot,
    consumerGroup = env.kafka.consumerGroup,
    maxRetries = env.kafka.maxRetries,
    retryBaseDelayMs = env.kafka.retryBaseDelayMs,
    retryMaxDelayMs = env.kafka.retryMaxDelayMs,
    processingLeaseMs = env.kafka.processingLeaseMs,
    ingestFileFn = ingestCsvFile,
    resolveFileFn = resolveApprovedFileReference,
    sleepFn,
    randomFn,
    metrics,
    promMetrics = null,
    cacheInvalidator = null,
    recoveryIntervalMs = 15000,
    log = logger
  }) {
    if (!ingestionRepository) {
      throw new TypeError('KafkaIngestionConsumer requires ingestionRepository');
    }
    if (!eventRepository) {
      throw new TypeError('KafkaIngestionConsumer requires eventRepository');
    }

    this.kafkaClient = kafkaClient || (!consumer ? createKafkaClient() : null);
    this.consumer =
      consumer ||
      this.kafkaClient.consumer({
        groupId: consumerGroup,
        allowAutoTopicCreation: false
      });
    this.metrics = metrics || new IngestionMetricsTracker();
    this.promMetrics = promMetrics;
    this.cacheInvalidator = cacheInvalidator;
    this.recoveryIntervalMs = recoveryIntervalMs;
    this._recoveryTimer = null;
    this._recoveryInFlight = false;
    this.producerService =
      producerService ||
      new KafkaProducerService({
        kafkaClient: this.kafkaClient,
        metrics: this.metrics,
        log
      });
    this.ingestionRepository = ingestionRepository;
    this.eventRepository = eventRepository;
    this.taxonomy = taxonomy;
    this.dataRoot = dataRoot;
    this.consumerGroup = consumerGroup;
    this.maxRetries = maxRetries;
    this.retryBaseDelayMs = retryBaseDelayMs;
    this.retryMaxDelayMs = retryMaxDelayMs;
    this.processingLeaseMs = processingLeaseMs;
    this.ingestFileFn = ingestFileFn;
    this.resolveFileFn = resolveFileFn;
    this.sleepFn = sleepFn;
    this.randomFn = randomFn;
    this.log = log;
    this.running = false;
    this.shuttingDown = false;
  }

  async start() {
    if (this.running) return;
    this.shuttingDown = false;
    await this.producerService.connect();
    await this.consumer.connect();
    await this.flushPendingCacheInvalidations().catch(() => {});
    await this.flushPendingCompletionPublications().catch(() => {});
    this.startRecoveryLoop();
    await this.consumer.subscribe({
      topic: KAFKA_TOPICS.REQUESTED,
      fromBeginning: false
    });

    this.running = true;
    this.promMetrics?.setWorkerUp(true);
    this.log.info('Kafka ingestion consumer started', {
      topic: KAFKA_TOPICS.REQUESTED,
      consumerGroup: this.consumerGroup
    });

    await this.consumer.run({
      autoCommit: false,
      eachMessage: async ({ topic, partition, message, heartbeat }) => {
        const result = await this.processMessage({ topic, partition, message, heartbeat });
        if (result.shouldCommitOffset) {
          const nextOffset = String(BigInt(message.offset) + 1n);
          await this.consumer.commitOffsets([{ topic, partition, offset: nextOffset }]);
        }
      }
    });
  }

  async stop() {
    if (!this.running && !this.shuttingDown) return;
    this.shuttingDown = true;
    this.running = false;
    this.promMetrics?.setWorkerUp(false);
    this.stopRecoveryLoop();
    await this.consumer.stop?.().catch(() => {});
    await this.consumer.disconnect().catch((err) => {
      this.log.warn('Kafka consumer disconnect warning', { reason: err.message });
    });
    await this.producerService.disconnect();
    if (this.cacheInvalidator?.close) {
      await this.cacheInvalidator.close().catch(() => {});
    }
    this.log.info('Kafka ingestion consumer stopped cleanly', {
      metrics: this.metrics.snapshot()
    });
  }

  async _attemptCacheInvalidation({ datasetType, eventId, ingestionId }) {
    if (!this.cacheInvalidator?.invalidateForDataset) {
      return { invalidated: false, reason: 'no_invalidator' };
    }

    const res = await this.cacheInvalidator.invalidateForDataset(datasetType, {
      ingestionId,
      eventId
    });

    if (res?.invalidated || res?.reason === 'redis_unconfigured') {
      if (typeof this.eventRepository.markCacheInvalidated === 'function') {
        await this.eventRepository.markCacheInvalidated({ eventId }).catch((err) => {
          this.log.warn('Failed clearing cacheInvalidationPending marker', {
            eventId,
            reason: err.message
          });
        });
      }
    } else {
      this.promMetrics?.recordCacheInvalidationFailure();
    }

    return res;
  }

  /**
   * Builds a deterministic completion event ID from sourceEventId so replays
   * stay idempotent downstream under at-least-once Kafka delivery.
   */
  _buildDeterministicCompletionEventId(sourceEventId) {
    const hash = crypto
      .createHash('sha256')
      .update(`nexus-completed:${sourceEventId}`)
      .digest('hex')
      .slice(0, 32);
    return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-a${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
  }

  async _attemptCompletionPublish({ eventId, ingestionId, payload }) {
    if (!payload) {
      return { published: false, reason: 'missing_payload' };
    }
    try {
      await this.producerService.publishEvent({
        topic: KAFKA_TOPICS.COMPLETED,
        key: ingestionId,
        event: payload
      });
      if (typeof this.eventRepository.markCompletionPublished === 'function') {
        await this.eventRepository.markCompletionPublished({ eventId }).catch((err) => {
          this.log.warn('Failed clearing completionPublishPending marker', {
            eventId,
            reason: err.message
          });
        });
      }
      return { published: true };
    } catch (err) {
      this.promMetrics?.recordFailed('publish_completed');
      this.log.warn('Deferred Kafka completion event publication for recovery', {
        eventId,
        ingestionId,
        reason: err.message
      });
      return { published: false, reason: err.message };
    }
  }

  async flushPendingCompletionPublications({ limit = 50 } = {}) {
    if (typeof this.eventRepository.findPendingCompletionPublications !== 'function') {
      return { checked: 0, flushed: 0, remaining: 0 };
    }

    const pending = await this.eventRepository.findPendingCompletionPublications({ limit });
    let flushed = 0;
    let remaining = 0;

    for (const record of pending) {
      const res = await this._attemptCompletionPublish({
        eventId: record.eventId,
        ingestionId: record.ingestionId,
        payload: record.completionEventPayload
      });
      if (res.published) flushed += 1;
      else remaining += 1;
    }

    if (pending.length > 0) {
      this.log.info('Processed pending Kafka completion publications', {
        checked: pending.length,
        flushed,
        remaining
      });
    }

    return { checked: pending.length, flushed, remaining };
  }

  /**
   * Bounded, non-overlapping periodic recovery sweep for pending Redis cache invalidations
   * and deferred Kafka completion-event publications.
   */
  async runRecoverySweep({ limit = 50 } = {}) {
    if (this._recoveryInFlight) {
      return { skipped: true };
    }
    this._recoveryInFlight = true;
    try {
      const cacheRes = await this.flushPendingCacheInvalidations({ limit }).catch(() => ({
        checked: 0,
        flushed: 0,
        remaining: 0
      }));
      const pubRes = await this.flushPendingCompletionPublications({ limit }).catch(() => ({
        checked: 0,
        flushed: 0,
        remaining: 0
      }));
      this.promMetrics?.setPendingCounts({
        cacheInvalidations: cacheRes.remaining,
        completionPublications: pubRes.remaining
      });
      return { skipped: false, cache: cacheRes, completion: pubRes };
    } finally {
      this._recoveryInFlight = false;
    }
  }

  startRecoveryLoop() {
    if (this._recoveryTimer || !this.recoveryIntervalMs || this.recoveryIntervalMs <= 0) return;
    this._recoveryTimer = setInterval(() => {
      if (this.shuttingDown) return;
      this.runRecoverySweep().catch(() => {});
    }, this.recoveryIntervalMs);
    this._recoveryTimer.unref?.();
  }

  stopRecoveryLoop() {
    if (this._recoveryTimer) {
      clearInterval(this._recoveryTimer);
      this._recoveryTimer = null;
    }
  }

  /**
   * Drains completed events whose Redis cache invalidation previously failed or crashed
   * before completing. Safe and idempotent to call on startup or periodically.
   */
  async flushPendingCacheInvalidations({ limit = 100 } = {}) {
    if (
      !this.cacheInvalidator?.invalidateForDataset ||
      typeof this.eventRepository.findPendingCacheInvalidations !== 'function'
    ) {
      return { checked: 0, flushed: 0, remaining: 0 };
    }

    const pending = await this.eventRepository.findPendingCacheInvalidations({ limit });
    let flushed = 0;
    let remaining = 0;

    for (const record of pending) {
      const res = await this._attemptCacheInvalidation({
        datasetType: record.datasetId,
        eventId: record.eventId,
        ingestionId: record.ingestionId
      });
      if (res?.invalidated || res?.reason === 'redis_unconfigured') {
        flushed += 1;
      } else {
        remaining += 1;
      }
    }

    if (pending.length > 0) {
      this.log.info('Processed pending post-ingestion cache invalidations', {
        checked: pending.length,
        flushed,
        remaining
      });
    }

    return { checked: pending.length, flushed, remaining };
  }

  async _publishStatusEvent(topic, event, key) {
    try {
      await this.producerService.publishEvent({ topic, event, key });
    } catch (err) {
      this.log.warn('Failed to publish diagnostic status event', {
        topic,
        eventId: event?.eventId,
        reason: err.message
      });
    }
  }

  /**
   * Processes one Kafka message cleanly and returns outcome + whether offset should commit.
   */
  async processMessage({ topic = KAFKA_TOPICS.REQUESTED, partition = 0, message, heartbeat }) {
    const startMs = Date.now();
    this.metrics.recordConsumed();

    const offset = String(message?.offset ?? '0');
    const rawValue = Buffer.isBuffer(message?.value)
      ? message.value.toString('utf8')
      : String(message?.value ?? '');

    let validatedEvent;
    try {
      validatedEvent = parseVersionedKafkaEvent(IngestionRequestedEventSchema, rawValue);
    } catch (validationErr) {
      const classified = classifyProcessingError(validationErr);
      const rawPreview = tryParseRawObject(rawValue);
      const fallbackEventId =
        typeof rawPreview?.eventId === 'string' && rawPreview.eventId.trim()
          ? rawPreview.eventId.trim()
          : `MALFORMED-${topic}-${partition}-${offset}`;

      this.metrics.recordFailure();
      this.promMetrics?.recordFailed('validation');
      this.promMetrics?.recordDlq();
      this.promMetrics?.recordProcessed('dlq');

      await this._publishStatusEvent(
        KAFKA_TOPICS.FAILED,
        {
          eventId: crypto.randomUUID(),
          eventType: KAFKA_EVENT_TYPES.FAILED,
          eventVersion: SUPPORTED_KAFKA_EVENT_VERSION,
          eventTimestamp: new Date().toISOString(),
          sourceEventId: fallbackEventId,
          ingestionId: rawPreview?.ingestionId || `ING-INVALID-${partition}-${offset}`,
          datasetType: String(rawPreview?.datasetType || 'unknown'),
          failureCode: classified.code,
          failureReason: classified.message,
          retryable: false,
          attemptCount: 1,
          isSynthetic: typeof rawPreview?.isSynthetic === 'boolean' ? rawPreview.isSynthetic : true,
          correlationId: String(rawPreview?.correlationId || `CORR-INVALID-${offset}`)
        },
        rawPreview?.ingestionId || fallbackEventId
      );

      await publishToDlq({
        producerService: this.producerService,
        metrics: this.metrics,
        originalTopic: topic,
        originalPartition: partition,
        originalOffset: offset,
        parsedOrRawEvent: { ...rawPreview, eventId: fallbackEventId },
        failureCode: classified.code,
        failureReason: classified.message,
        attemptCount: 0
      });

      await this.eventRepository.markDeadLettered({
        eventId: fallbackEventId,
        ingestionId: rawPreview?.ingestionId || `ING-INVALID-${partition}-${offset}`,
        datasetId: String(rawPreview?.datasetType || 'unknown'),
        correlationId: String(rawPreview?.correlationId || `CORR-INVALID-${offset}`),
        isSynthetic: typeof rawPreview?.isSynthetic === 'boolean' ? rawPreview.isSynthetic : true,
        errorCode: classified.code,
        errorMessage: classified.message,
        dlqTopic: KAFKA_TOPICS.DLQ,
        attemptCount: 0
      });

      this.log.error('Routed invalid Kafka ingestion event straight to DLQ', {
        topic,
        partition,
        offset,
        eventId: fallbackEventId,
        failureCode: classified.code
      });

      return { status: 'dlq', shouldCommitOffset: true, failureCode: classified.code };
    }

    const traceMeta = {
      eventId: validatedEvent.eventId,
      ingestionId: validatedEvent.ingestionId,
      correlationId: validatedEvent.correlationId,
      topic,
      partition,
      offset
    };

    try {
      const { value: runResult, attemptCount } = await executeWithRetry(
        async (attempt) => {
          if (typeof heartbeat === 'function') {
            await heartbeat().catch(() => {});
          }

          const claim = await this.eventRepository.claimEvent({
            eventId: validatedEvent.eventId,
            ingestionId: validatedEvent.ingestionId,
            datasetId: validatedEvent.datasetId,
            correlationId: validatedEvent.correlationId,
            isSynthetic: validatedEvent.isSynthetic,
            leaseMs: this.processingLeaseMs
          });

          const claimedAttempt = claim.record?.attemptCount;

          if (claim.outcome === 'already_completed') {
            this.metrics.recordDuplicateSkipped();
            this.promMetrics?.recordProcessed('duplicate_skipped');
            if (claim.record?.cacheInvalidationPending === true) {
              await this._attemptCacheInvalidation({
                datasetType: validatedEvent.datasetType,
                eventId: validatedEvent.eventId,
                ingestionId: validatedEvent.ingestionId
              });
            }
            if (claim.record?.completionPublishPending === true) {
              await this._attemptCompletionPublish({
                eventId: validatedEvent.eventId,
                ingestionId: validatedEvent.ingestionId,
                payload: claim.record.completionEventPayload
              });
            }
            this.log.info('Skipped already-completed Kafka ingestion event (idempotent)', traceMeta);
            return { duplicateSkipped: true, record: claim.record };
          }

          if (claim.outcome === 'already_dlq') {
            this.metrics.recordDuplicateSkipped();
            this.promMetrics?.recordProcessed('already_dlq');
            this.log.info('Skipped previously dead-lettered Kafka ingestion event', traceMeta);
            return { alreadyDlq: true, record: claim.record };
          }

          if (claim.outcome === 'in_progress') {
            throw new TransientIngestionError(
              'EVENT_IN_PROGRESS',
              `Event ${validatedEvent.eventId} currently held by an active worker lease`
            );
          }

          await this._publishStatusEvent(
            KAFKA_TOPICS.PROCESSING,
            {
              eventId: crypto.randomUUID(),
              eventType: KAFKA_EVENT_TYPES.PROCESSING,
              eventVersion: SUPPORTED_KAFKA_EVENT_VERSION,
              eventTimestamp: new Date().toISOString(),
              sourceEventId: validatedEvent.eventId,
              ingestionId: validatedEvent.ingestionId,
              datasetType: validatedEvent.datasetType,
              attemptCount: claim.record.attemptCount,
              isSynthetic: validatedEvent.isSynthetic,
              correlationId: validatedEvent.correlationId
            },
            validatedEvent.ingestionId
          );

          const resolvedFile = await this.resolveFileFn(validatedEvent.fileReference, {
            dataRoot: this.dataRoot,
            checkExists: true
          });

          const ingestionResult = await this.ingestFileFn({
            filePath: resolvedFile.absolutePath,
            datasetType: validatedEvent.datasetType,
            provenance: validatedEvent.provenance,
            repository: this.ingestionRepository,
            taxonomy: this.taxonomy
          });

          if (ingestionResult.headerError) {
            throw new PermanentIngestionError(
              ingestionResult.headerError.code || 'CSV_HEADER_ERROR',
              ingestionResult.headerError.message
            );
          }

          const durationMs = Date.now() - startMs;
          const resultSummary = {
            ingestionId: ingestionResult.ingestionJob.ingestionId,
            processingStatus: ingestionResult.status,
            recordsProcessed: ingestionResult.ingestionJob.recordsProcessed,
            recordsAccepted: ingestionResult.ingestionJob.recordsAccepted,
            recordsRejected: ingestionResult.ingestionJob.recordsRejected,
            duplicatesSkipped: ingestionResult.ingestionJob.duplicatesSkipped
          };

          const completionEventPayload = {
            eventId: this._buildDeterministicCompletionEventId(validatedEvent.eventId),
            eventType: KAFKA_EVENT_TYPES.COMPLETED,
            eventVersion: SUPPORTED_KAFKA_EVENT_VERSION,
            eventTimestamp: new Date().toISOString(),
            sourceEventId: validatedEvent.eventId,
            ingestionId: validatedEvent.ingestionId,
            datasetType: validatedEvent.datasetType,
            processingStatus:
              ingestionResult.status === 'completed_with_errors'
                ? 'completed_with_errors'
                : 'completed',
            recordsProcessed: ingestionResult.ingestionJob.recordsProcessed,
            recordsAccepted: ingestionResult.ingestionJob.recordsAccepted,
            recordsRejected: ingestionResult.ingestionJob.recordsRejected,
            duplicatesSkipped: ingestionResult.ingestionJob.duplicatesSkipped,
            isSynthetic: validatedEvent.isSynthetic,
            correlationId: validatedEvent.correlationId,
            durationMs
          };

          // Lease-fenced completion transition prevents expired workers from overwriting newer attempts
          const completedRecord = await this.eventRepository.markCompleted({
            eventId: validatedEvent.eventId,
            expectedAttempt: claimedAttempt,
            resultSummary,
            cacheInvalidationPending: Boolean(this.cacheInvalidator?.invalidateForDataset),
            completionPublishPending: true,
            completionEventPayload
          });

          if (!completedRecord) {
            this.promMetrics?.recordProcessed('fenced');
            this.log.warn('Skipped completion write because processing lease was reclaimed by another attempt', {
              ...traceMeta,
              claimedAttempt
            });
            return { duplicateSkipped: true, leaseFenced: true };
          }

          // Invalidate Redis analytics cache namespaces strictly after MongoDB persistence succeeds
          if (this.cacheInvalidator?.invalidateForDataset) {
            await this._attemptCacheInvalidation({
              datasetType: validatedEvent.datasetType,
              eventId: validatedEvent.eventId,
              ingestionId: validatedEvent.ingestionId
            });
          }

          // Publish authoritative completion event; durable pending marker recovers failures later
          await this._attemptCompletionPublish({
            eventId: validatedEvent.eventId,
            ingestionId: validatedEvent.ingestionId,
            payload: completionEventPayload
          });

          this.metrics.recordSuccess(durationMs);
          this.promMetrics?.recordCompleted(validatedEvent.datasetType, durationMs);
          this.log.info('Completed Kafka CSV ingestion event', {
            ...traceMeta,
            attempt,
            durationMs,
            ...resultSummary
          });

          return { duplicateSkipped: false, ingestionResult, durationMs };
        },
        {
          maxRetries: this.maxRetries,
          baseDelayMs: this.retryBaseDelayMs,
          maxDelayMs: this.retryMaxDelayMs,
          sleepFn: this.sleepFn,
          randomFn: this.randomFn,
          onRetry: async ({ attempt, delayMs, classified }) => {
            this.metrics.recordRetry();
            this.promMetrics?.recordRetry();
            if (classified.code !== 'EVENT_IN_PROGRESS') {
              await this.eventRepository.markRetryableFailure({
                eventId: validatedEvent.eventId,
                errorCode: classified.code,
                errorMessage: classified.message
              });
            }
            this.log.warn('Retrying transient Kafka ingestion failure', {
              ...traceMeta,
              attempt,
              delayMs,
              failureCode: classified.code
            });
          }
        }
      );

      return {
        status: runResult.duplicateSkipped
          ? 'duplicate_skipped'
          : runResult.alreadyDlq
          ? 'already_dlq'
          : 'completed',
        attemptCount,
        shouldCommitOffset: true,
        ...runResult
      };
    } catch (error) {
      const classified = classifyProcessingError(error);
      const attemptCount = error.attemptCount || 1;
      this.metrics.recordFailure();
      this.promMetrics?.recordFailed('processing');
      this.promMetrics?.recordDlq();
      this.promMetrics?.recordProcessed('dlq');

      await this._publishStatusEvent(
        KAFKA_TOPICS.FAILED,
        {
          eventId: crypto.randomUUID(),
          eventType: KAFKA_EVENT_TYPES.FAILED,
          eventVersion: SUPPORTED_KAFKA_EVENT_VERSION,
          eventTimestamp: new Date().toISOString(),
          sourceEventId: validatedEvent.eventId,
          ingestionId: validatedEvent.ingestionId,
          datasetType: validatedEvent.datasetType,
          failureCode: classified.code,
          failureReason: classified.message,
          retryable: classified.retryable,
          attemptCount,
          isSynthetic: validatedEvent.isSynthetic,
          correlationId: validatedEvent.correlationId
        },
        validatedEvent.ingestionId
      );

      await publishToDlq({
        producerService: this.producerService,
        metrics: this.metrics,
        originalTopic: topic,
        originalPartition: partition,
        originalOffset: offset,
        parsedOrRawEvent: validatedEvent,
        failureCode: classified.code,
        failureReason: classified.message,
        attemptCount
      });

      await this.eventRepository.markDeadLettered({
        eventId: validatedEvent.eventId,
        ingestionId: validatedEvent.ingestionId,
        datasetId: validatedEvent.datasetId,
        correlationId: validatedEvent.correlationId,
        isSynthetic: validatedEvent.isSynthetic,
        errorCode: classified.code,
        errorMessage: classified.message,
        dlqTopic: KAFKA_TOPICS.DLQ,
        attemptCount
      });

      this.log.error('Kafka ingestion exhausted retries or failed permanently; routed to DLQ', {
        ...traceMeta,
        attemptCount,
        failureCode: classified.code
      });

      return {
        status: 'dlq',
        attemptCount,
        failureCode: classified.code,
        shouldCommitOffset: true
      };
    }
  }
}
