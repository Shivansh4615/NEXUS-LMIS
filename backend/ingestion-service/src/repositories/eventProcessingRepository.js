import { KAFKA_EVENT_COLLECTIONS } from '../db/eventProcessingSchema.js';
import { DatabaseOperationError } from './ingestionRepository.js';

const RECLAIMABLE_STATUSES = ['received', 'failed'];

/**
 * In-memory implementation matching MongoEventProcessingRepository semantics for offline tests.
 */
export class InMemoryEventProcessingRepository {
  constructor() {
    this.events = new Map();
  }

  async claimEvent({
    eventId,
    ingestionId,
    datasetId,
    correlationId,
    isSynthetic = true,
    leaseMs = 120000,
    now = new Date()
  }) {
    const existing = this.events.get(eventId);
    const nowDate = now instanceof Date ? now : new Date(now);
    const leaseExpires = new Date(nowDate.getTime() + leaseMs);

    if (!existing) {
      const created = {
        eventId,
        ingestionId,
        datasetId,
        status: 'processing',
        attemptCount: 1,
        receivedAt: nowDate,
        processingStartedAt: nowDate,
        processingLeaseExpiresAt: leaseExpires,
        completedAt: null,
        failedAt: null,
        lastErrorCode: null,
        lastErrorMessage: null,
        dlqTopic: null,
        dlqPublishedAt: null,
        replayCount: 0,
        correlationId,
        isSynthetic,
        resultSummary: null
      };
      this.events.set(eventId, created);
      return { outcome: 'claimed', record: { ...created } };
    }

    if (existing.status === 'completed') {
      return { outcome: 'already_completed', record: { ...existing } };
    }
    if (existing.status === 'dlq') {
      return { outcome: 'already_dlq', record: { ...existing } };
    }
    const leaseExpired =
      existing.status === 'processing' &&
      existing.processingLeaseExpiresAt &&
      new Date(existing.processingLeaseExpiresAt).getTime() <= nowDate.getTime();

    if (!RECLAIMABLE_STATUSES.includes(existing.status) && !leaseExpired) {
      return { outcome: 'in_progress', record: { ...existing } };
    }

    const updated = {
      ...existing,
      status: 'processing',
      attemptCount: existing.attemptCount + 1,
      processingStartedAt: nowDate,
      processingLeaseExpiresAt: leaseExpires,
      lastErrorCode: null,
      lastErrorMessage: null
    };
    this.events.set(eventId, updated);
    return { outcome: 'claimed', record: { ...updated } };
  }

  async markCompleted({
    eventId,
    expectedAttempt = null,
    resultSummary = null,
    cacheInvalidationPending = true,
    completionPublishPending = false,
    completionEventPayload = null,
    now = new Date()
  }) {
    const existing = this.events.get(eventId);
    if (!existing) return null;
    if (
      expectedAttempt !== null &&
      (existing.status !== 'processing' || existing.attemptCount !== expectedAttempt)
    ) {
      return null;
    }
    const completedAt = now instanceof Date ? now : new Date(now);
    const updated = {
      ...existing,
      status: 'completed',
      completedAt,
      processingLeaseExpiresAt: null,
      lastErrorCode: null,
      lastErrorMessage: null,
      cacheInvalidationPending: Boolean(cacheInvalidationPending),
      cacheInvalidatedAt: null,
      completionPublishPending: Boolean(completionPublishPending),
      completionPublishedAt: null,
      completionEventPayload: completionEventPayload || null,
      resultSummary
    };
    this.events.set(eventId, updated);
    return { ...updated };
  }

  async markCompletionPublished({ eventId, now = new Date() }) {
    const existing = this.events.get(eventId);
    if (!existing) return null;
    const updated = {
      ...existing,
      completionPublishPending: false,
      completionPublishedAt: now instanceof Date ? now : new Date(now)
    };
    this.events.set(eventId, updated);
    return { ...updated };
  }

  async findPendingCompletionPublications({ limit = 100 } = {}) {
    return Array.from(this.events.values())
      .filter((r) => r.status === 'completed' && r.completionPublishPending === true)
      .slice(0, limit);
  }

