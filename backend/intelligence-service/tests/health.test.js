import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { getIntelligenceHealth } from '../src/services/healthService.js';

describe('Intelligence Service Health & Validation', () => {
  const app = createApp();

  it('GET /internal/health returns 200 with mongodb skipped by default', async () => {
    const response = await request(app).get('/internal/health');

    assert.equal(response.status, 200);
    assert.equal(response.body.status, 'ok');
    assert.equal(response.body.service, 'nexus-intelligence-service');
    assert.equal(response.body.runtime, 'nodejs');
    assert.equal(response.body.dependencies.mongodb, 'skipped');
  });

  it('GET /internal/health?checkDb=invalid returns 400 INVALID_PARAMETER', async () => {
    const response = await request(app).get('/internal/health?checkDb=invalid');

    assert.equal(response.status, 400);
    assert.equal(response.body.status, 'error');
    assert.equal(response.body.code, 'INVALID_PARAMETER');
  });

  it('getIntelligenceHealth reports up/unreachable accurately from mongoProbe', async () => {
    const upResult = await getIntelligenceHealth({
      checkDb: true,
      mongoProbe: async () => 'up'
    });
    assert.equal(upResult.dependencies.mongodb, 'up');

    const downResult = await getIntelligenceHealth({
      checkDb: true,
      mongoProbe: async () => 'unreachable'
    });
    assert.equal(downResult.dependencies.mongodb, 'unreachable');
  });
});
