import { KafkaEventValidationError } from '../../../../data/schemas/index.js';
import { DatabaseOperationError } from '../repositories/ingestionRepository.js';
import { UnsafeFileReferenceError } from './fileReferenceResolver.js';

export class PermanentIngestionError extends Error {
  constructor(code, message, cause) {
    super(message);
    this.name = 'PermanentIngestionError';
    this.code = code;
    this.retryable = false;
    if (cause) this.cause = cause;
  }
}

export class TransientIngestionError extends Error {
  constructor(code, message, cause) {
    super(message);
    this.name = 'TransientIngestionError';
    this.code = code;
    this.retryable = true;
    if (cause) this.cause = cause;
  }
}

const PERMANENT_CODES = new Set([
  'INVALID_JSON_PAYLOAD',
  'INVALID_EVENT_PAYLOAD',
  'UNSUPPORTED_EVENT_VERSION',
  'INVALID_EVENT_CONTRACT',
  'UNSAFE_FILE_REFERENCE',
  'UNAPPROVED_FILE_REFERENCE',
  'DATASET_FILE_NOT_FOUND',
  'UNSUPPORTED_DATASET_TYPE',
  'CSV_HEADER_ERROR'
]);

const TRANSIENT_NETWORK_CODES = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'ETIMEDOUT',
  'ENOTFOUND',
  'EAI_AGAIN',
  'EPIPE',
  'DATABASE_OPERATION_ERROR',
  'MONGO_CONNECTION_ERROR',
  'KAFKA_INFRASTRUCTURE_ERROR',
  'EVENT_IN_PROGRESS'
]);

export function classifyProcessingError(error) {
  if (!error) {
    return { retryable: false, code: 'UNKNOWN_ERROR', message: 'Unknown ingestion error' };
  }

  if (
    error instanceof PermanentIngestionError ||
    error instanceof KafkaEventValidationError ||
    error instanceof UnsafeFileReferenceError ||
    PERMANENT_CODES.has(error.code)
  ) {
    return {
      retryable: false,
      code: error.code || 'PERMANENT_INGESTION_ERROR',
      message: String(error.message || 'Permanent ingestion failure').slice(0, 480)
    };
  }

  if (
    error instanceof TransientIngestionError ||
    error instanceof DatabaseOperationError ||
    TRANSIENT_NETWORK_CODES.has(error.code) ||
    error?.retriable === true ||
    /timeout|timed out|ECONNREFUSED|ECONNRESET|topology was destroyed/i.test(error.message || '')
  ) {
    return {
      retryable: true,
      code: error.code || 'TRANSIENT_INGESTION_ERROR',
      message: String(error.message || 'Transient ingestion failure').slice(0, 480)
    };
  }

  return {
    retryable: false,
    code: error.code || 'PERMANENT_INGESTION_ERROR',
    message: String(error.message || 'Unrecoverable ingestion error').slice(0, 480)
  };
}

/**
 * Computes bounded exponential backoff with deterministic/random jitter.
 */
export function calculateBackoffDelayMs(
  attempt,
  { baseDelayMs = 250, maxDelayMs = 5000, jitterRatio = 0.25, randomFn = Math.random } = {}
) {
  const safeAttempt = Math.max(1, Number(attempt) || 1);
  const exponential = Math.min(maxDelayMs, baseDelayMs * 2 ** (safeAttempt - 1));
  const spread = exponential * Math.max(0, Math.min(0.5, jitterRatio));
  const jitterOffset = (randomFn() * 2 - 1) * spread;
  return Math.max(1, Math.min(maxDelayMs, Math.round(exponential + jitterOffset)));
}

/**
 * Executes an async operation with bounded exponential backoff + jitter on transient failures.
 * Never retries permanent validation/security errors.
 */
export async function executeWithRetry(
  operation,
  {
    maxRetries = 3,
    baseDelayMs = 250,
    maxDelayMs = 5000,
    sleepFn = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    randomFn = Math.random,
    onRetry
  } = {}
) {
  let attempt = 0;

  while (true) {
    attempt += 1;
    try {
      const value = await operation(attempt);
      return { value, attemptCount: attempt };
    } catch (error) {
      const classified = classifyProcessingError(error);
      const retriesRemaining = attempt <= maxRetries;

      if (!classified.retryable || !retriesRemaining) {
        error.classification = classified;
        error.attemptCount = attempt;
        throw error;
      }

      const delayMs = calculateBackoffDelayMs(attempt, {
        baseDelayMs,
        maxDelayMs,
        randomFn
      });

      if (typeof onRetry === 'function') {
        await onRetry({ attempt, delayMs, classified, error });
      }

      await sleepFn(delayMs);
    }
  }
}
