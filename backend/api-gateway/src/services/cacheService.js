import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { connectRedis } from '../config/redis.js';

export const CACHE_KEY_PREFIX = 'nexus:v1';
export const VERSION_KEY_PREFIX = 'nexus:ver';
export const GENERATION_KEY_PREFIX = 'nexus:gen';
const GEN_VER_PATTERN = /^[a-f0-9]{8,32}-\d+$/;

/**
 * Atomically reads or initializes a cache namespace's (generation, version) pair in Redis.
 * Prevents concurrent readers from ever pairing an old generation ID with a reset version counter.
 * Compatible with existing ingestion-service INCR calls against nexus:ver:<scope>.
 */
export const GET_OR_INIT_NAMESPACE_LUA = `
local verKey = KEYS[1]
local genKey = KEYS[2]
local freshGen = ARGV[1]

local ver = redis.call('GET', verKey)
if not ver then
  redis.call('SET', genKey, freshGen)
  redis.call('SET', verKey, '1')
  return { freshGen, '1' }
end

local gen = redis.call('GET', genKey)
if not gen then
  redis.call('SET', genKey, freshGen)
  gen = freshGen
end

return { gen, ver }
`;

export const CACHE_SCOPES = Object.freeze({
  OVERVIEW: 'overview',
  GEOGRAPHY: 'geography',
  DISTRICT: 'district',
  SECTOR: 'sector',
  TRADE: 'trade',
  TAXONOMY: 'taxonomy',
  DATA_SOURCES: 'data_sources',
  FORECAST: 'forecast',
  GAPS: 'gaps',
  ALERTS: 'alerts',
  RECOMMENDATIONS: 'recommendations'
});

export const DEFAULT_CACHE_TTLS = Object.freeze({
  [CACHE_SCOPES.OVERVIEW]: 300,
  [CACHE_SCOPES.GEOGRAPHY]: 300,
  [CACHE_SCOPES.DISTRICT]: 300,
  [CACHE_SCOPES.SECTOR]: 600,
  [CACHE_SCOPES.TRADE]: 600,
  [CACHE_SCOPES.TAXONOMY]: 3600,
  [CACHE_SCOPES.DATA_SOURCES]: 300,
  [CACHE_SCOPES.FORECAST]: 900,
  [CACHE_SCOPES.GAPS]: 300,
  [CACHE_SCOPES.ALERTS]: 300,
  [CACHE_SCOPES.RECOMMENDATIONS]: 300
});

export const DATASET_INVALIDATION_SCOPES = Object.freeze({
  job_demand: [
    CACHE_SCOPES.OVERVIEW,
    CACHE_SCOPES.GEOGRAPHY,
    CACHE_SCOPES.DISTRICT,
    CACHE_SCOPES.SECTOR,
    CACHE_SCOPES.TRADE,
    CACHE_SCOPES.DATA_SOURCES,
    CACHE_SCOPES.FORECAST,
    CACHE_SCOPES.GAPS,
    CACHE_SCOPES.ALERTS,
    CACHE_SCOPES.RECOMMENDATIONS
  ],
  training_capacity: [
    CACHE_SCOPES.OVERVIEW,
    CACHE_SCOPES.GEOGRAPHY,
    CACHE_SCOPES.DISTRICT,
    CACHE_SCOPES.SECTOR,
    CACHE_SCOPES.TRADE,
    CACHE_SCOPES.DATA_SOURCES,
    CACHE_SCOPES.FORECAST,
    CACHE_SCOPES.GAPS,
    CACHE_SCOPES.ALERTS,
    CACHE_SCOPES.RECOMMENDATIONS
  ],
  candidate_supply: [
    CACHE_SCOPES.OVERVIEW,
    CACHE_SCOPES.GEOGRAPHY,
    CACHE_SCOPES.DISTRICT,
    CACHE_SCOPES.SECTOR,
    CACHE_SCOPES.TRADE,
    CACHE_SCOPES.DATA_SOURCES,
    CACHE_SCOPES.FORECAST,
    CACHE_SCOPES.GAPS,
    CACHE_SCOPES.ALERTS,
    CACHE_SCOPES.RECOMMENDATIONS
  ],
  historical_demand: [
    CACHE_SCOPES.OVERVIEW,
    CACHE_SCOPES.GEOGRAPHY,
    CACHE_SCOPES.DISTRICT,
    CACHE_SCOPES.SECTOR,
    CACHE_SCOPES.TRADE,
    CACHE_SCOPES.DATA_SOURCES,
    CACHE_SCOPES.FORECAST,
    CACHE_SCOPES.GAPS,
    CACHE_SCOPES.ALERTS,
    CACHE_SCOPES.RECOMMENDATIONS
  ],
  districts: [
    CACHE_SCOPES.TAXONOMY,
    CACHE_SCOPES.DATA_SOURCES,
    CACHE_SCOPES.GEOGRAPHY,
    CACHE_SCOPES.DISTRICT,
    CACHE_SCOPES.OVERVIEW,
    CACHE_SCOPES.GAPS,
    CACHE_SCOPES.ALERTS,
    CACHE_SCOPES.RECOMMENDATIONS
  ],
  sectors: [
    CACHE_SCOPES.TAXONOMY,
    CACHE_SCOPES.DATA_SOURCES,
    CACHE_SCOPES.SECTOR,
    CACHE_SCOPES.OVERVIEW,
    CACHE_SCOPES.GAPS,
    CACHE_SCOPES.ALERTS,
    CACHE_SCOPES.RECOMMENDATIONS
  ],
  trades: [
    CACHE_SCOPES.TAXONOMY,
    CACHE_SCOPES.DATA_SOURCES,
    CACHE_SCOPES.TRADE,
    CACHE_SCOPES.OVERVIEW,
    CACHE_SCOPES.GAPS,
    CACHE_SCOPES.ALERTS,
    CACHE_SCOPES.RECOMMENDATIONS
  ]
});

