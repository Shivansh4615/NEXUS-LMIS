import crypto from 'node:crypto';
import { KAFKA_EVENT_TYPES, SUPPORTED_KAFKA_EVENT_VERSION } from '../../../../data/schemas/index.js';
import { KAFKA_TOPICS } from './topics.js';

const SENSITIVE_KEY_PATTERN = /(password|secret|token|authorization|cookie|credential)/i;

/**
 * Redacts any accidental secret-like fields before storing or publishing DLQ diagnostic envelopes.
 */
export function sanitizeEventForDlq(rawEvent) {
  if (!rawEvent || typeof rawEvent !== 'object' || Array.isArray(rawEvent)) {
    return {
      rawType: typeof rawEvent,
      previewLength: typeof rawEvent === 'string' ? rawEvent.length : 0
    };
  }

  const sanitized = {};
  for (const [key, value] of Object.entries(rawEvent)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      sanitized[key] = '[REDACTED]';
      continue;
    }
    if (key === 'csvContent' || key === 'rows' || key === 'rawRows') {
      sanitized[key] = '[OMITTED_BULK_DATA]';
      continue;
    }
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      sanitized[key] = sanitizeEventForDlq(value);
    } else {
      sanitized[key] = value;
    }
  }
  return sanitized;
}

export function buildDlqEnvelope({
  originalTopic,
  originalPartition,
  originalOffset,
  parsedOrRawEvent,
  failureCode,
  failureReason,
  attemptCount
}) {
  const now = new Date().toISOString();
  const safeOriginal = sanitizeEventForDlq(parsedOrRawEvent);
  const originalEventId =
    typeof parsedOrRawEvent?.eventId === 'string' && parsedOrRawEvent.eventId.trim()
      ? parsedOrRawEvent.eventId.trim()
      : null;
  const ingestionId =
    typeof parsedOrRawEvent?.ingestionId === 'string' && parsedOrRawEvent.ingestionId.trim()
      ? parsedOrRawEvent.ingestionId.trim()
      : null;
  const datasetType =
    typeof parsedOrRawEvent?.datasetType === 'string' && parsedOrRawEvent.datasetType.trim()
      ? parsedOrRawEvent.datasetType.trim()
      : null;
  const correlationId =
    typeof parsedOrRawEvent?.correlationId === 'string' && parsedOrRawEvent.correlationId.trim()
      ? parsedOrRawEvent.correlationId.trim()
      : null;

  return {
    eventId: crypto.randomUUID(),
    eventType: KAFKA_EVENT_TYPES.DLQ,
    eventVersion: SUPPORTED_KAFKA_EVENT_VERSION,
    eventTimestamp: now,
    originalTopic,
    originalPartition: Number.isInteger(originalPartition) ? originalPartition : 0,
    originalOffset: String(originalOffset ?? '0'),
    originalEventId,
    ingestionId,
    datasetType,
    correlationId,
    failureReason: String(failureReason || 'Unrecoverable failure').slice(0, 500),
    failureCode: String(failureCode || 'DLQ_ROUTED').slice(0, 100),
    attemptCount: Math.max(0, Number(attemptCount) || 0),
    failedAt: now,
    originalEvent: safeOriginal
  };
}

/**
 * Replays a dead-lettered event safely by resetting its event_processing_records entry
 * and republishing an updated ingestion.requested message with replay correlation metadata.
 */
export async function replayDlqEvent({
  dlqEnvelope,
  eventRepository,
  producerService
}) {
  const targetEventId = dlqEnvelope?.originalEventId || dlqEnvelope?.originalEvent?.eventId;
  if (!targetEventId) {
    throw new Error('Cannot replay DLQ envelope without originalEventId');
  }

  const original = dlqEnvelope.originalEvent;
  if (!original || typeof original !== 'object' || !original.datasetType || !original.fileReference) {
    throw new Error('DLQ envelope originalEvent lacks datasetType or fileReference required for replay');
  }

  const resetRecord = await eventRepository.resetForReplay({ eventId: targetEventId });
  const replayCorrelationId = `REPLAY-${crypto.randomUUID().slice(0, 12).toUpperCase()}`;

  const republished = await producerService.publishIngestionRequested({
    eventId: targetEventId,
    ingestionId: original.ingestionId,
    datasetType: original.datasetType,
    sourceId: original.sourceId || 'replay-operator',
    fileReference: original.fileReference,
    isSynthetic: typeof original.isSynthetic === 'boolean' ? original.isSynthetic : true,
    correlationId: replayCorrelationId,
    provenance: original.provenance || {}
  });

  return {
    replayedEventId: targetEventId,
    ingestionId: original.ingestionId,
    replayCount: resetRecord?.replayCount ?? 1,
    correlationId: replayCorrelationId,
    published: republished
  };
}

export async function publishToDlq({
  producerService,
  metrics,
  originalTopic = KAFKA_TOPICS.REQUESTED,
  originalPartition = 0,
  originalOffset = '0',
  parsedOrRawEvent,
  failureCode,
  failureReason,
  attemptCount
}) {
  const dlqEvent = buildDlqEnvelope({
    originalTopic,
    originalPartition,
    originalOffset,
    parsedOrRawEvent,
    failureCode,
    failureReason,
    attemptCount
  });

  const result = await producerService.publishEvent({
    topic: KAFKA_TOPICS.DLQ,
    event: dlqEvent,
    key: dlqEvent.originalEventId || dlqEvent.ingestionId || dlqEvent.eventId
  });

  if (metrics) {
    metrics.recordDlq();
  }

  return { dlqEvent, publishResult: result };
}
