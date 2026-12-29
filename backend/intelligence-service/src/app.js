import express from 'express';
import helmet from 'helmet';
import { errorHandler } from './middleware/errorHandler.js';
import { notFoundHandler } from './middleware/notFoundHandler.js';
import { requestLogger } from './middleware/requestLogger.js';
import { intelligenceMetrics } from './observability/metrics.js';
import { createInternalRouter } from './routes/index.js';

export function createApp(options = {}) {
  const app = express();
  const metrics = options.metrics || intelligenceMetrics;

  app.use(helmet());
  app.use(express.json({ limit: '1mb' }));
  app.use(metrics.middleware);
  app.use(requestLogger);

  // Internal scrape endpoint (not publicly proxied by Nginx)
  app.get('/metrics', metrics.handler);

  app.use('/', createInternalRouter(options));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
