import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { createGatewayMetrics, normalizeRouteLabel } from '../src/observability/metrics.js';
import { InMemoryRefreshTokenRepository } from '../src/repositories/refreshTokenRepository.js';
import { InMemoryUserRepository } from '../src/repositories/userRepository.js';
import { AuthService } from '../src/services/authService.js';
import { CACHE_SCOPES, RedisCacheService, buildVersionKey } from '../src/services/cacheService.js';
import { TokenService } from '../src/services/tokenService.js';

function createIsolatedAuth() {
  const userRepository = new InMemoryUserRepository();
  const refreshTokenRepository = new InMemoryRefreshTokenRepository();
  const tokenService = new TokenService({
    secret: 'day12-test-secret-key-long-enough-123456',
    issuer: 'nexus-lmis-test',
    audience: 'nexus-lmis-clients',
    accessExpiresIn: '15m',
    refreshExpiresInDays: 7
  });
  const authService = new AuthService({
    userRepository,
    refreshTokenRepository,
    tokenService,
    googleAuthService: { verifyIdToken: async () => { throw new Error('unused'); } },
    saltRounds: 4
  });
  return { userRepository, refreshTokenRepository, tokenService, authService };
}

describe('Day 12 Prometheus Metrics & Label Safety (API Gateway)', () => {
  it('exposes /metrics with bounded low-cardinality labels and zero PII', async () => {
    const metrics = createGatewayMetrics();
    const { authService, tokenService, userRepository, refreshTokenRepository } = createIsolatedAuth();
    const app = createApp({
      metrics,
      auth: { authService, tokenService, userRepository, refreshTokenRepository }
    });

    await request(app).get('/api/health');
    await request(app).get('/api/analytics/districts/PB-LDH?email=secret@example.com');

    // Public API port MUST NOT expose /metrics
    const publicMetricsRes = await request(app).get('/metrics');
    assert.equal(publicMetricsRes.status, 404);

    // Internal metrics handler emits bounded low-cardinality Prometheus metrics with zero PII
    const headers = {};
    let metricsBody = '';
    await metrics.handler(
      {},
      {
        set: (k, v) => { headers[k.toLowerCase()] = v; },
        status: () => ({ send: (body) => { metricsBody = body; } })
      }
    );

    assert.match(headers['content-type'], /text\/plain/);
    assert.match(metricsBody, /nexus_http_requests_total/);
    assert.match(metricsBody, /nexus_http_request_duration_seconds_bucket/);
    assert.match(metricsBody, /nexus_gateway_process_resident_memory_bytes/);
    assert.equal(metricsBody.includes('secret@example.com'), false);
    assert.equal(metricsBody.includes('PB-LDH'), false);
    assert.equal(
      normalizeRouteLabel({ baseUrl: '/api/analytics', route: { path: '/districts/:districtId' } }),
      '/api/analytics/districts/:districtId'
    );
    assert.equal(normalizeRouteLabel({ originalUrl: '/api/unknown/12345' }), 'unmatched');
  });
});

