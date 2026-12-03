import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import request from 'supertest';
import { createApp } from '../src/app.js';

describe('API Gateway Health & Error Middleware', () => {
  const app = createApp();

  it('GET /api/health returns 200 with service status payload', async () => {
    const response = await request(app).get('/api/health');

    assert.equal(response.status, 200);
    assert.equal(response.body.status, 'ok');
    assert.equal(response.body.service, 'nexus-api-gateway');
    assert.ok(response.body.timestamp);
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
