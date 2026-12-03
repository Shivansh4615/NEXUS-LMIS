import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { getLivenessStatus, getReadinessStatus } from '../src/services/healthService.js';

describe('Intelligence Service Liveness & Readiness Semantics', () => {
  const app = createApp();

  it('GET /internal/health returns 200 liveness payload', async () => {
    const response = await request(app).get('/internal/health');

    assert.equal(response.status, 200);
    assert.equal(response.body.status, 'ok');
    assert.equal(response.body.check, 'liveness');
    assert.equal(response.body.service, 'nexus-intelligence-service');
    assert.equal(response.body.runtime, 'nodejs');
    assert.ok(response.body.timestamp);
  });

  it('GET /internal/ready returns 503 when mandatory MongoDB dependency is unavailable', async () => {
    const response = await request(app).get('/internal/ready');

    assert.equal(response.status, 503);
    assert.equal(response.body.status, 'not_ready');
    assert.equal(response.body.check, 'readiness');
    assert.equal(response.body.dependencies.mongodb, 'unreachable');
  });

  it('getReadinessStatus returns ready=true when MongoDB ping succeeds and ready=false otherwise', async () => {
    const upResult = await getReadinessStatus({ mongoProbe: async () => 'up' });
    assert.equal(upResult.ready, true);
    assert.equal(upResult.payload.status, 'ready');
    assert.equal(upResult.payload.dependencies.mongodb, 'up');

    const downResult = await getReadinessStatus({ mongoProbe: async () => 'unreachable' });
    assert.equal(downResult.ready, false);
    assert.equal(downResult.payload.status, 'not_ready');
    assert.equal(downResult.payload.dependencies.mongodb, 'unreachable');

    const live = getLivenessStatus();
    assert.equal(live.status, 'ok');
    assert.equal(live.check, 'liveness');
  });
});
