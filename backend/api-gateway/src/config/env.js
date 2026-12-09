import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load root .env if present; ignore cleanly when injected by Docker/CI
dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });
dotenv.config();

const PLACEHOLDER_PATTERN = /change_me|replace_me|example_secret/i;

export class EnvValidationError extends Error {
  constructor(message, fieldErrors = {}) {
    super(message);
    this.name = 'EnvValidationError';
    this.code = 'ENV_VALIDATION_ERROR';
    this.fieldErrors = fieldErrors;
  }
}

export function isPlaceholderSecret(value) {
  return typeof value === 'string' && PLACEHOLDER_PATTERN.test(value);
}

const gatewayEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  STRICT_PRODUCTION_SECRETS: z
    .enum(['true', 'false'])
    .optional()
    .default('false')
    .transform((v) => v === 'true'),
  API_GATEWAY_PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  API_GATEWAY_CORS_ORIGIN: z.string().trim().min(1).default('http://localhost:3000'),
  INTELLIGENCE_SERVICE_URL: z.string().trim().url().default('http://localhost:8081'),
  INTELLIGENCE_REQUEST_TIMEOUT_MS: z.coerce.number().int().min(250).max(30000).default(2000),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(900000),
  RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().positive().default(100),
  JWT_SECRET: z.string().trim().min(16).optional(),
  JWT_EXPIRES_IN: z.string().trim().min(1).default('1d'),
  MONGODB_URI: z
    .string()
    .trim()
    .refine((v) => /^mongodb(\+srv)?:\/\//.test(v), {
      message: 'Must start with mongodb:// or mongodb+srv://'
    })
    .optional(),
  REDIS_URL: z
    .string()
    .trim()
    .refine((v) => /^rediss?:\/\//.test(v), {
      message: 'Must start with redis:// or rediss://'
    })
    .optional(),
  KAFKA_BROKERS: z.string().trim().min(1).default('localhost:9092'),
  KAFKA_CLIENT_ID: z.string().trim().min(1).default('nexus-lmis')
});

/**
 * Validates and builds API Gateway configuration from environment variables
 * without hardcoding secrets or exposing credential values in error output.
 */
export function parseEnv(rawEnv = process.env) {
  const sanitizedInput = Object.fromEntries(
    Object.entries(rawEnv).map(([k, v]) => [k, v === '' ? undefined : v])
  );

  const parsed = gatewayEnvSchema.safeParse(sanitizedInput);
  if (!parsed.success) {
    const fieldErrors = parsed.error.flatten().fieldErrors;
    throw new EnvValidationError(
      `Invalid API Gateway environment configuration for keys: ${Object.keys(fieldErrors).join(', ')}`,
      fieldErrors
    );
  }

  const data = parsed.data;
  const missingProdKeys = {};

  if (data.NODE_ENV === 'production') {
    if (!data.JWT_SECRET) {
      missingProdKeys.JWT_SECRET = ['JWT_SECRET is required when NODE_ENV=production'];
    }
    if (!data.MONGODB_URI) {
      missingProdKeys.MONGODB_URI = ['MONGODB_URI is required when NODE_ENV=production'];
    }
    if (!data.REDIS_URL) {
      missingProdKeys.REDIS_URL = ['REDIS_URL is required when NODE_ENV=production'];
    }
  }

  if (Object.keys(missingProdKeys).length > 0) {
    throw new EnvValidationError(
      `Missing required production configuration: ${Object.keys(missingProdKeys).join(', ')}`,
      missingProdKeys
    );
  }

  const placeholderKeys = [];
  if (isPlaceholderSecret(data.JWT_SECRET)) placeholderKeys.push('JWT_SECRET');
  if (isPlaceholderSecret(data.MONGODB_URI)) placeholderKeys.push('MONGODB_URI');
  if (isPlaceholderSecret(data.REDIS_URL)) placeholderKeys.push('REDIS_URL');

  if (data.NODE_ENV === 'production' && placeholderKeys.length > 0) {
    const msg = `Placeholder credentials detected in production mode for: ${placeholderKeys.join(', ')}`;
    if (data.STRICT_PRODUCTION_SECRETS) {
      throw new EnvValidationError(msg, {
        STRICT_PRODUCTION_SECRETS: ['Replace placeholder credentials before production deployment']
      });
    }
    if (rawEnv === process.env) {
      console.warn(`[env-warning] ${msg}`);
    }
  }

  return {
    nodeEnv: data.NODE_ENV,
    port: data.API_GATEWAY_PORT,
    corsOrigin: data.API_GATEWAY_CORS_ORIGIN,
    intelligenceServiceUrl: data.INTELLIGENCE_SERVICE_URL,
    intelligenceRequestTimeoutMs: data.INTELLIGENCE_REQUEST_TIMEOUT_MS,
    logLevel: data.LOG_LEVEL,
    strictProductionSecrets: data.STRICT_PRODUCTION_SECRETS,
    jwt: {
      configured: Boolean(data.JWT_SECRET),
      secret: data.JWT_SECRET || null,
      expiresIn: data.JWT_EXPIRES_IN
    },
    mongodbUri: data.MONGODB_URI || null,
    redisUrl: data.REDIS_URL || null,
    kafka: {
      brokers: data.KAFKA_BROKERS.split(',').map((b) => b.trim()).filter(Boolean),
      clientId: data.KAFKA_CLIENT_ID
    },
    rateLimit: {
      windowMs: data.RATE_LIMIT_WINDOW_MS,
      maxRequests: data.RATE_LIMIT_MAX_REQUESTS
    }
  };
}

let env;
try {
  env = parseEnv(process.env);
} catch (error) {
  console.error('Invalid API Gateway environment configuration:', error.fieldErrors || error.message);
  process.exit(1);
}

export { env };
