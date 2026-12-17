import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { InMemoryIngestionStatusRepository } from '../src/repositories/ingestionStatusRepository.js';
import { InMemoryRefreshTokenRepository } from '../src/repositories/refreshTokenRepository.js';
import { InMemoryUserRepository } from '../src/repositories/userRepository.js';
import { IngestionProducerService } from '../src/services/ingestionProducerService.js';
import { TokenService } from '../src/services/tokenService.js';

function createMockKafkaProducer({ failSend = false } = {}) {
  const sent = [];
  return {
    sent,
    producer: {
      connect: async () => {},
      disconnect: async () => {},
      send: async ({ topic, messages }) => {
        if (failSend) {
          throw new Error('Broker unavailable');
        }
        sent.push({ topic, messages });
        return [{ topicName: topic, partition: 0, baseOffset: '0' }];
      }
    }
  };
}

describe('Day 7 API Gateway Protected Kafka Ingestion Endpoints & Health', () => {
  const tokenService = new TokenService({
    secret: 'test_super_secret_jwt_key_at_least_32_characters_long',
    accessExpiresIn: '15m',
    refreshExpiresInDays: 7,
    issuer: 'nexus-lmis-api',
    audience: 'nexus-lmis-clients'
  });

  function makeApp({ failSend = false, probeKafka } = {}) {
    const mockBroker = createMockKafkaProducer({ failSend });
    const producerService = new IngestionProducerService({ producer: mockBroker.producer });
    const statusRepo = new InMemoryIngestionStatusRepository();

    const app = createApp({
      auth: {
        userRepository: new InMemoryUserRepository(),
        refreshTokenRepository: new InMemoryRefreshTokenRepository(),
        tokenService,
        ingestionProducerService: producerService,
        ingestionStatusRepository: statusRepo,
        probeKafka:
          probeKafka ||
          (async () => ({
            status: 'up',
            brokersCount: 1,
            controllerId: 1,
            topicsCount: 5
          }))
      }
    });

    return { app, mockBroker, statusRepo };
  }

  it('rejects unauthenticated requests (401) and read-only analyst role (403) on POST /api/ingestion/requests', async () => {
    const { app } = makeApp();
    const body = {
      datasetType: 'job_demand',
      fileReference: 'pilot:job_demand',
      isSynthetic: true
    };

    const unauth = await request(app).post('/api/ingestion/requests').send(body);
    assert.equal(unauth.status, 401);

    const analystToken = tokenService.signAccessToken({ userId: 'u-analyst', role: 'analyst' });
    const forbidden = await request(app)
      .post('/api/ingestion/requests')
      .set('Authorization', `Bearer ${analystToken}`)
      .send(body);
    assert.equal(forbidden.status, 403);
  });

  it('blocks path traversal and arbitrary topic injection in request payloads', async () => {
    const { app } = makeApp();
    const plannerToken = tokenService.signAccessToken({ userId: 'u-planner', role: 'planner' });

    const traversal = await request(app)
      .post('/api/ingestion/requests')
      .set('Authorization', `Bearer ${plannerToken}`)
      .send({
        datasetType: 'job_demand',
        fileReference: '../backend/.env'
      });
    assert.equal(traversal.status, 400);

    const arbitraryTopic = await request(app)
      .post('/api/ingestion/requests')
      .set('Authorization', `Bearer ${plannerToken}`)
      .send({
        datasetType: 'job_demand',
        fileReference: 'pilot:job_demand',
        topic: 'evil.arbitrary.topic'
      });
    assert.equal(arbitraryTopic.status, 400);
  });

  it('publishes valid event to nexus.ingestion.requested, returns 202 queued status, and polls event status', async () => {
    const { app, mockBroker, statusRepo } = makeApp();
    const adminToken = tokenService.signAccessToken({ userId: 'u-admin', role: 'admin' });

    const res = await request(app)
      .post('/api/ingestion/requests')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        datasetType: 'job_demand',
        fileReference: 'pilot:job_demand',
        sourceId: 'src-pilot-01',
        isSynthetic: true
      });

    assert.equal(res.status, 202);
    assert.equal(res.body.status, 'accepted');
    assert.equal(res.body.data.eventStatus, 'published');
    assert.equal(res.body.data.processingStatus, 'queued');
    assert.equal(res.body.data.topic, 'nexus.ingestion.requested');
    assert.ok(res.body.data.eventId);
    assert.ok(res.body.data.ingestionId);
    assert.ok(res.body.data.correlationId);
    assert.equal(mockBroker.sent.length, 1);

    // Status lookup before consumer finishes returns 404, after consumer stores record returns 200
    const missingStatus = await request(app)
      .get(`/api/ingestion/events/${res.body.data.eventId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(missingStatus.status, 404);

    statusRepo.events.set(res.body.data.eventId, {
      eventId: res.body.data.eventId,
      ingestionId: res.body.data.ingestionId,
      status: 'completed',
      isSynthetic: true
    });

    const analystToken = tokenService.signAccessToken({ userId: 'u-analyst', role: 'analyst' });
    const foundStatus = await request(app)
      .get(`/api/ingestion/events/${res.body.data.eventId}`)
      .set('Authorization', `Bearer ${analystToken}`);
    assert.equal(foundStatus.status, 200);
    assert.equal(foundStatus.body.data.status, 'completed');
  });

  it('returns 503 when Kafka broker publish fails rather than falsely confirming ingestion', async () => {
    const { app } = makeApp({ failSend: true });
    const providerToken = tokenService.signAccessToken({
      userId: 'u-tp',
      role: 'training_provider'
    });

    const res = await request(app)
      .post('/api/ingestion/requests')
      .set('Authorization', `Bearer ${providerToken}`)
      .send({
        datasetType: 'training_capacity',
        fileReference: 'pilot:training_capacity',
        isSynthetic: true
      });

    assert.equal(res.status, 503);
    assert.equal(res.body.error.code, 'KAFKA_PUBLISH_FAILED');
  });

  it('reports Kafka connectivity on GET /api/ingestion/health cleanly', async () => {
    const { app: healthyApp } = makeApp();
    const okRes = await request(healthyApp).get('/api/ingestion/health');
    assert.equal(okRes.status, 200);
    assert.equal(okRes.body.dependencies.kafka.status, 'up');

    const { app: downApp } = makeApp({
      probeKafka: async () => ({ status: 'unreachable', reason: 'ECONNREFUSED' })
    });
    const downRes = await request(downApp).get('/api/ingestion/health');
    assert.equal(downRes.status, 503);
    assert.equal(downRes.body.dependencies.kafka.status, 'unreachable');
  });
});
