import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });
dotenv.config();

const LOCAL_DEV_MONGO_URI =
  'mongodb://localhost:27017/nexus_lmis?connectTimeoutMS=2000&serverSelectionTimeoutMS=2000';
const PLACEHOLDER_PATTERN = /change_me|replace_me|example_secret/i;

export class EnvValidationError extends Error {
  constructor(message, fieldErrors = {}) {
    super(message);
    this.name = 'EnvValidationError';
    this.code = 'ENV_VALIDATION_ERROR';
    this.fieldErrors = fieldErrors;
  }
}

const intelligenceEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  STRICT_PRODUCTION_SECRETS: z
    .enum(['true', 'false'])
    .optional()
    .default('false')
    .transform((v) => v === 'true'),
  INTELLIGENCE_SERVICE_PORT: z.coerce.number().int().min(1).max(65535).default(8081),
  MONGODB_URI: z
    .string()
    .trim()
    .refine((v) => /^mongodb(\+srv)?:\/\//.test(v), {
      message: 'Must start with mongodb:// or mongodb+srv://'
    })
    .optional(),
  MONGO_DB_NAME: z.string().trim().min(1).default('nexus_lmis')
});

/**
 * Validates Intelligence Service environment settings cleanly without leaking secrets.
 */
export function parseEnv(rawEnv = process.env) {
  const sanitizedInput = Object.fromEntries(
    Object.entries(rawEnv).map(([k, v]) => [k, v === '' ? undefined : v])
  );

  const parsed = intelligenceEnvSchema.safeParse(sanitizedInput);
  if (!parsed.success) {
    const fieldErrors = parsed.error.flatten().fieldErrors;
    throw new EnvValidationError(
      `Invalid Intelligence Service environment configuration for keys: ${Object.keys(fieldErrors).join(', ')}`,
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
    const msg = 'Placeholder MongoDB credentials detected in production mode (MONGODB_URI)';
    if (data.STRICT_PRODUCTION_SECRETS) {
      throw new EnvValidationError(msg, {
        MONGODB_URI: ['Replace placeholder MongoDB credentials before production deployment']
      });
    }
    if (rawEnv === process.env) {
      console.warn(`[env-warning] ${msg}`);
    }
  }

  return {
    nodeEnv: data.NODE_ENV,
    port: data.INTELLIGENCE_SERVICE_PORT,
    mongodbUri,
    mongoDbName: data.MONGO_DB_NAME,
    logLevel: data.LOG_LEVEL,
    strictProductionSecrets: data.STRICT_PRODUCTION_SECRETS
  };
}

let env;
try {
  env = parseEnv(process.env);
} catch (error) {
  console.error(
    'Invalid Intelligence Service environment configuration:',
    error.fieldErrors || error.message
  );
  process.exit(1);
}

export { env };
