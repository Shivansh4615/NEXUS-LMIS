import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { getGatewayReadiness } from '../src/services/healthService.js';

describe('API Gateway Liveness, Readiness & Error Middleware', () => {
  const app = createApp();

  it('GET /api/health returns 200 liveness payload', async () => {
    const response = await request(app).get('/api/health');

    assert.equal(response.status, 200);
    assert.equal(response.body.status, 'ok');
    assert.equal(response.body.check, 'liveness');
    assert.equal(response.body.service, 'nexus-api-gateway');
    assert.ok(response.body.timestamp);
  });

  it('GET /api/ready returns 503 when mandatory downstream intelligence service is unavailable', async () => {
    const response = await request(app).get('/api/ready');

    assert.equal(response.status, 503);
    assert.equal(response.body.status, 'not_ready');
    assert.equal(response.body.check, 'readiness');
    assert.ok(response.body.dependencies.intelligenceService);
  });

  it('getGatewayReadiness returns ready=true when intelligenceService is up and ready=false on 503', async () => {
    const upResult = await getGatewayReadiness({
      intelligenceProbe: async () => ({ status: 'up', httpStatus: 200 })
    });
    assert.equal(upResult.ready, true);
    assert.equal(upResult.payload.status, 'ready');

    const downResult = await getGatewayReadiness({
      intelligenceProbe: async () => ({ status: 'not_ready', httpStatus: 503 })
    });
    assert.equal(downResult.ready, false);
    assert.equal(downResult.payload.status, 'not_ready');
  });

  it('GET /api/health?deep=invalid returns 400 validation error', async () => {
    const response = await request(app).get('/api/health?deep=invalid');

    assert.equal(response.status, 400);
    assert.equal(response.body.status, 'error');
    assert.equal(response.body.error.code, 'VALIDATION_ERROR');
  });

  it('GET /api/non-existent returns 404 structured error', async () => {
    const response = await request(app).get('/api/non-existent');

    assert.equal(response.status, 404);
    assert.equal(response.body.status, 'error');
    assert.equal(response.body.error.code, 'ROUTE_NOT_FOUND');
  });
});
