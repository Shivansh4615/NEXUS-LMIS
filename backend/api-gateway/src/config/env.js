import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load root .env if present (skipped in NODE_ENV=test so local .env never alters unit tests)
if (process.env.NODE_ENV !== 'test') {
  dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });
  dotenv.config();
}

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
  TRUST_PROXY: z
    .string()
    .trim()
    .optional()
    .default('false')
    .transform((v) => {
      if (v === 'false' || v === '0') return false;
      if (/^\d+$/.test(v)) return Number(v);
      return v;
    }),
  STRICT_PRODUCTION_SECRETS: z
    .enum(['true', 'false'])
    .optional()
    .default('true')
    .transform((v) => v === 'true'),
  API_GATEWAY_PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  API_GATEWAY_CORS_ORIGIN: z.string().trim().min(1).default('http://localhost:3000'),
  INTELLIGENCE_SERVICE_URL: z.string().trim().url().default('http://localhost:8081'),
  INTELLIGENCE_REQUEST_TIMEOUT_MS: z.coerce.number().int().min(250).max(30000).default(2000),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(900000),
  RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().positive().default(100),
  AUTH_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(900000),
  AUTH_RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().positive().default(30),
  INGESTION_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(900000),
  INGESTION_RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().positive().default(20),
  ANALYTICS_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(900000),
  ANALYTICS_RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().positive().default(200),
  REDIS_CONNECT_TIMEOUT_MS: z.coerce.number().int().min(250).max(30000).default(2500),
  CACHE_ENABLED: z
    .enum(['true', 'false'])
    .optional()
    .default('true')
    .transform((v) => v === 'true'),
  CACHE_TTL_OVERVIEW_SECONDS: z.coerce.number().int().min(10).max(86400).default(300),
  CACHE_TTL_GEOGRAPHY_SECONDS: z.coerce.number().int().min(10).max(86400).default(300),
  CACHE_TTL_SECTOR_TRADE_SECONDS: z.coerce.number().int().min(10).max(86400).default(600),
  CACHE_TTL_TAXONOMY_SECONDS: z.coerce.number().int().min(10).max(86400).default(3600),
  CACHE_TTL_FORECAST_SECONDS: z.coerce.number().int().min(10).max(86400).default(900),
  JWT_SECRET: z.string().trim().min(16).optional(),
  JWT_EXPIRES_IN: z.string().trim().min(1).optional(),
  JWT_ACCESS_EXPIRES_IN: z.string().trim().min(1).optional(),
  JWT_REFRESH_EXPIRES_IN_DAYS: z.coerce.number().int().min(1).max(90).default(7),
  JWT_ISSUER: z.string().trim().min(1).default('nexus-lmis-api'),
  JWT_AUDIENCE: z.string().trim().min(1).default('nexus-lmis-clients'),
  AUTH_COOKIE_NAME: z.string().trim().min(1).default('nexus_refresh_token'),
  AUTH_COOKIE_SAME_SITE: z.enum(['strict', 'lax', 'none']).default('strict'),
  AUTH_COOKIE_SECURE: z.enum(['auto', 'true', 'false']).default('auto'),
  BCRYPT_SALT_ROUNDS: z.coerce.number().int().min(4).max(14).default(12),
  GOOGLE_CLIENT_ID: z.string().trim().min(1).optional(),
  GOOGLE_CLIENT_SECRET: z.string().trim().min(1).optional(),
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
  KAFKA_CLIENT_ID: z.string().trim().min(1).default('nexus-lmis'),
  KAFKA_REQUEST_TIMEOUT_MS: z.coerce.number().int().min(500).max(60000).default(5000),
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
  if (isPlaceholderSecret(data.GOOGLE_CLIENT_SECRET)) placeholderKeys.push('GOOGLE_CLIENT_SECRET');
  if (isPlaceholderSecret(data.KAFKA_SASL_PASSWORD)) placeholderKeys.push('KAFKA_SASL_PASSWORD');

  if (data.NODE_ENV === 'production' && placeholderKeys.length > 0) {
    throw new EnvValidationError(
      `Refusing insecure placeholder credentials in production mode for: ${placeholderKeys.join(', ')}`,
      Object.fromEntries(
        placeholderKeys.map((key) => [
          key,
          ['Placeholder or default credentials are forbidden when NODE_ENV=production']
        ])
      )
    );
  }

  if (
    data.NODE_ENV === 'production' &&
    data.JWT_SECRET &&
    data.JWT_SECRET.length < 32
  ) {
    throw new EnvValidationError(
      'Production JWT_SECRET must be at least 32 characters long',
      { JWT_SECRET: ['JWT_SECRET must be at least 32 characters when NODE_ENV=production'] }
    );
  }

  const accessExpiresIn = data.JWT_ACCESS_EXPIRES_IN || data.JWT_EXPIRES_IN || '15m';
  const cookieSecure =
    data.AUTH_COOKIE_SECURE === 'auto'
      ? data.NODE_ENV === 'production'
      : data.AUTH_COOKIE_SECURE === 'true';

  return {
    nodeEnv: data.NODE_ENV,
    port: data.API_GATEWAY_PORT,
    corsOrigin: data.API_GATEWAY_CORS_ORIGIN,
    intelligenceServiceUrl: data.INTELLIGENCE_SERVICE_URL,
    intelligenceRequestTimeoutMs: data.INTELLIGENCE_REQUEST_TIMEOUT_MS,
    logLevel: data.LOG_LEVEL,
    trustProxy: data.TRUST_PROXY,
    strictProductionSecrets: data.STRICT_PRODUCTION_SECRETS,
    jwt: {
      configured: Boolean(data.JWT_SECRET),
      secret: data.JWT_SECRET || null,
      expiresIn: accessExpiresIn,
      accessExpiresIn,
      refreshExpiresInDays: data.JWT_REFRESH_EXPIRES_IN_DAYS,
      issuer: data.JWT_ISSUER,
      audience: data.JWT_AUDIENCE
    },
    authCookie: {
      name: data.AUTH_COOKIE_NAME,
      sameSite: data.AUTH_COOKIE_SAME_SITE,
      secure: cookieSecure,
      httpOnly: true,
      path: '/api/auth'
    },
    bcryptSaltRounds: data.BCRYPT_SALT_ROUNDS,
    google: {
      configured: Boolean(data.GOOGLE_CLIENT_ID),
      clientId: data.GOOGLE_CLIENT_ID || null,
      clientSecret: data.GOOGLE_CLIENT_SECRET || null
    },
    mongodbUri: data.MONGODB_URI || null,
    mongoDbName: data.MONGO_DB_NAME,
    redisUrl: data.REDIS_URL || null,
    redis: {
      url: data.REDIS_URL || null,
      connectTimeoutMs: data.REDIS_CONNECT_TIMEOUT_MS
    },
    cache: {
      enabled: data.CACHE_ENABLED,
      ttls: {
        overview: data.CACHE_TTL_OVERVIEW_SECONDS,
        geography: data.CACHE_TTL_GEOGRAPHY_SECONDS,
        district: data.CACHE_TTL_GEOGRAPHY_SECONDS,
        sector: data.CACHE_TTL_SECTOR_TRADE_SECONDS,
        trade: data.CACHE_TTL_SECTOR_TRADE_SECONDS,
        taxonomy: data.CACHE_TTL_TAXONOMY_SECONDS,
        data_sources: data.CACHE_TTL_OVERVIEW_SECONDS,
        forecast: data.CACHE_TTL_FORECAST_SECONDS,
        gaps: data.CACHE_TTL_OVERVIEW_SECONDS,
        alerts: data.CACHE_TTL_OVERVIEW_SECONDS,
        recommendations: data.CACHE_TTL_OVERVIEW_SECONDS
      }
    },
    kafka: {
      brokers: data.KAFKA_BROKERS.split(',').map((b) => b.trim()).filter(Boolean),
      clientId: data.KAFKA_CLIENT_ID,
      requestTimeoutMs: data.KAFKA_REQUEST_TIMEOUT_MS,
      ssl: data.KAFKA_SSL,
      saslMechanism: data.KAFKA_SASL_MECHANISM || null,
      saslUsername: data.KAFKA_SASL_USERNAME || null,
      saslPassword: data.KAFKA_SASL_PASSWORD || null
    },
    rateLimit: {
      windowMs: data.RATE_LIMIT_WINDOW_MS,
      maxRequests: data.RATE_LIMIT_MAX_REQUESTS
    },
    authRateLimit: {
      windowMs: data.AUTH_RATE_LIMIT_WINDOW_MS,
      maxRequests: data.AUTH_RATE_LIMIT_MAX_REQUESTS
    },
    ingestionRateLimit: {
      windowMs: data.INGESTION_RATE_LIMIT_WINDOW_MS,
      maxRequests: data.INGESTION_RATE_LIMIT_MAX_REQUESTS
    },
    analyticsRateLimit: {
      windowMs: data.ANALYTICS_RATE_LIMIT_WINDOW_MS,
      maxRequests: data.ANALYTICS_RATE_LIMIT_MAX_REQUESTS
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
