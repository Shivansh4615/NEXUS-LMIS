import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { createIntelligenceMetrics } from '../src/observability/metrics.js';

describe('Day 12 Prometheus Metrics (Intelligence Service)', () => {
  it('exposes /metrics with HTTP and forecast duration histograms and bounded labels', async () => {
    const metrics = createIntelligenceMetrics();
    metrics.observeDecision('demand_forecast', 42, true);
    metrics.observeDecision('gaps', 15, false);

    const app = createApp({ metrics });
    await request(app).get('/internal/health');
    const res = await request(app).get('/metrics');

    assert.equal(res.status, 200);
    assert.match(res.headers['content-type'], /text\/plain/);
    assert.match(res.text, /nexus_http_requests_total/);
    assert.match(res.text, /nexus_intelligence_process_resident_memory_bytes/);
    assert.match(res.text, /nexus_forecast_requests_total\{[^}]*endpoint="demand_forecast",outcome="success"[^}]*\} 1/);
    assert.match(res.text, /nexus_forecast_requests_total\{[^}]*endpoint="gaps",outcome="error"[^}]*\} 1/);
    assert.match(res.text, /nexus_forecast_computation_duration_seconds_bucket/);
  });
});