/**
 * Normalizes query filters deterministically before hashing so parameter ordering never causes misses.
 */
export function normalizeFilters(filters = {}) {
  if (!filters || typeof filters !== 'object') {
    return {};
  }
  const normalized = {};
  for (const key of Object.keys(filters).sort()) {
    const val = filters[key];
    if (val === undefined || val === null || val === '') continue;
    normalized[key] = typeof val === 'string' ? val.trim() : val;
  }
  return normalized;
}

export function hashFilters(filters = {}) {
  const canonical = JSON.stringify(normalizeFilters(filters));
  return crypto.createHash('sha256').update(canonical).digest('hex').slice(0, 16);
}

export function buildVersionKey(scope) {
  return `${VERSION_KEY_PREFIX}:${scope}`;
}

export function buildGenerationKey(scope) {
  return `${GENERATION_KEY_PREFIX}:${scope}`;
}

export function buildCacheKey({ scope, version = 0, identifier = null, filters = {} }) {
  const safeScope = String(scope).toLowerCase();
  const safeVersion =
    Number.isInteger(version) && version >= 0
      ? String(version)
      : typeof version === 'string' && GEN_VER_PATTERN.test(version)
      ? version
      : '0';
  const filterHash = hashFilters(filters);

  if (identifier) {
    const safeId = String(identifier).trim().replace(/[^A-Za-z0-9_:-]/g, '_');
    return `${CACHE_KEY_PREFIX}:${safeScope}:v${safeVersion}:${safeId}:${filterHash}`;
  }
  return `${CACHE_KEY_PREFIX}:${safeScope}:v${safeVersion}:${filterHash}`;
}

/**
 * Reusable Redis cache service supporting versioned namespaces (zero KEYS * scans),
 * JSON envelope validation, TTL inspection, single-flight stampede protection, and diagnostics.
 */
export class RedisCacheService {
  constructor({
    clientProvider = connectRedis,
    enabled = env.cache.enabled,
    ttls = env.cache.ttls,
    log = logger
  } = {}) {
    this.clientProvider = clientProvider;
    this.enabled = enabled;
    this.ttls = { ...DEFAULT_CACHE_TTLS, ...ttls };
    this.log = log;
    this.inFlight = new Map();
    this.metrics = {
      hits: 0,
      misses: 0,
      bypasses: 0,
      invalidations: 0,
      errors: 0
    };
  }

  getMetrics() {
    const totalLookups = this.metrics.hits + this.metrics.misses;
    return {
      ...this.metrics,
      hitRatio: totalLookups > 0 ? Number((this.metrics.hits / totalLookups).toFixed(4)) : 0
    };
  }

  getTtlForScope(scope) {
    return this.ttls[scope] || DEFAULT_CACHE_TTLS[CACHE_SCOPES.OVERVIEW];
  }

