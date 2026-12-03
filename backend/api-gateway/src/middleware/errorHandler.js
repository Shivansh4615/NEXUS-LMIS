import { env } from '../config/env.js';
import { logger } from '../config/logger.js';

export function errorHandler(err, req, res, _next) {
  const statusCode = err.statusCode || 500;
  const code = err.code || 'INTERNAL_SERVER_ERROR';
  const isOperational = Boolean(err.isOperational);

  logger.error('Request failed', {
    method: req.method,
    path: req.originalUrl,
    statusCode,
    code,
    message: err.message
  });

  const payload = {
    status: 'error',
    error: {
      code,
      message: isOperational || env.nodeEnv !== 'production' ? err.message : 'Internal server error'
    },
    timestamp: new Date().toISOString()
  };

  if (err.details) {
    payload.error.details = err.details;
  }

  res.status(statusCode).json(payload);
}