describe('Day 12 Server-Side Refresh-Cookie & Logout Ordering Races', () => {
  it('revokes entire token family on logout so a delayed rotated Set-Cookie cannot resurrect session', async () => {
    const { authService } = createIsolatedAuth();
    const reg = await authService.register({
      name: 'Race Tester',
      email: 'race@nexus.test',
      password: 'StrongPassword!2026'
    });
    const t1 = reg.refreshToken;

    // Concurrent refresh rotates T1 -> T2 (response delayed in transit to browser)
    const rotated = await authService.refresh({ rawRefreshToken: t1 });
    const t2 = rotated.refreshToken;
    assert.notEqual(t1, t2);

    // Browser sends logout still carrying T1
    const logoutOut = await authService.logout({ rawRefreshToken: t1 });
    assert.equal(logoutOut.revoked, true);

    // Delayed T2 response arrives later and browser attempts session restore with T2 -> MUST FAIL
    await assert.rejects(
      () => authService.refresh({ rawRefreshToken: t2 }),
      (err) => err.statusCode === 401 && err.code === 'REFRESH_TOKEN_REUSED'
    );
  });

  it('prevents an old logout carrying T1 from revoking a subsequent legitimate login session', async () => {
    const { authService } = createIsolatedAuth();
    const reg = await authService.register({
      name: 'Relogin Tester',
      email: 'relogin@nexus.test',
      password: 'StrongPassword!2026'
    });
    const oldSessionToken = reg.refreshToken;

    const newLogin = await authService.login({
      email: 'relogin@nexus.test',
      password: 'StrongPassword!2026'
    });
    const newSessionToken = newLogin.refreshToken;

    // Delayed logout for old session arrives AFTER new login
    await authService.logout({ rawRefreshToken: oldSessionToken });

    // New session remains completely usable
    const refreshed = await authService.refresh({ rawRefreshToken: newSessionToken });
    assert.ok(refreshed.accessToken);
    assert.ok(refreshed.refreshToken);
  });

  it('prevents stale Set-Cookie resurrection via real HTTP cookie jar ordering', async () => {
    const { authService, tokenService, userRepository, refreshTokenRepository } = createIsolatedAuth();
    const app = createApp({
      auth: { authService, tokenService, userRepository, refreshTokenRepository }
    });

    const extractCookie = (res) => {
      const setCookies = res.headers['set-cookie'] || [];
      const line = setCookies.find((c) => c.startsWith('nexus_refresh_token='));
      return line ? line.split(';')[0] : null;
    };

    // 1. Register -> cookie T1
    const reg = await request(app).post('/api/auth/register').send({
      name: 'Cookie Jar Tester',
      email: 'cookiejar@nexus.test',
      password: 'StrongPassword!2026'
    });
    assert.equal(reg.status, 201);
    const cookieT1 = extractCookie(reg);
    assert.ok(cookieT1);

    // 2. Refresh T1 rotates to T2 (hold Set-Cookie T2 as delayed response)
    const refreshRes = await request(app).post('/api/auth/refresh').set('Cookie', cookieT1).send({});
    assert.equal(refreshRes.status, 200);
    const delayedCookieT2 = extractCookie(refreshRes);
    assert.ok(delayedCookieT2);
    assert.notEqual(cookieT1, delayedCookieT2);

    // 3. Logout carrying T1 arrives BEFORE delayed T2 -> revokes entire family + clears cookie
    const logoutRes = await request(app).post('/api/auth/logout').set('Cookie', cookieT1).send({});
    assert.equal(logoutRes.status, 200);
    assert.match(logoutRes.headers['set-cookie'][0], /nexus_refresh_token=;/);

    // 4. Browser applies delayed Set-Cookie T2 and sends T2 on next hard refresh -> MUST get 401 + cookie cleared
    const resurrectAttempt = await request(app).post('/api/auth/refresh').set('Cookie', delayedCookieT2).send({});
    assert.equal(resurrectAttempt.status, 401);
    assert.equal(resurrectAttempt.body?.error?.code, 'REFRESH_TOKEN_REUSED');
    assert.match(resurrectAttempt.headers['set-cookie'][0], /nexus_refresh_token=;/);

    // 5. Subsequent legitimate login (F2) stays completely valid even if old logout(T1) replays
    const relogin = await request(app).post('/api/auth/login').send({
      email: 'cookiejar@nexus.test',
      password: 'StrongPassword!2026'
    });
    assert.equal(relogin.status, 200);
    const cookieF2 = extractCookie(relogin);
    await request(app).post('/api/auth/logout').set('Cookie', cookieT1).send({});
    const f2Refresh = await request(app).post('/api/auth/refresh').set('Cookie', cookieF2).send({});
    assert.equal(f2Refresh.status, 200);
  });
});