  async markCacheInvalidated({ eventId, now = new Date() }) {
    const existing = this.events.get(eventId);
    if (!existing) return null;
    const updated = {
      ...existing,
      cacheInvalidationPending: false,
      cacheInvalidatedAt: now instanceof Date ? now : new Date(now)
    };
    this.events.set(eventId, updated);
    return { ...updated };
  }

  async findPendingCacheInvalidations({ limit = 100 } = {}) {
    return Array.from(this.events.values())
      .filter((r) => r.status === 'completed' && r.cacheInvalidationPending === true)
      .slice(0, limit);
  }

  async markRetryableFailure({ eventId, expectedAttempt = null, errorCode, errorMessage, now = new Date() }) {
    const existing = this.events.get(eventId);
    if (!existing) return null;
    if (
      expectedAttempt !== null &&
      (existing.status !== 'processing' || existing.attemptCount !== expectedAttempt)
    ) {
      return null;
    }
    const failedAt = now instanceof Date ? now : new Date(now);
    const updated = {
      ...existing,
      status: 'failed',
      failedAt,
      processingLeaseExpiresAt: null,
      lastErrorCode: String(errorCode || 'RETRYABLE_ERROR').slice(0, 100),
      lastErrorMessage: String(errorMessage || 'Transient processing error').slice(0, 480)
    };
    this.events.set(eventId, updated);
    return { ...updated };
  }

  async markDeadLettered({
    eventId,
    ingestionId,
    datasetId = 'unknown',
    correlationId = 'unknown',
    isSynthetic = true,
    errorCode,
    errorMessage,
    dlqTopic,
    attemptCount = 1,
    now = new Date()
  }) {
    const failedAt = now instanceof Date ? now : new Date(now);
    const existing = this.events.get(eventId);
    const updated = existing
      ? {
          ...existing,
          status: 'dlq',
          failedAt,
          processingLeaseExpiresAt: null,
          lastErrorCode: String(errorCode || 'DLQ_ROUTED').slice(0, 100),
          lastErrorMessage: String(errorMessage || 'Moved to DLQ').slice(0, 480),
          dlqTopic,
          dlqPublishedAt: failedAt
        }
      : {
          eventId,
          ingestionId: ingestionId || `ING-UNKNOWN-${eventId.slice(0, 8)}`,
          datasetId,
          status: 'dlq',
          attemptCount,
          receivedAt: failedAt,
          processingStartedAt: null,
          processingLeaseExpiresAt: null,
          completedAt: null,
          failedAt,
          lastErrorCode: String(errorCode || 'DLQ_ROUTED').slice(0, 100),
          lastErrorMessage: String(errorMessage || 'Moved to DLQ').slice(0, 480),
          dlqTopic,
          dlqPublishedAt: failedAt,
          replayCount: 0,
          correlationId,
          isSynthetic,
          resultSummary: null
        };
    this.events.set(eventId, updated);
    return { ...updated };
  }

  async resetForReplay({ eventId }) {
    const existing = this.events.get(eventId);
    if (!existing) return null;
    const updated = {
      ...existing,
      status: 'received',
      processingLeaseExpiresAt: null,
      lastErrorCode: null,
      lastErrorMessage: null,
      dlqTopic: null,
      dlqPublishedAt: null,
      replayCount: (existing.replayCount || 0) + 1
    };
    this.events.set(eventId, updated);
    return { ...updated };
  }

  async findByEventId(eventId) {
    const record = this.events.get(eventId);
    return record ? { ...record } : null;
  }

  async listDlqEvents({ limit = 50 } = {}) {
    return Array.from(this.events.values())
      .filter((r) => r.status === 'dlq')
      .slice(0, limit);
  }
}

/**
 * MongoDB repository enforcing atomic lease-based event claims, stale-lock recovery,
 * and idempotent state transitions over `event_processing_records`.
 */
export class MongoEventProcessingRepository {
  constructor(db) {
    if (!db || typeof db.collection !== 'function') {
      throw new TypeError('MongoEventProcessingRepository requires a valid MongoDB Db instance');
    }
    this.db = db;
    this.collectionName = KAFKA_EVENT_COLLECTIONS.EVENT_PROCESSING_RECORDS;
  }

  _collection() {
    return this.db.collection(this.collectionName);
  }