  async _getClient() {
    if (!this.enabled) return null;
    try {
      return await this.clientProvider();
    } catch (error) {
      this.metrics.errors += 1;
      this.log.warn('Redis cache client unavailable', {
        event: 'CACHE_ERROR',
        reason: error?.message || 'connection_failed'
      });
      return null;
    }
  }

  async getNamespaceVersion(scope) {
    const client = await this._getClient();
    if (!client) return null;
    const verKey = buildVersionKey(scope);
    const genKey = buildGenerationKey(scope);
    try {
      const freshGen = crypto.randomBytes(8).toString('hex');
      if (typeof client.eval === 'function') {
        const result = await client.eval(GET_OR_INIT_NAMESPACE_LUA, {
          keys: [verKey, genKey],
          arguments: [freshGen]
        });
        if (Array.isArray(result) && result.length >= 2) {
          const settledGen = String(result[0] || '');
          const parsedVer = Number.parseInt(String(result[1]), 10);
          const safeVer = Number.isInteger(parsedVer) && parsedVer >= 0 ? parsedVer : 1;
          return /^[a-f0-9]{8,32}$/.test(settledGen) ? `${settledGen}-${safeVer}` : safeVer;
        }
      }

      // Fallback only for clients without EVAL support (e.g., minimal mocks)
      const rawVer = await client.get(verKey);
      if (rawVer === null || rawVer === undefined) {
        if (typeof client.set === 'function') {
          const verWon = await client.set(verKey, '1', { NX: true });
          if (verWon) {
            await client.set(genKey, freshGen);
          } else {
            await client.set(genKey, freshGen, { NX: true });
          }
          const settledGen = (await client.get(genKey)) || freshGen;
          const settledVer = (await client.get(verKey)) || '1';
          const parsedVer = Number.parseInt(settledVer, 10);
          return `${settledGen}-${Number.isInteger(parsedVer) && parsedVer >= 0 ? parsedVer : 1}`;
        }
        return 0;
      }

      const parsedVer = Number.parseInt(rawVer, 10);
      const safeVer = Number.isInteger(parsedVer) && parsedVer >= 0 ? parsedVer : 0;

      let rawGen = await client.get(genKey);
      if (!rawGen && typeof client.set === 'function') {
        await client.set(genKey, freshGen, { NX: true });
        rawGen = (await client.get(genKey)) || freshGen;
      }

      return rawGen && /^[a-f0-9]{8,32}$/.test(rawGen) ? `${rawGen}-${safeVer}` : safeVer;
    } catch (error) {
      this.metrics.errors += 1;
      this.log.warn('Failed reading Redis cache namespace version', {
        event: 'CACHE_ERROR',
        scope,
        reason: error?.message || 'get_failed'
      });
      return null;
    }
  }

  async get(key, { scope = 'unknown' } = {}) {
    const client = await this._getClient();
    if (!client) {
      this.metrics.bypasses += 1;
      return { hit: false, bypass: true, value: null };
    }

    const start = performance.now();
    try {
      const raw = await client.get(key);
      const redisMs = Number((performance.now() - start).toFixed(2));
      if (raw === null || raw === undefined) {
        this.metrics.misses += 1;
        this.log.debug('Cache lookup MISS', { event: 'CACHE_MISS', scope, redisMs });
        return { hit: false, bypass: false, value: null, redisMs };
      }

      let parsed;
      try {
        parsed = JSON.parse(raw);
      } catch {
        await client.del(key).catch(() => {});
        this.metrics.misses += 1;
        this.log.warn('Evicted unparseable JSON cache entry', {
          event: 'CACHE_ERROR',
          scope
        });
        return { hit: false, bypass: false, value: null, redisMs };
      }

      if (
        !parsed ||
        typeof parsed !== 'object' ||
        parsed.schemaVersion !== 1 ||
        !Object.prototype.hasOwnProperty.call(parsed, 'data')
      ) {
        await client.del(key).catch(() => {});
        this.metrics.misses += 1;
        this.log.warn('Invalidated malformed cache envelope', {
          event: 'CACHE_ERROR',
          scope
        });
        return { hit: false, bypass: false, value: null, redisMs };
      }

      this.metrics.hits += 1;
      this.log.debug('Cache lookup HIT', { event: 'CACHE_HIT', scope, redisMs });
      return { hit: true, bypass: false, value: parsed.data, cachedAt: parsed.cachedAt, redisMs };
    } catch (error) {
      this.metrics.errors += 1;
      this.log.warn('Redis cache GET error; bypassing cache', {
        event: 'CACHE_ERROR',
        scope,
        reason: error?.message || 'get_failed'
      });
      return { hit: false, bypass: true, value: null };
    }
  }

