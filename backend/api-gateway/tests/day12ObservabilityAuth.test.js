import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { createGatewayMetrics, normalizeRouteLabel } from '../src/observability/metrics.js';
import { InMemoryRefreshTokenRepository } from '../src/repositories/refreshTokenRepository.js';
import { InMemoryUserRepository } from '../src/repositories/userRepository.js';
import { AuthService } from '../src/services/authService.js';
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
});