  async claimEvent({
    eventId,
    ingestionId,
    datasetId,
    correlationId,
    isSynthetic = true,
    leaseMs = 120000,
    now = new Date()
  }) {
    const nowDate = now instanceof Date ? now : new Date(now);
    const leaseExpires = new Date(nowDate.getTime() + leaseMs);

    try {
      const claimed = await this._collection().findOneAndUpdate(
        {
          eventId,
          $or: [
            { status: { $in: RECLAIMABLE_STATUSES } },
            { status: 'processing', processingLeaseExpiresAt: { $lte: nowDate } }
          ]
        },
        {
          $set: {
            status: 'processing',
            processingStartedAt: nowDate,
            processingLeaseExpiresAt: leaseExpires,
            lastErrorCode: null,
            lastErrorMessage: null
          },
          $inc: { attemptCount: 1 },
          $setOnInsert: {
            eventId,
            ingestionId,
            datasetId,
            receivedAt: nowDate,
            completedAt: null,
            failedAt: null,
            dlqTopic: null,
            dlqPublishedAt: null,
            replayCount: 0,
            correlationId,
            isSynthetic: Boolean(isSynthetic),
            resultSummary: null
          }
        },
        { upsert: true, returnDocument: 'after' }
      );

      if (claimed) {
        return { outcome: 'claimed', record: claimed };
      }
    } catch (error) {
      if (error?.code !== 11000) {
        throw new DatabaseOperationError('claimEvent', this.collectionName, error.message, error);
      }
    }

    const existing = await this.findByEventId(eventId);
    if (!existing) {
      throw new DatabaseOperationError(
        'claimEvent',
        this.collectionName,
        'Concurrent event state conflict'
      );
    }

    if (existing.status === 'completed') {
      return { outcome: 'already_completed', record: existing };
    }
    if (existing.status === 'dlq') {
      return { outcome: 'already_dlq', record: existing };
    }
    return { outcome: 'in_progress', record: existing };
  }

  async markCompleted({
    eventId,
    expectedAttempt = null,
    resultSummary = null,
    cacheInvalidationPending = true,
    completionPublishPending = false,
    completionEventPayload = null,
    now = new Date()
  }) {
    const completedAt = now instanceof Date ? now : new Date(now);
    const filter =
      expectedAttempt !== null
        ? { eventId, status: 'processing', attemptCount: expectedAttempt }
        : { eventId };
    try {
      return await this._collection().findOneAndUpdate(
        filter,
        {
          $set: {
            status: 'completed',
            completedAt,
            processingLeaseExpiresAt: null,
            lastErrorCode: null,
            lastErrorMessage: null,
            cacheInvalidationPending: Boolean(cacheInvalidationPending),
            cacheInvalidatedAt: null,
            completionPublishPending: Boolean(completionPublishPending),
            completionPublishedAt: null,
            completionEventPayload: completionEventPayload || null,
            resultSummary
          }
        },
        { returnDocument: 'after' }
      );
    } catch (error) {
      throw new DatabaseOperationError('markCompleted', this.collectionName, error.message, error);
    }
  }

  async markCompletionPublished({ eventId, now = new Date() }) {
    const publishedAt = now instanceof Date ? now : new Date(now);
    try {
      return await this._collection().findOneAndUpdate(
        { eventId },
        {
          $set: {
            completionPublishPending: false,
            completionPublishedAt: publishedAt
          }
        },
        { returnDocument: 'after' }
      );
    } catch (error) {
      throw new DatabaseOperationError(
        'markCompletionPublished',
        this.collectionName,
        error.message,
        error
      );
    }
  }

  async findPendingCompletionPublications({ limit = 100 } = {}) {
    try {
      return await this._collection()
        .find({ status: 'completed', completionPublishPending: true })
        .sort({ completedAt: 1 })
        .limit(limit)
        .toArray();
    } catch (error) {
      throw new DatabaseOperationError(
        'findPendingCompletionPublications',
        this.collectionName,
        error.message,
        error
      );
    }
  }