describe('v1.0.0 Redis Version-Key Loss Recovery', () => {
  it('mints a fresh collision-resistant generation namespace on repeated key loss or clock rollback', async () => {
    const store = new Map();
    const fakeRedis = {
      get: async (k) => (store.has(k) ? store.get(k) : null),
      set: async (k, v, opts) => {
        if (opts?.NX && store.has(k)) return null;
        store.set(k, v);
        return 'OK';
      },
      del: async (k) => (store.delete(k) ? 1 : 0),
      incr: async (k) => {
        const next = Number(store.get(k) || 0) + 1;
        store.set(k, String(next));
        return next;
      }
    };

    const cache = new RedisCacheService({
      clientProvider: async () => fakeRedis,
      enabled: true,
      log: { debug: () => {}, info: () => {}, warn: () => {}, error: () => {} }
    });

    // Seed entry under initial generation
    const first = await cache.getOrCompute({
      scope: CACHE_SCOPES.OVERVIEW,
      compute: async () => ({ total: 100 })
    });
    assert.equal(first.cacheStatus, 'MISS');
    const gen1 = store.get('nexus:gen:overview');
    assert.match(gen1, /^[a-f0-9]{16}$/);

    // Explicit loss #1: must mint a NEW generation and MISS (never resurrect prior cached entry)
    await fakeRedis.del(buildVersionKey(CACHE_SCOPES.OVERVIEW));
    const afterLoss1 = await cache.getOrCompute({
      scope: CACHE_SCOPES.OVERVIEW,
      compute: async () => ({ total: 200 })
    });
    assert.equal(afterLoss1.cacheStatus, 'MISS');
    assert.equal(afterLoss1.data.total, 200);
    const gen2 = store.get('nexus:gen:overview');
    assert.match(gen2, /^[a-f0-9]{16}$/);
    assert.notEqual(gen2, gen1);

    // Explicit loss #2 immediately in same millisecond: must mint a THIRD distinct generation
    await fakeRedis.del(buildVersionKey(CACHE_SCOPES.OVERVIEW));
    const afterLoss2 = await cache.getOrCompute({
      scope: CACHE_SCOPES.OVERVIEW,
      compute: async () => ({ total: 300 })
    });
    assert.equal(afterLoss2.cacheStatus, 'MISS');
    assert.equal(afterLoss2.data.total, 300);
    const gen3 = store.get('nexus:gen:overview');
    assert.notEqual(gen3, gen2);
    assert.notEqual(gen3, gen1);

    // Normal atomic INCR invalidation stays inside same generation and causes immediate MISS
    await cache.invalidateByDataset('job_demand');
    const afterIncr = await cache.getOrCompute({
      scope: CACHE_SCOPES.OVERVIEW,
      compute: async () => ({ total: 400 })
    });
    assert.equal(afterIncr.cacheStatus, 'MISS');
    assert.equal(afterIncr.data.total, 400);
    assert.equal(store.get('nexus:gen:overview'), gen3);
    assert.equal(store.get('nexus:ver:overview'), '2');
  });

  it('uses atomic Lua eval so concurrent readers never pair an old generation with a reset version', async () => {
    const store = new Map();
    let evalCount = 0;
    const atomicFakeRedis = {
      get: async (k) => (store.has(k) ? store.get(k) : null),
      set: async (k, v, opts) => {
        if (opts?.NX && store.has(k)) return null;
        store.set(k, v);
        return 'OK';
      },
      del: async (k) => (store.delete(k) ? 1 : 0),
      incr: async (k) => {
        const next = Number(store.get(k) || 0) + 1;
        store.set(k, String(next));
        return next;
      },
      // Redis executes Lua scripts single-threadedly; run synchronously without await yields
      eval: async (_script, { keys, arguments: args }) => {
        evalCount += 1;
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
    };

    const cache = new RedisCacheService({
      clientProvider: async () => atomicFakeRedis,
      enabled: true,
      log: { debug: () => {}, info: () => {}, warn: () => {}, error: () => {} }
    });

    const initial = await cache.getNamespaceVersion(CACHE_SCOPES.OVERVIEW);
    const oldGen = initial.split('-')[0];
    assert.match(initial, /^[a-f0-9]{16}-1$/);

    // Delete ONLY verKey while oldGen remains in store (worst-case stale-generation hazard)
    await atomicFakeRedis.del(buildVersionKey(CACHE_SCOPES.OVERVIEW));

    // Fire 20 concurrent namespace lookups
    const tokens = await Promise.all(
      Array.from({ length: 20 }, () => cache.getNamespaceVersion(CACHE_SCOPES.OVERVIEW))
    );
    const uniqueTokens = new Set(tokens);
    assert.equal(uniqueTokens.size, 1);
    const [settledToken] = [...uniqueTokens];
    const [settledGen, settledVer] = settledToken.split('-');
    assert.notEqual(settledGen, oldGen);
    assert.equal(settledVer, '1');
    assert.ok(evalCount >= 21);

    // Subsequent INCR stays inside settledGen and increments version to 2
    await cache.invalidateByDataset('job_demand');
    const afterIncr = await cache.getNamespaceVersion(CACHE_SCOPES.OVERVIEW);
    assert.equal(afterIncr, `${settledGen}-2`);
  });
});
