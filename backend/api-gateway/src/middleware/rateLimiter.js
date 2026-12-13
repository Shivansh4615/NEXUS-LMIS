import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';

/**
 * Configures brute-force protection for sensitive authentication endpoints.
 */
export function createAuthRateLimiter({
  windowMs = env.authRateLimit.windowMs,
  max = env.authRateLimit.maxRequests
} = {}) {
  return rateLimit({
    windowMs,
    max,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({
        status: 'error',
        error: {
          code: 'RATE_LIMIT_EXCEEDED',
          message: 'Too many authentication attempts, please try again later'
        },
        timestamp: new Date().toISOString()
      });
    }
  });
}
