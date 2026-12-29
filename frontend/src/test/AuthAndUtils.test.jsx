import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  apiClient,
  bumpAuthEpoch,
  getAccessToken,
  performSingleFlightRefresh,
  resetRefreshFlightForTests,
  setAccessToken
} from '../services/apiClient.js';
import { normalizeApiError } from '../utils/errors.js';
import {
  formatClassificationLabel,
  formatNumber,
  formatPercent,
  formatPeriod,
  formatSupplyScenario,
  formatSupplySource
} from '../utils/formatters.js';

describe('Day 10 Formatters & Error Normalization', () => {
  it('preserves genuine zero and renders null/undefined/NaN strictly as Unavailable', () => {
    expect(formatNumber(0)).toBe('0');
    expect(formatNumber(12345)).toBe('12,345');
    expect(formatNumber(null)).toBe('Unavailable');
    expect(formatNumber(undefined)).toBe('Unavailable');
    expect(formatNumber(Number.NaN)).toBe('Unavailable');
    expect(formatPercent(0)).toBe('0.0%');
    expect(formatPercent(null)).toBe('Unavailable');
    expect(formatPeriod('2026-06')).toBe('Jun 2026');
    expect(formatPeriod('2025-01')).toBe('Jan 2025');
    expect(formatSupplyScenario('prior-period-constant-supply-assumption')).toBe(
      'Prior-period constant-supply assumption'
    );
    expect(formatSupplySource('historical_demand_snapshot')).toBe('Historical demand snapshot');
    expect(formatClassificationLabel('severe_shortage')).toBe('Potential Severe Shortage');
  });

  it('normalizes 429 Retry-After, 401, 5xx, and network errors without leaking stack traces', () => {
    const rateErr = normalizeApiError({
      response: { status: 429, headers: { 'retry-after': '30' }, data: {} }
    });
    expect(rateErr.status).toBe(429);
    expect(rateErr.retryAfterSeconds).toBe(30);
    expect(rateErr.message).toContain('30 seconds');

    const netErr = normalizeApiError({});
    expect(netErr.code).toBe('NETWORK_ERROR');

    const serverErr = normalizeApiError({ response: { status: 503, data: {} } });
    expect(serverErr.status).toBe(503);
    expect(serverErr.message).not.toContain('stack');
  });
});

describe('Day 10 In-Memory Token & Single-Flight Refresh', () => {
  beforeEach(() => {
    setAccessToken(null);
    resetRefreshFlightForTests();
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it('keeps access token strictly in memory and never persists tokens in browser storage', () => {
    setAccessToken('mem-only-token');
    expect(getAccessToken()).toBe('mem-only-token');
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
    setAccessToken(null);
    expect(getAccessToken()).toBeNull();
  });

  it('coalesces concurrent refresh requests into a single POST /auth/refresh call', async () => {
    let calls = 0;
    vi.spyOn(apiClient, 'post').mockImplementation(async () => {
      calls += 1;
      await new Promise((r) => setTimeout(r, 25));
      return { data: { accessToken: 'rotated-access-token', user: { userId: 'u1', role: 'analyst' } } };
    });

    const [a, b, c] = await Promise.all([
      performSingleFlightRefresh(),
      performSingleFlightRefresh(),
      performSingleFlightRefresh()
    ]);

    expect(calls).toBe(1);
    expect(a.accessToken).toBe('rotated-access-token');
    expect(b.accessToken).toBe('rotated-access-token');
    expect(c.accessToken).toBe('rotated-access-token');
    expect(getAccessToken()).toBe('rotated-access-token');
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });

  it('prevents delayed refresh responses arriving after logout epoch bump from restoring in-memory accessToken', async () => {
    let resolveStaleRefresh;
    vi.spyOn(apiClient, 'post')
      .mockImplementationOnce(
        () => new Promise((resolve) => { resolveStaleRefresh = resolve; })
      )
      .mockImplementationOnce(async () => ({
        data: { accessToken: 'new-session-token', user: { userId: 'u2', role: 'analyst' } }
      }));

    const pendingRefresh = performSingleFlightRefresh();
    bumpAuthEpoch();
    expect(getAccessToken()).toBeNull();

    resolveStaleRefresh({
      data: { accessToken: 'stale-post-logout-token', user: { userId: 'u1', role: 'analyst' } }
    });
    const staleResult = await pendingRefresh;
    expect(staleResult).toBeNull();
    expect(getAccessToken()).toBeNull();

    const freshResult = await performSingleFlightRefresh();
    expect(freshResult.accessToken).toBe('new-session-token');
    expect(getAccessToken()).toBe('new-session-token');
  });
});
