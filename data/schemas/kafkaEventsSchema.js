import { z } from './zod.js';
import { ISODateStringSchema, SourceTypeSchema } from './common.js';

export const SUPPORTED_KAFKA_EVENT_VERSION = 1;

export const KAFKA_DATASET_TYPES = Object.freeze([
  'job_demand',
  'training_capacity',
  'candidate_supply',
  'historical_demand'
]);

export const KafkaDatasetTypeSchema = z.enum(KAFKA_DATASET_TYPES);

export const KAFKA_EVENT_TYPES = Object.freeze({
  REQUESTED: 'ingestion.requested',
  PROCESSING: 'ingestion.processing',
  COMPLETED: 'ingestion.completed',
  FAILED: 'ingestion.failed',
  DLQ: 'ingestion.dlq'
});

const SAFE_FILE_REF_REGEX = /^(?!.*(?:^|[\\/])\.\.(?:[\\/]|$))(?!\/)(?!\\)(?![A-Za-z]:)(?!.*\0)[A-Za-z0-9_./:-]+$/;

export const ApprovedFileReferenceSchema = z
  .string({ required_error: 'fileReference is required' })
  .trim()
  .min(3, 'fileReference must be non-empty')
  .max(255, 'fileReference must not exceed 255 characters')
  .refine((val) => SAFE_FILE_REF_REGEX.test(val) && !val.includes('\\'), {
    message: 'fileReference contains unsafe path characters or traversal segments'
  })
  .refine((val) => val.startsWith('pilot:') || val.endsWith('.csv'), {
    message: 'fileReference must reference an approved pilot alias or .csv dataset path'
  });

export const EventProvenanceSchema = z
  .object({
    source: z.string().trim().min(1).max(200),
    sourceType: SourceTypeSchema,
    reportingPeriod: z.string().trim().min(1).max(64).default('unknown'),
    geographicCoverage: z.string().trim().min(1).max(200).default('India (Pilot)'),
    isSynthetic: z.boolean()
  })
  .strict();

export const IngestionRequestedEventSchema = z
  .object({
    eventId: z.string().trim().min(8).max(128),
    eventType: z.literal(KAFKA_EVENT_TYPES.REQUESTED),
    eventVersion: z.literal(SUPPORTED_KAFKA_EVENT_VERSION),
    eventTimestamp: ISODateStringSchema,
    ingestionId: z.string().trim().min(4).max(128),
    datasetId: KafkaDatasetTypeSchema,
    datasetType: KafkaDatasetTypeSchema,
    sourceId: z.string().trim().min(1).max(128),
    fileReference: ApprovedFileReferenceSchema,
    isSynthetic: z.boolean(),
    correlationId: z.string().trim().min(4).max(128),
    provenance: EventProvenanceSchema
  })
  .strict()
  .refine((val) => val.datasetId === val.datasetType, {
    message: 'datasetId and datasetType must match',
    path: ['datasetType']
  })
  .refine((val) => val.isSynthetic === val.provenance.isSynthetic, {
    message: 'Top-level isSynthetic flag must match provenance.isSynthetic',
    path: ['isSynthetic']
  });

export const IngestionProcessingEventSchema = z
  .object({
    eventId: z.string().trim().min(8).max(128),
    eventType: z.literal(KAFKA_EVENT_TYPES.PROCESSING),
    eventVersion: z.literal(SUPPORTED_KAFKA_EVENT_VERSION),
    eventTimestamp: ISODateStringSchema,
    sourceEventId: z.string().trim().min(8).max(128),
    ingestionId: z.string().trim().min(4).max(128),
    datasetType: KafkaDatasetTypeSchema,
    attemptCount: z.number().int().min(1),
    isSynthetic: z.boolean(),
    correlationId: z.string().trim().min(4).max(128)
  })
  .strict();

