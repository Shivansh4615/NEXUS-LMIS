import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });
dotenv.config();

const LOCAL_DEV_MONGO_URI =
  'mongodb://localhost:27017/nexus_lmis?connectTimeoutMS=3000&serverSelectionTimeoutMS=3000';
const PLACEHOLDER_PATTERN = /change_me|replace_me|example_secret/i;

export class EnvValidationError extends Error {
  constructor(message, fieldErrors = {}) {
    super(message);
    this.name = 'EnvValidationError';
    this.code = 'ENV_VALIDATION_ERROR';
    this.fieldErrors = fieldErrors;
  }
}

const ingestionEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  STRICT_PRODUCTION_SECRETS: z
    .enum(['true', 'false'])
    .optional()
    .default('true')
    .transform((v) => v === 'true'),
  MONGODB_URI: z
    .string()
    .trim()
    .refine((v) => /^mongodb(\+srv)?:\/\//.test(v), {
      message: 'Must start with mongodb:// or mongodb+srv://'
    })
    .optional(),
  MONGO_DB_NAME: z.string().trim().min(1).default('nexus_lmis'),
  REDIS_URL: z
    .string()
    .trim()
    .refine((v) => /^rediss?:\/\//.test(v), {
      message: 'Must start with redis:// or rediss://'
    })
    .optional(),
  KAFKA_BROKERS: z.string().trim().min(1).default('localhost:9092'),
  KAFKA_CLIENT_ID: z.string().trim().min(1).default('nexus-ingestion-service'),
  KAFKA_CONSUMER_GROUP: z.string().trim().min(1).default('nexus-ingestion-workers'),
  KAFKA_TOPIC_PARTITIONS: z.coerce.number().int().min(1).max(64).default(3),
  KAFKA_TOPIC_REPLICATION_FACTOR: z.coerce.number().int().min(1).max(5).default(1),
  KAFKA_REQUEST_TIMEOUT_MS: z.coerce.number().int().min(500).max(60000).default(5000),
  KAFKA_MAX_RETRIES: z.coerce.number().int().min(0).max(10).default(3),
  KAFKA_RETRY_BASE_DELAY_MS: z.coerce.number().int().min(10).max(30000).default(250),
  KAFKA_RETRY_MAX_DELAY_MS: z.coerce.number().int().min(50).max(120000).default(5000),
  KAFKA_PROCESSING_LEASE_MS: z.coerce.number().int().min(5000).max(600000).default(120000),
  KAFKA_SSL: z
    .enum(['true', 'false'])
    .optional()
    .default('false')
    .transform((v) => v === 'true'),
  KAFKA_SASL_MECHANISM: z.enum(['plain', 'scram-sha-256', 'scram-sha-512']).optional(),
  KAFKA_SASL_USERNAME: z.string().trim().min(1).optional(),
  KAFKA_SASL_PASSWORD: z.string().trim().min(1).optional()
});

/**
 * Validates Ingestion Service environment settings cleanly without leaking secrets.
 */
export function parseEnv(rawEnv = process.env) {
  const sanitizedInput = Object.fromEntries(
    Object.entries(rawEnv).map(([k, v]) => [k, v === '' ? undefined : v])
  );

  const parsed = ingestionEnvSchema.safeParse(sanitizedInput);
  if (!parsed.success) {
    const fieldErrors = parsed.error.flatten().fieldErrors;
    throw new EnvValidationError(
      `Invalid ingestion-service environment configuration for keys: ${Object.keys(fieldErrors).join(', ')}`,
      fieldErrors
    );
  }

  const data = parsed.data;
  if (data.NODE_ENV === 'production' && !data.MONGODB_URI) {
    throw new EnvValidationError('Missing required production configuration: MONGODB_URI', {
      MONGODB_URI: ['MONGODB_URI is required when NODE_ENV=production']
    });
  }

  const mongodbUri = data.MONGODB_URI || LOCAL_DEV_MONGO_URI;
  if (data.NODE_ENV === 'production' && PLACEHOLDER_PATTERN.test(mongodbUri)) {
    throw new EnvValidationError(
      'Refusing insecure placeholder MongoDB credentials in production mode (MONGODB_URI)',
      {
        MONGODB_URI: ['Replace placeholder MongoDB credentials when NODE_ENV=production']
      }
    );
  }

  if (
    data.NODE_ENV === 'production' &&
    data.KAFKA_SASL_PASSWORD &&
    PLACEHOLDER_PATTERN.test(data.KAFKA_SASL_PASSWORD)
  ) {
    throw new EnvValidationError(
      'Refusing insecure placeholder Kafka SASL password in production mode (KAFKA_SASL_PASSWORD)',
      {
        KAFKA_SASL_PASSWORD: ['Replace placeholder Kafka credentials when NODE_ENV=production']
      }
    );
  }

  const kafkaBrokers = data.KAFKA_BROKERS.split(',')
    .map((b) => b.trim())
    .filter(Boolean);

  if (kafkaBrokers.length === 0) {
    throw new EnvValidationError('KAFKA_BROKERS must contain at least one host:port broker', {
      KAFKA_BROKERS: ['Provide at least one Kafka broker address']
    });
  }

  return {
    nodeEnv: data.NODE_ENV,
    mongodbUri,
    mongoDbName: data.MONGO_DB_NAME,
    redisUrl: data.REDIS_URL || null,
    logLevel: data.LOG_LEVEL,
    strictProductionSecrets: data.STRICT_PRODUCTION_SECRETS,
    kafka: {
      brokers: kafkaBrokers,
      clientId: data.KAFKA_CLIENT_ID,
      consumerGroup: data.KAFKA_CONSUMER_GROUP,
      topicPartitions: data.KAFKA_TOPIC_PARTITIONS,
      replicationFactor: data.KAFKA_TOPIC_REPLICATION_FACTOR,
      requestTimeoutMs: data.KAFKA_REQUEST_TIMEOUT_MS,
      maxRetries: data.KAFKA_MAX_RETRIES,
      retryBaseDelayMs: data.KAFKA_RETRY_BASE_DELAY_MS,
      retryMaxDelayMs: data.KAFKA_RETRY_MAX_DELAY_MS,
      processingLeaseMs: data.KAFKA_PROCESSING_LEASE_MS,
      ssl: data.KAFKA_SSL,
      saslMechanism: data.KAFKA_SASL_MECHANISM || null,
      saslUsername: data.KAFKA_SASL_USERNAME || null,
      saslPassword: data.KAFKA_SASL_PASSWORD || null
    }
  };
}

let env;
try {
  env = parseEnv(process.env);
} catch (error) {
  console.error(
    'Invalid ingestion-service environment configuration:',
    error.fieldErrors || error.message
  );
  process.exit(1);
}

export { env };
