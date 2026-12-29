import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env.js';
import { errorHandler } from './middleware/errorHandler.js';
import { notFoundHandler } from './middleware/notFoundHandler.js';
import { requestLogger } from './middleware/requestLogger.js';
import { gatewayMetrics } from './observability/metrics.js';
import { createApiRouter } from './routes/index.js';

export function createApp(options = {}) {
  const app = express();
  const metrics = options.metrics || gatewayMetrics;

  app.set('trust proxy', env.trustProxy);
  app.use(helmet());
  app.use(
    cors({
      origin: env.corsOrigin.split(',').map((item) => item.trim()),
      credentials: true
    })
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(metrics.middleware);
  app.use(requestLogger);

  // Internal scrape endpoint (never proxied publicly by Nginx)
  app.get('/metrics', metrics.handler);

  app.use('/api', createApiRouter(options.auth));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
