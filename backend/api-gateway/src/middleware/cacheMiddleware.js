import { logger } from '../config/logger.js';
import { gatewayMetrics } from '../observability/metrics.js';
import { buildCacheKey } from '../services/cacheService.js';

/**
 * Reusable Express caching middleware strictly for read-only GET endpoints.
 * - Emits safe `X-Cache` header (`HIT` | `MISS` | `BYPASS`) without exposing Redis keys.
 * - Never caches errors, responses setting cookies, or user-specific auth payloads.
 * - Coalesces concurrent identical misses via an in-flight promise map (stampede protection).
 */
export function createCacheMiddleware({
  cacheService,
  scope,
  ttlSeconds,
  identifierExtractor = () => null,
  filterExtractor = (req) => req.query
}) {
  const inFlightResponses = new Map();

  return async (req, res, next) => {
    if (req.method !== 'GET' || !cacheService) {
      res.set('X-Cache', 'BYPASS');
      return next();
    }

    const cacheBypassRequested = req.headers['cache-control']?.includes('no-cache');
    if (cacheBypassRequested) {
      res.set('X-Cache', 'BYPASS');
      gatewayMetrics.recordCacheOp({ scope, outcome: 'bypass' });
      logger.debug('Cache BYPASS due to client no-cache header', {
        event: 'CACHE_BYPASS',
        scope
      });
      return next();
    }

    const identifier = identifierExtractor(req);
    const filters = filterExtractor(req);
    const version = await cacheService.getNamespaceVersion(scope);

    if (version === null) {
      res.set('X-Cache', 'BYPASS');
      gatewayMetrics.recordCacheOp({ scope, outcome: 'bypass' });
      return next();
    }

    const cacheKey = buildCacheKey({ scope, version, identifier, filters });
    const cached = await cacheService.get(cacheKey, { scope });

    if (cached.hit) {
      res.set('X-Cache', 'HIT');
      gatewayMetrics.recordCacheOp({ scope, outcome: 'hit' });
      if (cached.redisMs !== null && cached.redisMs !== undefined) {
        res.set('X-Cache-Redis-Ms', String(cached.redisMs));
      }
      return res.status(200).json(cached.value);
    }

    // Stampede protection: concurrent identical MISS waits for leader request
    if (!cached.bypass && inFlightResponses.has(cacheKey)) {
      try {
        const leaderPayload = await inFlightResponses.get(cacheKey);
        if (leaderPayload && leaderPayload.statusCode >= 200 && leaderPayload.statusCode < 300) {
          res.set('X-Cache', 'HIT');
          return res.status(leaderPayload.statusCode).json(leaderPayload.body);
        }
      } catch {
        // Fall through and compute independently if leader errored
      }
    }

    res.set('X-Cache', cached.bypass ? 'BYPASS' : 'MISS');
    gatewayMetrics.recordCacheOp({ scope, outcome: cached.bypass ? 'bypass' : 'miss' });
    if (cached.redisMs !== null && cached.redisMs !== undefined) {
      res.set('X-Cache-Redis-Ms', String(cached.redisMs));
    }

    let resolveFlight = null;
    if (!cached.bypass) {
      const flightPromise = new Promise((resolve) => {
        resolveFlight = resolve;
      });
      inFlightResponses.set(cacheKey, flightPromise);
      const cleanup = () => {
        if (resolveFlight) {
          resolveFlight(null);
          resolveFlight = null;
        }
        inFlightResponses.delete(cacheKey);
      };
      res.once('close', cleanup);
    }

    const originalJson = res.json.bind(res);
    res.json = (body) => {
      const hasSetCookie = Boolean(res.getHeader('set-cookie'));
      const shouldCache =
        !cached.bypass &&
        res.statusCode >= 200 &&
        res.statusCode < 300 &&
        !hasSetCookie &&
        body &&
        typeof body === 'object' &&
        body.status !== 'error';

      if (resolveFlight) {
        const done = resolveFlight;
        resolveFlight = null;
        done(shouldCache ? { statusCode: res.statusCode, body } : null);
        inFlightResponses.delete(cacheKey);
      }

      if (shouldCache) {
        cacheService.set(cacheKey, body, { scope, ttlSeconds }).catch(() => {});
      }

      return originalJson(body);
    };

    return next();
  };
}