  async set(key, data, { scope = CACHE_SCOPES.OVERVIEW, ttlSeconds } = {}) {
    const client = await this._getClient();
    if (!client) return false;
    const ttl = ttlSeconds ?? this.getTtlForScope(scope);
    if (!Number.isInteger(ttl) || ttl <= 0) return false;

    const envelope = JSON.stringify({
      schemaVersion: 1,
      scope,
      cachedAt: new Date().toISOString(),
      data
    });

    try {
      await client.set(key, envelope, { EX: ttl });
      return true;
    } catch (error) {
      this.metrics.errors += 1;
      this.log.warn('Redis cache SET error', {
        event: 'CACHE_ERROR',
        scope,
        reason: error?.message || 'set_failed'
      });
      return false;
    }
  }

  async del(key) {
    const client = await this._getClient();
    if (!client) return 0;
    try {
      return await client.del(key);
    } catch (error) {
      this.metrics.errors += 1;
      this.log.warn('Redis cache DEL error', {
        event: 'CACHE_ERROR',
        reason: error?.message || 'del_failed'
      });
      return 0;
    }
  }

  async ttl(key) {
    const client = await this._getClient();
    if (!client) return -2;
    try {
      return await client.ttl(key);
    } catch (error) {
      this.metrics.errors += 1;
      return -2;
    }
  }

  /**
   * Atomically bumps namespace version counters via INCR (never uses KEYS * scans).
   * Safe under concurrent readers: in-flight reads populate the superseded version key.
   */
  async invalidateScopes(scopes = []) {
    const uniqueScopes = [...new Set(scopes.filter(Boolean))];
    if (uniqueScopes.length === 0) return { invalidated: false, versions: {} };

    const client = await this._getClient();
    if (!client) {
      return { invalidated: false, reason: 'redis_unavailable', versions: {} };
    }

    try {
      const versions = {};
      for (const scope of uniqueScopes) {
        const key = buildVersionKey(scope);
        const nextVersion = await client.incr(key);
        versions[scope] = nextVersion;
      }
      this.metrics.invalidations += 1;
      this.log.info('Invalidated Redis cache namespaces via version bump', {
        event: 'CACHE_INVALIDATION',
        scopes: uniqueScopes,
        versions
      });
      return { invalidated: true, versions };
    } catch (error) {
      this.metrics.errors += 1;
      this.log.warn('Redis namespace invalidation failed', {
        event: 'CACHE_ERROR',
        scopes: uniqueScopes,
        reason: error?.message || 'incr_failed'
      });
      return { invalidated: false, reason: error?.message || 'incr_failed', versions: {} };
    }
  }

  async invalidateByDataset(datasetType) {
    const scopes = DATASET_INVALIDATION_SCOPES[datasetType] || Object.values(CACHE_SCOPES);
    return this.invalidateScopes(scopes);
  }

  /**
   * Single-flight wrapper preventing cache stampedes when concurrent requests miss the same key.
   */
  async getOrCompute({ scope, identifier = null, filters = {}, ttlSeconds, compute }) {
    const version = await this.getNamespaceVersion(scope);
    if (version === null) {
      this.metrics.bypasses += 1;
      const data = await compute();
      return { data, cacheStatus: 'BYPASS', redisMs: null };
    }

    const key = buildCacheKey({ scope, version, identifier, filters });
    const cached = await this.get(key, { scope });
    if (cached.hit) {
      return { data: cached.value, cacheStatus: 'HIT', redisMs: cached.redisMs };
    }
    if (cached.bypass) {
      const data = await compute();
      return { data, cacheStatus: 'BYPASS', redisMs: null };
    }

    if (this.inFlight.has(key)) {
      const data = await this.inFlight.get(key);
      return { data, cacheStatus: 'HIT', redisMs: cached.redisMs };
    }

    const promise = (async () => {
      const freshData = await compute();
      if (freshData !== undefined && freshData !== null) {
        await this.set(key, freshData, { scope, ttlSeconds });
      }
      return freshData;
    })().finally(() => {
      this.inFlight.delete(key);
    });

    this.inFlight.set(key, promise);
    const data = await promise;
    return { data, cacheStatus: 'MISS', redisMs: cached.redisMs };
  }
}
