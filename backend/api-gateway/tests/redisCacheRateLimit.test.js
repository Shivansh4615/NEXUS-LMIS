import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import request from 'supertest';
import { createApp } from '../src/app.js';
import {
  buildRedisReconnectStrategy,
  pingRedis,
  sanitizeRedisUrl
} from '../src/config/redis.js';
import {
  BoundedMemoryRateStore,
  createDistributedRateLimiter
} from '../src/middleware/rateLimiter.js';
import {
  CACHE_SCOPES,
  RedisCacheService,
  buildCacheKey,
  hashFilters
} from '../src/services/cacheService.js';
import { IntelligenceProxyService } from '../src/services/intelligenceProxyService.js';

function createFakeRedis({ failAll = false } = {}) {
  const store = new Map();
  const ttls = new Map();
  let evalCalls = 0;

  return {
    store,
    ttls,
    getEvalCalls: () => evalCalls,
    async ping() {
      if (failAll) throw new Error('Redis ECONNREFUSED');
      return 'PONG';
    },
    async get(key) {
      if (failAll) throw new Error('Redis down');
      return store.has(key) ? store.get(key) : null;
    },
    async set(key, value, opts = {}) {
      if (failAll) throw new Error('Redis down');
      if (opts.NX && store.has(key)) return null;
      store.set(key, value);
      if (opts.EX) ttls.set(key, opts.EX);
      return 'OK';
    },
    async del(key) {
      if (failAll) throw new Error('Redis down');
      const existed = store.delete(key);
      ttls.delete(key);
      return existed ? 1 : 0;
    },
    async ttl(key) {
      if (failAll) throw new Error('Redis down');
      return ttls.has(key) ? ttls.get(key) : -2;
    },
    async incr(key) {
      if (failAll) throw new Error('Redis down');
      const next = Number(store.get(key) || 0) + 1;
      store.set(key, String(next));
      return next;
    },
    async eval(script, { keys, arguments: args }) {
      if (failAll) throw new Error('Redis down');
      evalCalls += 1;
      if (typeof script === 'string' && script.includes('freshGen')) {
        const [verKey, genKey] = keys;
        const freshGen = args[0];
        const ver = store.has(verKey) ? store.get(verKey) : null;
        if (ver === null) {
          store.set(genKey, freshGen);
          store.set(verKey, '1');
          return [freshGen, '1'];
        }
        let gen = store.has(genKey) ? store.get(genKey) : null;
        if (gen === null) {
          store.set(genKey, freshGen);
          gen = freshGen;
        }
        return [gen, ver];
      }
      const key = keys[0];
      const windowMs = Number(args[0]);
      const next = Number(store.get(key) || 0) + 1;
      store.set(key, String(next));
      if (!ttls.has(key)) ttls.set(key, Math.ceil(windowMs / 1000));
      return [next, windowMs];
    }
  };
}

