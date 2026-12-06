import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

const resolvedZod = require.resolve('zod', {
  paths: [
    __dirname,
    path.resolve(__dirname, '../../backend/ingestion-service'),
    path.resolve(__dirname, '../../backend/api-gateway'),
    path.resolve(__dirname, '../../backend/intelligence-service')
  ]
});

const zodModule = require(resolvedZod);
export const z = zodModule.z || zodModule;
