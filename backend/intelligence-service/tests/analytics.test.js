import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { AnalyticsRepository } from '../src/repositories/analyticsRepository.js';

function createFakeMongoDb({ fail = false, empty = false } = {}) {
  if (fail) {
    return {
      collection() {
        return {
          aggregate: () => ({ toArray: async () => { throw new Error('DB_UNAVAILABLE'); } }),
          find: () => ({ sort: () => ({ skip: () => ({ limit: () => ({ toArray: async () => { throw new Error('DB_UNAVAILABLE'); } }) }), toArray: async () => { throw new Error('DB_UNAVAILABLE'); } }) }),
          findOne: async () => { throw new Error('DB_UNAVAILABLE'); },
          countDocuments: async () => { throw new Error('DB_UNAVAILABLE'); }
        };
      }
    };
  }

  const data = empty
    ? {
        districts: [],
        sectors: [],
        trades: [],
        training_centres: [],
        job_postings: [],
        training_capacity: [],
        skilled_candidates: [],
        historical_demand: []
      }
    : {
        districts: [
          {
            districtId: 'DIST-PB-LDH',
            district: 'Ludhiana',
            stateId: 'ST-PB',
            state: 'Punjab',
            lgdCode: null,
            lgdVerified: false,
            verificationStatus: 'unverified'
          }
        ],
        sectors: [
          {
            sectorId: 'SEC-MFG',
            name: 'Manufacturing',
            description: 'Industrial manufacturing',
            parentSectorId: null,
            verificationStatus: 'verified'
          }
        ],
        trades: [
          {
            tradeId: 'TRD-CNC',
            tradeName: 'CNC Operator',
            sectorId: 'SEC-MFG',
            relatedSkills: ['CNC'],
            ncoCode: null,
            ncoVerified: false,
            nsqfLevel: null,
            nsqfVerified: false,
            verificationStatus: 'unverified'
          }
        ],
        training_centres: [{ trainingCentreId: 'CTR-1', districtId: 'DIST-PB-LDH' }],
        job_postings: [
          {
            districtId: 'DIST-PB-LDH',
            sectorId: 'SEC-MFG',
            tradeId: 'TRD-CNC',
            vacancyCount: 150,
            isSynthetic: true,
            sourceType: 'synthetic_demo'
          }
        ],
        training_capacity: [
          {
            districtId: 'DIST-PB-LDH',
            sectorId: 'SEC-MFG',
            tradeId: 'TRD-CNC',
            availableSeats: 100,
            enrolledCandidates: 80,
            completedCandidates: 70,
            placementCount: 55,
            isSynthetic: true,
            sourceType: 'synthetic_demo'
          }
        ],
        skilled_candidates: [
          {
            districtId: 'DIST-PB-LDH',
            sectorId: 'SEC-MFG',
            tradeId: 'TRD-CNC',
            certifiedCandidatesCount: 65,
            trainingGraduatesCount: 70,
            availableJobSeekersCount: 40,
            activelySeekingCount: 25,
            employedWorkersCount: 30,
            isSynthetic: true,
            sourceType: 'synthetic_demo'
          }
        ],
        historical_demand: [
          {
            reportingPeriod: '2026-01',
            districtId: 'DIST-PB-LDH',
            sectorId: 'SEC-MFG',
            tradeId: 'TRD-CNC',
            jobVacanciesCount: 150,
            trainingSeatsCount: 100,
            enrolledCandidatesCount: 80,
            certifiedCandidatesCount: 65,
            availableJobSeekersCount: 40,
            employedWorkersCount: 30,
            isSynthetic: true,
            sourceType: 'synthetic_demo'
          }
        ]
      };

  const makeCursor = (items) => {
    let result = [...items];
    const cursor = {
      sort: () => cursor,
      skip: (n) => {
        result = result.slice(n);
        return cursor;
      },
      limit: (n) => {
        result = result.slice(0, n);
        return cursor;
      },
      toArray: async () => result
    };
    return cursor;
  };

  return {
    collection(name) {
      const rows = data[name] || [];
      return {
        countDocuments: async (query = {}) =>
          rows.filter((r) =>
            Object.entries(query).every(([k, v]) =>
              v && typeof v === 'object' && v.$in ? v.$in.includes(r[k]) : r[k] === v
            )
          ).length,
        find: (query = {}) =>
          makeCursor(
            rows.filter((r) =>
              Object.entries(query).every(([k, v]) =>
                v && typeof v === 'object' && v.$in ? v.$in.includes(r[k]) : r[k] === v
              )
            )
          ),
        findOne: async (query = {}) =>
          rows.find((r) => Object.entries(query).every(([k, v]) => r[k] === v)) || null,
        aggregate: (pipeline = []) => ({
          toArray: async () => {
            if (name === 'districts') {
              const states = new Set(rows.map((r) => r.stateId));
              return states.size > 0 ? [{ count: states.size }] : [];
            }
            if (name === 'historical_demand') {
              return rows.map((r) => ({
                reportingPeriod: r.reportingPeriod,
                jobDemandVacancies: r.jobVacanciesCount,
                trainingSeatsAvailable: r.trainingSeatsCount,
                trainingEnrolled: r.enrolledCandidatesCount,
                certifiedCandidates: r.certifiedCandidatesCount,
                availableJobSeekers: r.availableJobSeekersCount,
                employedWorkers: r.employedWorkersCount
              }));
            }
            if (rows.length === 0) return [];
            const groupStage = pipeline.find((s) => s.$group)?.$group || {};
            const keyField =
              typeof groupStage._id === 'string' && groupStage._id.startsWith('$')
                ? groupStage._id.slice(1)
                : null;
            const idVal = keyField ? rows[0][keyField] : null;
            if (name === 'job_postings') {
              return [
                {
                  _id: idVal,
                  jobDemandVacancies: 150,
                  jobPostingRecords: 1,
                  hasSynthetic: true,
                  sourceTypes: ['synthetic_demo']
                }
              ];
            }
            if (name === 'training_capacity') {
              return [
                {
                  _id: idVal,
                  trainingSeatsAvailable: 100,
                  trainingEnrolled: 80,
                  trainingCompleted: 70,
                  trainingPlacements: 55,
                  hasSynthetic: true,
                  sourceTypes: ['synthetic_demo']
                }
              ];
            }
            if (name === 'skilled_candidates') {
              return [
                {
                  _id: idVal,
                  certifiedCandidates: 65,
                  trainingGraduates: 70,
                  availableJobSeekers: 40,
                  activelySeeking: 25,
                  employedWorkers: 30,
                  hasSynthetic: true,
                  sourceTypes: ['synthetic_demo']
                }
              ];
            }
            return [];
          }
        })
      };
    }
  };
}

