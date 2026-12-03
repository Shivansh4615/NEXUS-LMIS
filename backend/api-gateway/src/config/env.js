import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load root .env if present; ignore cleanly when injected by Docker/CI
dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });
dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_GATEWAY_PORT: z.coerce.number().int().positive().default(5000),
  API_GATEWAY_CORS_ORIGIN: z.string().default('http://localhost:3000'),
  INTELLIGENCE_SERVICE_URL: z.string().url().default('http://localhost:8081'),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(900000),
  RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().positive().default(100)
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid API Gateway environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = {
  nodeEnv: parsed.data.NODE_ENV,
  port: parsed.data.API_GATEWAY_PORT,
  corsOrigin: parsed.data.API_GATEWAY_CORS_ORIGIN,
  intelligenceServiceUrl: parsed.data.INTELLIGENCE_SERVICE_URL,
  logLevel: parsed.data.LOG_LEVEL,
  rateLimit: {
    windowMs: parsed.data.RATE_LIMIT_WINDOW_MS,
    maxRequests: parsed.data.RATE_LIMIT_MAX_REQUESTS
  }
};
