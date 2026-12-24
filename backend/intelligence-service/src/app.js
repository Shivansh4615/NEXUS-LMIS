import express from 'express';
import helmet from 'helmet';
import { errorHandler } from './middleware/errorHandler.js';
import { notFoundHandler } from './middleware/notFoundHandler.js';
import { requestLogger } from './middleware/requestLogger.js';
import { createInternalRouter } from './routes/index.js';

export function createApp(options = {}) {
  const app = express();

  app.use(helmet());
  app.use(express.json({ limit: '1mb' }));
  app.use(requestLogger);

  app.use('/', createInternalRouter(options));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