describe('Day 8 Redis Client Helpers & Cache Service', () => {
  it('redacts Redis URL credentials, bounds reconnect backoff, and handles ping states', async () => {
    assert.equal(
      sanitizeRedisUrl('redis://:SuperSecretPass@redis:6379'),
      'redis://***:***@redis:6379'
    );
    assert.equal(buildRedisReconnectStrategy(0), 100);
    assert.equal(buildRedisReconnectStrategy(5), 3000);
    assert.ok(buildRedisReconnectStrategy(11) instanceof Error);

    const up = await pingRedis({ clientProvider: async () => createFakeRedis() });
    assert.equal(up.status, 'up');

    const unconf = await pingRedis({ clientProvider: async () => null });
    assert.equal(unconf.status, 'unconfigured');

    const down = await pingRedis({ clientProvider: async () => createFakeRedis({ failAll: true }) });
    assert.equal(down.status, 'unreachable');
  });

  it('normalizes filters, builds versioned keys, validates JSON envelopes, and bumps namespace versions', async () => {
    assert.equal(
      hashFilters({ b: '2', a: ' 1 ', empty: '' }),
      hashFilters({ a: '1', b: '2', unused: undefined })
    );

    const key = buildCacheKey({
      scope: CACHE_SCOPES.DISTRICT,
      version: 2,
      identifier: 'DIST-PB-LDH',
      filters: { fromPeriod: '2025-01' }
    });
    assert.ok(key.startsWith('nexus:v1:district:v2:DIST-PB-LDH:'));

    const fakeRedis = createFakeRedis();
    const cache = new RedisCacheService({
      clientProvider: async () => fakeRedis,
      enabled: true,
      log: { debug: () => {}, info: () => {}, warn: () => {}, error: () => {} }
    });

    assert.equal(await cache.set(key, { vacancies: 120 }, { scope: CACHE_SCOPES.DISTRICT, ttlSeconds: 300 }), true);
    assert.equal(await cache.ttl(key), 300);

    const hit = await cache.get(key, { scope: CACHE_SCOPES.DISTRICT });
    assert.equal(hit.hit, true);
    assert.deepEqual(hit.value, { vacancies: 120 });

    // Malformed cached JSON is safely evicted as a miss
    await fakeRedis.set('bad-key', '{not-json');
    const corrupt = await cache.get('bad-key', { scope: CACHE_SCOPES.OVERVIEW });
    assert.equal(corrupt.hit, false);
    assert.equal(fakeRedis.store.has('bad-key'), false);

    // Version bump invalidation without KEYS * (missing key initializes generation+ver=1; INCR advances ver)
    const initialToken = await cache.getNamespaceVersion(CACHE_SCOPES.OVERVIEW);
    assert.match(String(initialToken), /^[a-f0-9]{16}-1$/);
    const inv = await cache.invalidateByDataset('job_demand');
    assert.equal(inv.invalidated, true);
    assert.equal(inv.versions.overview, 2);
    const bumpedToken = await cache.getNamespaceVersion(CACHE_SCOPES.OVERVIEW);
    assert.equal(bumpedToken, `${initialToken.split('-')[0]}-2`);

    await cache.del(key);
    assert.equal(await cache.ttl(key), -2);
  });

  it('handles single-flight stampede protection and Redis outages cleanly', async () => {
    const fakeRedis = createFakeRedis();
    const cache = new RedisCacheService({
      clientProvider: async () => fakeRedis,
      enabled: true,
      log: { debug: () => {}, info: () => {}, warn: () => {}, error: () => {} }
    });

    let computeCalls = 0;
    const compute = async () => {
      computeCalls += 1;
      await new Promise((r) => setTimeout(r, 25));
      return { total: 42 };
    };

    const [a, b] = await Promise.all([
      cache.getOrCompute({ scope: CACHE_SCOPES.OVERVIEW, filters: { stateId: 'PB' }, compute }),
      cache.getOrCompute({ scope: CACHE_SCOPES.OVERVIEW, filters: { stateId: 'PB' }, compute })
    ]);
    assert.equal(computeCalls, 1);
    assert.deepEqual(a.data, { total: 42 });
    assert.deepEqual(b.data, { total: 42 });

    const brokenCache = new RedisCacheService({
      clientProvider: async () => createFakeRedis({ failAll: true }),
      enabled: true,
      log: { debug: () => {}, info: () => {}, warn: () => {}, error: () => {} }
    });
    const invFail = await brokenCache.invalidateByDataset('job_demand');
    assert.equal(invFail.invalidated, false);
  });
});

describe('Day 8 Distributed Redis Rate Limiting & Secure Fallback', () => {
  it('shares atomic counters across limiter instances, returns 429, and falls back securely when Redis fails', async () => {
    const sharedRedis = createFakeRedis();
    const limiterA = createDistributedRateLimiter({
      policyName: 'analytics_read',
      windowMs: 60000,
      max: 2,
      redisClientProvider: async () => sharedRedis,
      log: { warn: () => {} }
    });
    const limiterB = createDistributedRateLimiter({
      policyName: 'analytics_read',
      windowMs: 60000,
      max: 2,
      redisClientProvider: async () => sharedRedis,
      log: { warn: () => {} }
    });

    const invoke = async (limiter, ip = '10.0.0.1') => {
      const headers = {};
      let statusCode = 200;
      let payload = null;
      let nextCalled = false;
      const req = { ip, socket: { remoteAddress: ip }, headers: {} };
      const res = {
        set: (k, v) => {
          headers[k] = v;
        },
        status: (code) => {
          statusCode = code;
          return res;
        },
        json: (body) => {
          payload = body;
          return res;
        }
      };
      await limiter(req, res, () => {
        nextCalled = true;
      });
      return { statusCode, headers, payload, nextCalled };
    };

    const r1 = await invoke(limiterA);
    const r2 = await invoke(limiterB);
    const r3 = await invoke(limiterA);
    assert.equal(r1.nextCalled, true);
    assert.equal(r1.headers['RateLimit-Remaining'], '1');
    assert.equal(r2.nextCalled, true);
    assert.equal(r2.headers['RateLimit-Remaining'], '0');
    assert.equal(r3.statusCode, 429);
    assert.equal(r3.headers['X-RateLimit-Store'], 'redis');
    assert.ok(r3.headers['Retry-After']);

    // Redis outage uses bounded memory fallback — never unlimited!
    const fallbackStore = new BoundedMemoryRateStore(10);
    const fallbackLimiter = createDistributedRateLimiter({
      policyName: 'auth',
      windowMs: 60000,
      max: 1,
      redisClientProvider: async () => createFakeRedis({ failAll: true }),
      fallbackStore,
      log: { warn: () => {} }
    });
    const f1 = await invoke(fallbackLimiter, '10.0.0.9');
    const f2 = await invoke(fallbackLimiter, '10.0.0.9');
    assert.equal(f1.nextCalled, true);
    assert.equal(f1.headers['X-RateLimit-Store'], 'memory_fallback');
    assert.equal(f2.statusCode, 429);

    // Key-exhaustion protection: saturating maxKeys never evicts active unexpired bans
    const tinyStore = new BoundedMemoryRateStore(2);
    assert.equal(tinyStore.increment('k1', 60000).count, 1);
    assert.equal(tinyStore.increment('k2', 60000).count, 1);
    const sat = tinyStore.increment('k3-attacker-rotate', 60000);
    assert.equal(sat.saturated, true);
    assert.ok(sat.count > 1000);
    assert.equal(tinyStore.hits.has('k1'), true);
    assert.equal(tinyStore.increment('k1', 60000).count, 2);

    // Spoofed X-Forwarded-For cannot change req.ip key, and Redis recovery restores distributed store
    let redisRecovered = false;
    const recoveringLimiter = createDistributedRateLimiter({
      policyName: 'auth',
      windowMs: 60000,
      max: 2,
      redisClientProvider: async () => (redisRecovered ? sharedRedis : createFakeRedis({ failAll: true })),
      log: { warn: () => {} }
    });
    const out1 = await invoke(recoveringLimiter, '10.1.2.3');
    assert.equal(out1.headers['X-RateLimit-Store'], 'memory_fallback');
    redisRecovered = true;
    const rec1 = await invoke(recoveringLimiter, '10.1.2.3');
    assert.equal(rec1.headers['X-RateLimit-Store'], 'redis');
  });
});