describe('Day 8 Intelligence Service Aggregation APIs', () => {
  const app = createApp({
    analyticsRepository: new AnalyticsRepository(async () => createFakeMongoDb())
  });

  it('GET /internal/overview returns strictly separated demand, capacity, candidate, and provenance fields', async () => {
    const res = await request(app)
      .get('/internal/overview?fromPeriod=2026-01&toPeriod=2026-06')
      .set('x-correlation-id', 'cid-123');

    assert.equal(res.status, 200);
    assert.equal(res.headers['x-correlation-id'], 'cid-123');
    assert.ok(res.headers['x-query-duration-ms']);

    const m = res.body.data.metrics;
    assert.equal(m.jobDemandVacancies, 150);
    assert.equal(m.trainingSeatsAvailable, 100);
    assert.equal(m.certifiedCandidates, 65);
    assert.equal(m.trainingGraduates, 70);
    assert.equal(m.availableJobSeekers, 40);
    assert.equal(m.activelySeeking, 25);
    assert.equal(m.employedWorkers, 30);
    assert.equal(res.body.data.dataProvenance.containsSyntheticData, true);
    assert.equal(res.body.data.dataProvenance.isSyntheticOnly, true);
  });

  it('serves geography, state districts, district/sector/trade details without fabricating LGD/NCO/NSQF', async () => {
    const geo = await request(app).get('/internal/geography');
    assert.equal(geo.status, 200);
    assert.equal(geo.body.data.items[0].stateId, 'ST-PB');

    const stateDists = await request(app).get('/internal/geography/ST-PB/districts?page=1&limit=10');
    assert.equal(stateDists.status, 200);
    assert.equal(stateDists.body.data.items[0].lgdCode, null);
    assert.equal(stateDists.body.data.items[0].lgdVerified, false);

    const dist = await request(app).get('/internal/districts/DIST-PB-LDH');
    assert.equal(dist.status, 200);
    assert.equal(dist.body.data.byTrade[0].ncoCode, null);
    assert.equal(dist.body.data.byTrade[0].nsqfLevel, null);

    const sec = await request(app).get('/internal/sectors/SEC-MFG');
    assert.equal(sec.status, 200);
    assert.equal(sec.body.data.sector.name, 'Manufacturing');

    const trd = await request(app).get('/internal/trades/TRD-CNC');
    assert.equal(trd.status, 200);
    assert.equal(trd.body.data.trade.ncoCode, null);
  });

  it('validates invalid parameters (400), handles missing IDs (404), empty DB, and DB errors (500)', async () => {
    const invalid = await request(app).get('/internal/overview?fromPeriod=2026-09&toPeriod=2026-01');
    assert.equal(invalid.status, 400);

    const notFound = await request(app).get('/internal/districts/NO-SUCH-DIST');
    assert.equal(notFound.status, 404);

    const emptyApp = createApp({
      analyticsRepository: new AnalyticsRepository(async () => createFakeMongoDb({ empty: true }))
    });
    const emptyRes = await request(emptyApp).get('/internal/overview');
    assert.equal(emptyRes.status, 200);
    assert.equal(emptyRes.body.data.metrics.jobDemandVacancies, 0);

    const errApp = createApp({
      analyticsRepository: new AnalyticsRepository(async () => createFakeMongoDb({ fail: true }))
    });
    const errRes = await request(errApp).get('/internal/overview');
    assert.equal(errRes.status, 500);
  });
});
