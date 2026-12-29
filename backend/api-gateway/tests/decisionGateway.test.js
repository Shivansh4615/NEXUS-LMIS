import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { ROLES } from '../src/constants/rbac.js';
import {
  CACHE_SCOPES,
  DATASET_INVALIDATION_SCOPES,
  RedisCacheService
} from '../src/services/cacheService.js';
import { IntelligenceProxyService } from '../src/services/intelligenceProxyService.js';
import { TokenService } from '../src/services/tokenService.js';

function createFakeRedis() {
  const store = new Map();
  return {
    store,
    ping: async () => 'PONG',
    get: async (k) => (store.has(k) ? store.get(k) : null),
    set: async (k, v) => {
      store.set(k, v);
      return 'OK';
    },
    del: async (k) => (store.delete(k) ? 1 : 0),
    ttl: async () => 300,
    incr: async (k) => {
      const next = Number(store.get(k) || 0) + 1;
      store.set(k, String(next));
      return next;
    }
  };
}

describe('Day 9 API Gateway Decision Routes, Auth, Caching & Invalidation', () => {
  it('requires authentication, caches MISS->HIT, forwards correlation IDs, validates queries, and isolates upstream errors', async () => {
    const fakeRedis = createFakeRedis();
    const cacheService = new RedisCacheService({
      clientProvider: async () => fakeRedis,
      enabled: true,
      log: { debug: () => {}, info: () => {}, warn: () => {}, error: () => {} }
    });
    const tokenService = new TokenService({
      secret: 'test-secret-key-long-enough-123456',
      issuer: 'nexus-lmis-test',
      audience: 'nexus-lmis-clients',
      accessExpiresIn: '15m',
      refreshExpiresInDays: 7
    });
    const analystToken = tokenService.signAccessToken({
      userId: 'usr-1',
      email: 'analyst@nexus.test',
      role: ROLES.ANALYST
    });
    const plannerToken = tokenService.signAccessToken({
      userId: 'usr-2',
      email: 'planner@nexus.test',
      role: ROLES.PLANNER
    });

    const seenCalls = [];
    const proxy = new IntelligenceProxyService({
      baseUrl: 'http://intelligence-service:8081',
      timeoutMs: 1000,
      fetchFn: async (url, init) => {
        seenCalls.push({ url, cid: init.headers['x-correlation-id'] });
        return {
          ok: true,
          status: 200,
          headers: new Map([['x-query-duration-ms', '4.2']]),
          json: async () => ({
            status: 'ok',
            data: { items: [{ id: 'sample' }], summary: { ok: true } },
            meta: { correlationId: init.headers['x-correlation-id'] }
          })
        };
      }
    });

    const app = createApp({
      auth: {
        tokenService,
        cacheService,
        intelligenceProxy: proxy
      }
    });

    // Unauthenticated requests MUST return 401
    for (const p of [
      '/api/forecasts/models',
      '/api/forecasts/demand',
      '/api/analytics/gaps',
      '/api/analytics/shortages',
      '/api/analytics/oversupply',
      '/api/alerts',
      '/api/recommendations',
      '/api/analytics/data-sources'
    ]) {
      const r = await request(app).get(p);
      assert.equal(r.status, 401, `Expected 401 for unauthenticated ${p}`);
    }

    // Authenticated request -> MISS then HIT
    const miss = await request(app)
      .get('/api/forecasts/demand?districtId=PB-LDH&horizonMonths=6')
      .set('Authorization', `Bearer ${analystToken}`)
      .set('x-correlation-id', 'gw-cid-99');
    assert.equal(miss.status, 200);
    assert.equal(miss.headers['x-cache'], 'MISS');
    assert.equal(miss.headers['x-correlation-id'], 'gw-cid-99');
    assert.equal(seenCalls[0].cid, 'gw-cid-99');

    const hit = await request(app)
      .get('/api/forecasts/demand?horizonMonths=6&districtId=PB-LDH')
      .set('Authorization', `Bearer ${plannerToken}`);
    assert.equal(hit.status, 200);
    assert.equal(hit.headers['x-cache'], 'HIT');
    assert.equal(seenCalls.length, 1);

    // Invalid query returns 400
    const bad = await request(app)
      .get('/api/forecasts/demand?horizonMonths=9')
      .set('Authorization', `Bearer ${analystToken}`);
    assert.equal(bad.status, 400);

    // Invalidation scopes include gaps, alerts, recommendations, forecast, data_sources
    for (const scope of [
      CACHE_SCOPES.FORECAST,
      CACHE_SCOPES.GAPS,
      CACHE_SCOPES.ALERTS,
      CACHE_SCOPES.RECOMMENDATIONS,
      CACHE_SCOPES.DATA_SOURCES
    ]) {
      assert.ok(DATASET_INVALIDATION_SCOPES.historical_demand.includes(scope));
    }

    // Data sources cache populates MISS -> HIT and invalidates on dataset ingestion
    const dsMiss = await request(app)
      .get('/api/analytics/data-sources')
      .set('Authorization', `Bearer ${analystToken}`);
    assert.equal(dsMiss.status, 200);
    assert.equal(dsMiss.headers['x-cache'], 'MISS');
    const dsHit = await request(app)
      .get('/api/analytics/data-sources')
      .set('Authorization', `Bearer ${analystToken}`);
    assert.equal(dsHit.status, 200);
    assert.equal(dsHit.headers['x-cache'], 'HIT');

    // After invalidating historical_demand, both forecast and data-sources return MISS again
    await cacheService.invalidateByDataset('historical_demand');
    const afterInv = await request(app)
      .get('/api/forecasts/demand?districtId=PB-LDH&horizonMonths=6')
      .set('Authorization', `Bearer ${analystToken}`);
    assert.equal(afterInv.status, 200);
    assert.equal(afterInv.headers['x-cache'], 'MISS');
    const dsAfterInv = await request(app)
      .get('/api/analytics/data-sources')
      .set('Authorization', `Bearer ${analystToken}`);
    assert.equal(dsAfterInv.status, 200);
    assert.equal(dsAfterInv.headers['x-cache'], 'MISS');
    assert.equal(seenCalls.length, 4);

    // Other decision routes succeed
    for (const p of ['/api/analytics/gaps', '/api/analytics/shortages', '/api/analytics/oversupply', '/api/alerts', '/api/recommendations', '/api/analytics/data-sources']) {
      const r = await request(app).get(p).set('Authorization', `Bearer ${analystToken}`);
      assert.equal(r.status, 200, `Expected 200 for ${p}`);
    }
  });

  it('returns 503 without leaking internal URLs when Intelligence Service is down', async () => {
    const tokenService = new TokenService({
      secret: 'test-secret-key-long-enough-123456',
      issuer: 'nexus-lmis-test',
      audience: 'nexus-lmis-clients',
      accessExpiresIn: '15m',
      refreshExpiresInDays: 7
    });
    const token = tokenService.signAccessToken({
      userId: 'usr-1',
      email: 'analyst@nexus.test',
      role: ROLES.ANALYST
    });
    const downProxy = new IntelligenceProxyService({
      baseUrl: 'http://secret-internal-host:8081',
      fetchFn: async () => {
        throw new Error('ECONNREFUSED');
      }
    });
    const app = createApp({ auth: { tokenService, intelligenceProxy: downProxy } });
    const res = await request(app)
      .get('/api/analytics/gaps')
      .set('Authorization', `Bearer ${token}`);
    assert.equal(res.status, 503);
    assert.equal(JSON.stringify(res.body).includes('secret-internal-host'), false);
  });
});