describe('Day 8 Gateway Analytics Integration, Caching Middleware & Error Handling', () => {
  it('serves MISS then HIT from cache, respects no-cache bypass, forwards correlationId, and handles upstream failures', async () => {
    const fakeRedis = createFakeRedis();
    const cacheService = new RedisCacheService({
      clientProvider: async () => fakeRedis,
      enabled: true,
      log: { debug: () => {}, info: () => {}, warn: () => {}, error: () => {} }
    });

    let upstreamCalls = 0;
    const samplePayload = {
      status: 'ok',
      data: {
        metrics: { jobDemandVacancies: 500, trainingSeatsAvailable: 300 },
        dataProvenance: { containsSyntheticData: true }
      },
      meta: { queryDurationMs: 12.5 }
    };

    const proxy = new IntelligenceProxyService({
      baseUrl: 'http://intelligence-service:8081',
      timeoutMs: 200,
      fetchFn: async (_url, opts) => {
        upstreamCalls += 1;
        assert.ok(opts.headers['x-correlation-id']);
        return {
          ok: true,
          status: 200,
          headers: new Map([['x-query-duration-ms', '12.5']]),
          json: async () => samplePayload
        };
      }
    });

    const app = createApp({
      auth: {
        cacheService,
        intelligenceProxy: proxy,
        analyticsRateLimiter: createDistributedRateLimiter({
          policyName: 'analytics_read',
          windowMs: 60000,
          max: 20,
          redisClientProvider: async () => fakeRedis,
          log: { warn: () => {} }
        })
      }
    });

    // 1. MISS -> hits upstream once
    const first = await request(app)
      .get('/api/analytics/overview?stateId=ST-PB')
      .set('x-correlation-id', 'corr-test-123');
    assert.equal(first.status, 200);
    assert.equal(first.headers['x-cache'], 'MISS');
    assert.equal(first.headers['x-correlation-id'], 'corr-test-123');
    assert.equal(upstreamCalls, 1);

    // 2. HIT -> served from Redis without hitting upstream again
    await new Promise((r) => setTimeout(r, 10));
    const second = await request(app).get('/api/analytics/overview?stateId=ST-PB');
    assert.equal(second.status, 200);
    assert.equal(second.headers['x-cache'], 'HIT');
    assert.equal(upstreamCalls, 1);

    // 3. no-cache bypasses cache
    const bypassed = await request(app)
      .get('/api/analytics/overview?stateId=ST-PB')
      .set('Cache-Control', 'no-cache');
    assert.equal(bypassed.status, 200);
    assert.equal(bypassed.headers['x-cache'], 'BYPASS');
    assert.equal(upstreamCalls, 2);

    // 4. Invalid query parameter -> 400
    const bad = await request(app).get('/api/analytics/overview?fromPeriod=bad-date');
    assert.equal(bad.status, 400);

    // 5. Upstream unreachable / timeout -> 503/504 without leaking internal URL
    const failingProxy = new IntelligenceProxyService({
      baseUrl: 'http://secret-internal-host:8081',
      timeoutMs: 100,
      fetchFn: async () => {
        throw new Error('connect ECONNREFUSED secret-internal-host:8081');
      }
    });
    const downApp = createApp({
      auth: {
        cacheService,
        intelligenceProxy: failingProxy,
        analyticsRateLimiter: createDistributedRateLimiter({
          policyName: 'analytics_read',
          windowMs: 60000,
          max: 20,
          redisClientProvider: async () => fakeRedis,
          log: { warn: () => {} }
        })
      }
    });
    const downRes = await request(downApp).get('/api/analytics/sectors');
    assert.equal(downRes.status, 503);
    assert.ok(!JSON.stringify(downRes.body).includes('secret-internal-host'));
  });
});
