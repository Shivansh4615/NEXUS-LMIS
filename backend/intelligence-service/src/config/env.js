import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });
dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  INTELLIGENCE_SERVICE_PORT: z.coerce.number().int().positive().default(8081),
  MONGODB_URI: z
    .string()
    .min(1)
    .default('mongodb://localhost:27017/nexus_lmis?connectTimeoutMS=2000&serverSelectionTimeoutMS=2000'),
  MONGO_DB_NAME: z.string().min(1).default('nexus_lmis'),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info')
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid Intelligence Service environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = {
  nodeEnv: parsed.data.NODE_ENV,
  port: parsed.data.INTELLIGENCE_SERVICE_PORT,
  mongodbUri: parsed.data.MONGODB_URI,
  mongoDbName: parsed.data.MONGO_DB_NAME,
  logLevel: parsed.data.LOG_LEVEL
};