  async markCacheInvalidated({ eventId, now = new Date() }) {
    const invalidatedAt = now instanceof Date ? now : new Date(now);
    try {
      return await this._collection().findOneAndUpdate(
        { eventId },
        {
          $set: {
            cacheInvalidationPending: false,
            cacheInvalidatedAt: invalidatedAt
          }
        },
        { returnDocument: 'after' }
      );
    } catch (error) {
      throw new DatabaseOperationError(
        'markCacheInvalidated',
        this.collectionName,
        error.message,
        error
      );
    }
  }

  async findPendingCacheInvalidations({ limit = 100 } = {}) {
    try {
      return await this._collection()
        .find({ status: 'completed', cacheInvalidationPending: true })
        .sort({ completedAt: 1 })
        .limit(limit)
        .toArray();
    } catch (error) {
      throw new DatabaseOperationError(
        'findPendingCacheInvalidations',
        this.collectionName,
        error.message,
        error
      );
    }
  }

  async markRetryableFailure({ eventId, expectedAttempt = null, errorCode, errorMessage, now = new Date() }) {
    const failedAt = now instanceof Date ? now : new Date(now);
    const filter =
      expectedAttempt !== null
        ? { eventId, status: 'processing', attemptCount: expectedAttempt }
        : { eventId };
    try {
      return await this._collection().findOneAndUpdate(
        filter,
        {
          $set: {
            status: 'failed',
            failedAt,
            processingLeaseExpiresAt: null,
            lastErrorCode: String(errorCode || 'RETRYABLE_ERROR').slice(0, 100),
            lastErrorMessage: String(errorMessage || 'Transient processing error').slice(0, 480)
          }
        },
        { returnDocument: 'after' }
      );
    } catch (error) {
      throw new DatabaseOperationError(
        'markRetryableFailure',
        this.collectionName,
        error.message,
        error
      );
    }
  }

  async markDeadLettered({
    eventId,
    ingestionId,
    datasetId = 'unknown',
    correlationId = 'unknown',
    isSynthetic = true,
    errorCode,
    errorMessage,
    dlqTopic,
    attemptCount = 1,
    now = new Date()
  }) {
    const failedAt = now instanceof Date ? now : new Date(now);
    try {
      return await this._collection().findOneAndUpdate(
        { eventId },
        {
          $set: {
            status: 'dlq',
            failedAt,
            processingLeaseExpiresAt: null,
            lastErrorCode: String(errorCode || 'DLQ_ROUTED').slice(0, 100),
            lastErrorMessage: String(errorMessage || 'Moved to DLQ').slice(0, 480),
            dlqTopic,
            dlqPublishedAt: failedAt
          },
          $setOnInsert: {
            eventId,
            ingestionId: ingestionId || `ING-UNKNOWN-${String(eventId).slice(0, 8)}`,
            datasetId,
            attemptCount,
            receivedAt: failedAt,
            processingStartedAt: null,
            completedAt: null,
            replayCount: 0,
            correlationId,
            isSynthetic: Boolean(isSynthetic),
            resultSummary: null
          }
        },
        { upsert: true, returnDocument: 'after' }
      );
    } catch (error) {
      throw new DatabaseOperationError(
        'markDeadLettered',
        this.collectionName,
        error.message,
        error
      );
    }
  }

  async resetForReplay({ eventId }) {
    try {
      return await this._collection().findOneAndUpdate(
        { eventId, status: { $in: ['dlq', 'failed'] } },
        {
          $set: {
            status: 'received',
            processingLeaseExpiresAt: null,
            lastErrorCode: null,
            lastErrorMessage: null,
            dlqTopic: null,
            dlqPublishedAt: null
          },
          $inc: { replayCount: 1 }
        },
        { returnDocument: 'after' }
      );
    } catch (error) {
      throw new DatabaseOperationError('resetForReplay', this.collectionName, error.message, error);
    }
  }

  async findByEventId(eventId) {
    try {
      return await this._collection().findOne({ eventId });
    } catch (error) {
      throw new DatabaseOperationError('findByEventId', this.collectionName, error.message, error);
    }
  }

  async listDlqEvents({ limit = 50 } = {}) {
    try {
      return await this._collection()
        .find({ status: 'dlq' })
        .sort({ failedAt: -1 })
        .limit(limit)
        .toArray();
    } catch (error) {
      throw new DatabaseOperationError('listDlqEvents', this.collectionName, error.message, error);
    }
  }
}
