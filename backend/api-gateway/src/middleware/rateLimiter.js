import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { connectRedis } from '../config/redis.js';
import { gatewayMetrics } from '../observability/metrics.js';

/**
 * Atomic Redis Lua fixed-window counter:
 * increments key, sets TTL only when newly created, and returns { count, pttlMs }.
 */
const ATOMIC_RATE_LIMIT_LUA = `
local current = redis.call('INCR', KEYS[1])
if current == 1 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
end
local pttl = redis.call('PTTL', KEYS[1])
if pttl < 0 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
  pttl = tonumber(ARGV[1])
end
return { current, pttl }
`;

const MAX_FALLBACK_KEYS = 10000;

/**
 * Bounded in-memory fallback store used ONLY if Redis becomes unavailable.
 * Guarantees rate limiting never silently disables or allows unlimited traffic.
 */
export class BoundedMemoryRateStore {
  constructor(maxKeys = MAX_FALLBACK_KEYS) {
    this.maxKeys = maxKeys;
    this.hits = new Map();
  }

  increment(key, windowMs, now = Date.now()) {
    const existing = this.hits.get(key);
    if (!existing || existing.resetAt <= now) {
      if (this.hits.size >= this.maxKeys) {
        // Only prune expired entries; NEVER evict active unexpired entries (prevents ban-eviction bypass)
        for (const [k, v] of this.hits.entries()) {
          if (v.resetAt <= now) this.hits.delete(k);
        }
        if (this.hits.size >= this.maxKeys) {
          return { count: Number.MAX_SAFE_INTEGER, pttl: windowMs, saturated: true };
        }
      }
      const entry = { count: 1, resetAt: now + windowMs };
      this.hits.set(key, entry);
      return { count: 1, pttl: windowMs };
    }

    existing.count += 1;
    return { count: existing.count, pttl: Math.max(0, existing.resetAt - now) };
  }
}

export function buildRateLimitKey(req, policyName) {
  const clientIp = req.ip || req.socket?.remoteAddress || 'unknown';
  const userScope = req.user?.userId ? `u:${req.user.userId}` : 'anon';
  return `nexus:rl:${policyName}:${userScope}:${clientIp}`;
}

export function createDistributedRateLimiter({
  policyName = 'api',
  windowMs = env.rateLimit.windowMs,
  max = env.rateLimit.maxRequests,
  message = 'Too many requests, please try again later',
  redisClientProvider = connectRedis,
  fallbackStore = new BoundedMemoryRateStore(),
  keyGenerator = (req) => buildRateLimitKey(req, policyName),
  log = logger
} = {}) {
  return async (req, res, next) => {
    const key = keyGenerator(req);
    let count;
    let pttl;
    let backend = 'redis';

    try {
      const client = await redisClientProvider();
      if (!client) {
        throw new Error('Redis client unconfigured');
      }
      const result = await client.eval(ATOMIC_RATE_LIMIT_LUA, {
        keys: [key],
        arguments: [String(windowMs)]
      });
      count = Number(result?.[0] ?? 1);
      pttl = Number(result?.[1] ?? windowMs);
    } catch (error) {
      backend = 'memory_fallback';
      const fallbackResult = fallbackStore.increment(key, windowMs);
      count = fallbackResult.count;
      pttl = fallbackResult.pttl;
      log.warn('Distributed rate limiter using bounded in-memory fallback', {
        event: 'RATE_LIMIT_REDIS_FALLBACK',
        policy: policyName,
        reason: error?.message || 'redis_unavailable'
      });
    }

    const resetSeconds = Math.max(1, Math.ceil(pttl / 1000));
    const remaining = Math.max(0, max - count);

    res.set('RateLimit-Limit', String(max));
    res.set('RateLimit-Remaining', String(remaining));
    res.set('RateLimit-Reset', String(resetSeconds));
    res.set('X-RateLimit-Policy', policyName);
    res.set('X-RateLimit-Store', backend);

    if (count > max) {
      gatewayMetrics.recordRateLimitRejection({ policy: policyName, store: backend });
      res.set('Retry-After', String(resetSeconds));
      return res.status(429).json({
        status: 'error',
        error: {
          code: 'RATE_LIMIT_EXCEEDED',
          message
        },
        timestamp: new Date().toISOString()
      });
    }

    return next();
  };
}

/**
 * Auth rate limiter preserving strict Day 6 behavior; uses distributed Redis Lua store
 * when REDIS_URL is configured and falls back cleanly to express-rate-limit memory store otherwise.
 */
export function createAuthRateLimiter({
  windowMs = env.authRateLimit.windowMs,
  max = env.authRateLimit.maxRequests,
  redisClientProvider
} = {}) {
  if (redisClientProvider || env.redis.url) {
    return createDistributedRateLimiter({
      policyName: 'auth',
      windowMs,
      max,
      message: 'Too many authentication attempts, please try again later',
      redisClientProvider: redisClientProvider || connectRedis
    });
  }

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

export function createIngestionRateLimiter(options = {}) {
  return createDistributedRateLimiter({
    policyName: 'ingestion',
    windowMs: options.windowMs ?? env.ingestionRateLimit.windowMs,
    max: options.max ?? env.ingestionRateLimit.maxRequests,
    message: 'Too many ingestion requests, please try again later',
    redisClientProvider: options.redisClientProvider
  });
}

export function createAnalyticsRateLimiter(options = {}) {
  return createDistributedRateLimiter({
    policyName: 'analytics_read',
    windowMs: options.windowMs ?? env.analyticsRateLimit.windowMs,
    max: options.max ?? env.analyticsRateLimit.maxRequests,
    message: 'Too many analytics requests, please try again later',
    redisClientProvider: options.redisClientProvider
  });
}