export const IngestionCompletedEventSchema = z
  .object({
    eventId: z.string().trim().min(8).max(128),
    eventType: z.literal(KAFKA_EVENT_TYPES.COMPLETED),
    eventVersion: z.literal(SUPPORTED_KAFKA_EVENT_VERSION),
    eventTimestamp: ISODateStringSchema,
    sourceEventId: z.string().trim().min(8).max(128),
    ingestionId: z.string().trim().min(4).max(128),
    datasetType: KafkaDatasetTypeSchema,
    processingStatus: z.enum(['completed', 'completed_with_errors']),
    recordsProcessed: z.number().int().nonnegative(),
    recordsAccepted: z.number().int().nonnegative(),
    recordsRejected: z.number().int().nonnegative(),
    duplicatesSkipped: z.number().int().nonnegative(),
    isSynthetic: z.boolean(),
    correlationId: z.string().trim().min(4).max(128),
    durationMs: z.number().nonnegative()
  })
  .strict();

export const IngestionFailedEventSchema = z
  .object({
    eventId: z.string().trim().min(8).max(128),
    eventType: z.literal(KAFKA_EVENT_TYPES.FAILED),
    eventVersion: z.literal(SUPPORTED_KAFKA_EVENT_VERSION),
    eventTimestamp: ISODateStringSchema,
    sourceEventId: z.string().trim().min(8).max(128),
    ingestionId: z.string().trim().min(4).max(128),
    datasetType: z.string().trim().min(1).max(64),
    failureCode: z.string().trim().min(1).max(100),
    failureReason: z.string().trim().min(1).max(500),
    retryable: z.boolean(),
    attemptCount: z.number().int().min(0),
    isSynthetic: z.boolean().default(true),
    correlationId: z.string().trim().min(4).max(128)
  })
  .strict();

export const IngestionDlqEventSchema = z
  .object({
    eventId: z.string().trim().min(8).max(128),
    eventType: z.literal(KAFKA_EVENT_TYPES.DLQ),
    eventVersion: z.literal(SUPPORTED_KAFKA_EVENT_VERSION),
    eventTimestamp: ISODateStringSchema,
    originalTopic: z.string().trim().min(1).max(128),
    originalPartition: z.number().int().nonnegative(),
    originalOffset: z.string().trim().min(1).max(64),
    originalEventId: z.string().trim().min(1).max(128).nullable(),
    ingestionId: z.string().trim().min(1).max(128).nullable(),
    datasetType: z.string().trim().min(1).max(64).nullable(),
    correlationId: z.string().trim().min(1).max(128).nullable(),
    failureReason: z.string().trim().min(1).max(500),
    failureCode: z.string().trim().min(1).max(100),
    attemptCount: z.number().int().nonnegative(),
    failedAt: ISODateStringSchema,
    originalEvent: z
      .record(z.unknown())
      .refine((obj) => Object.keys(obj).length <= 50, {
        message: 'originalEvent exceeds maximum key count (50)'
      })
  })
  .strict();

export class KafkaEventValidationError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'KafkaEventValidationError';
    this.code = code;
    this.details = details;
  }
}

/**
 * Parses and validates an incoming raw JSON string or object against a versioned event schema.
 * Explicitly distinguishes unsupported eventVersion values from structural payload defects.
 */
export function parseVersionedKafkaEvent(schema, rawPayload) {
  let payload = rawPayload;
  if (typeof rawPayload === 'string' || Buffer.isBuffer(rawPayload)) {
    const asText = Buffer.isBuffer(rawPayload) ? rawPayload.toString('utf8') : rawPayload;
    try {
      payload = JSON.parse(asText);
    } catch (err) {
      throw new KafkaEventValidationError('INVALID_JSON_PAYLOAD', `Malformed JSON event payload: ${err.message}`);
    }
  }

  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new KafkaEventValidationError('INVALID_EVENT_PAYLOAD', 'Kafka event payload must be a JSON object');
  }

  if (
    payload.eventVersion !== undefined &&
    payload.eventVersion !== SUPPORTED_KAFKA_EVENT_VERSION
  ) {
    throw new KafkaEventValidationError(
      'UNSUPPORTED_EVENT_VERSION',
      `Unsupported eventVersion=${String(payload.eventVersion)}; supported version is ${SUPPORTED_KAFKA_EVENT_VERSION}`,
      { eventVersion: payload.eventVersion }
    );
  }

  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    const fieldErrors = parsed.error.flatten().fieldErrors;
    throw new KafkaEventValidationError(
      'INVALID_EVENT_CONTRACT',
      `Kafka event validation failed: ${Object.keys(fieldErrors).join(', ') || 'schema mismatch'}`,
      { fieldErrors }
    );
  }

  return parsed.data;
}
