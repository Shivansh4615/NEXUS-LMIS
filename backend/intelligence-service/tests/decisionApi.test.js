import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { addMonths } from '../src/intelligence/timeSeriesPrep.js';

function buildSampleInputs() {
  const rawRows = Array.from({ length: 18 }, (_, i) => ({
    districtId: 'PB-LDH',
    sectorId: 'SEC-MFG',
    tradeId: 'TRD-CNC',
    reportingPeriod: addMonths('2025-01', i),
    value: 60 + i * 3,
    availableJobSeekersCount: 40,
    certifiedCandidatesCount: 95,
    employedWorkersCount: 220,
    trainingSeatsCount: 50,
    enrolledCandidatesCount: 45,
    isSynthetic: true,
    sourceType: 'synthetic_demo'
  }));
  return {
    seriesGroups: [
      {
        key: 'PB-LDH|SEC-MFG|TRD-CNC',
        districtId: 'PB-LDH',
        district: 'Ludhiana',
        stateId: 'PB',
        state: 'Punjab',
        lgdCode: null,
        lgdVerified: false,
        sectorId: 'SEC-MFG',
        sectorName: 'Manufacturing',
        tradeId: 'TRD-CNC',
        tradeName: 'CNC Operator',
        ncoCode: null,
        ncoVerified: false,
        nsqfLevel: null,
        nsqfVerified: false,
        rawRows,
        latestHistoricalRow: rawRows[rawRows.length - 1],
        latestSupply: {
          reportingPeriod: '2026-06',
          availableJobSeekers: 40,
          certifiedCandidates: 95,
          trainingGraduates: 38,
          activelySeeking: 30,
          employedWorkers: 220
        },
        latestCapacity: {
          reportingPeriod: '2026-06',
          trainingSeatsAvailable: 50,
          trainingEnrolled: 45,
          trainingCompleted: 36,
          trainingPlacements: 27
        }
      }
    ],
    totalSeriesAvailable: 1,
    truncated: false
  };
}

describe('Day 9 Intelligence Service Decision API', () => {
  it('serves all internal forecast, gap, shortage, oversupply, alert, and recommendation endpoints', async () => {
    const app = createApp({
      forecastRepository: {
        loadAnalysisInputs: async () => buildSampleInputs()
      }
    });

    const models = await request(app).get('/internal/forecasts/models');
    assert.equal(models.status, 200);
    assert.equal(models.body.data.architecture, 'node-statistical-baselines');
    assert.equal(models.body.data.models.length, 5);

    const fc = await request(app)
      .get('/internal/forecasts/demand?districtId=PB-LDH&horizonMonths=6')
      .set('x-correlation-id', 'cid-test-1');
    assert.equal(fc.status, 200);
    assert.equal(fc.headers['x-correlation-id'], 'cid-test-1');
    assert.equal(fc.body.data.items[0].predictions.length, 6);
    assert.equal(fc.body.data.items[0].trainingEndPeriod, '2026-06');

    const fcAlias = await request(app).get('/internal/forecasts?horizonMonths=3');
    assert.equal(fcAlias.status, 200);
    assert.equal(fcAlias.body.data.items[0].predictions.length, 3);

    const gaps = await request(app).get('/internal/analytics/gaps?basis=forecast&horizonMonths=3');
    assert.equal(gaps.status, 200);
    assert.equal(gaps.body.data.summary.basis, 'forecast');
    assert.equal(gaps.body.data.items[0].supplyScenario, 'constant-supply-assumption');
    assert.equal(gaps.body.data.items[0].lgdCode, null);

    const shortages = await request(app).get('/internal/analytics/shortages');
    assert.equal(shortages.status, 200);
    assert.equal(shortages.body.data.items.length, 1);

    const oversupply = await request(app).get('/internal/analytics/oversupply');
    assert.equal(oversupply.status, 200);
    assert.equal(oversupply.body.data.items.length, 0);

    const alerts = await request(app).get('/internal/alerts?alertType=SKILL_SHORTAGE');
    assert.equal(alerts.status, 200);
    assert.ok(alerts.body.data.items.length >= 1);

    const recs = await request(app).get('/internal/recommendations?proposedAction=EXPAND_TRAINING_CAPACITY');
    assert.equal(recs.status, 200);
    assert.equal(recs.body.data.items[0].advisoryOnly, true);
    assert.ok(recs.body.data.items[0].estimatedAdditionalSeats > 0);
  });

  it('rejects invalid query parameters with 400 and handles empty DB and upstream errors cleanly', async () => {
    const emptyApp = createApp({
      forecastRepository: {
        loadAnalysisInputs: async () => ({ seriesGroups: [], totalSeriesAvailable: 0, truncated: false })
      }
    });

    const badHorizon = await request(emptyApp).get('/internal/forecasts/demand?horizonMonths=12');
    assert.equal(badHorizon.status, 400);

    const badRange = await request(emptyApp).get('/internal/forecasts/demand?fromPeriod=2026-06&toPeriod=2025-01');
    assert.equal(badRange.status, 400);

    const emptyRes = await request(emptyApp).get('/internal/analytics/gaps');
    assert.equal(emptyRes.status, 200);
    assert.equal(emptyRes.body.data.items.length, 0);

    const failingApp = createApp({
      forecastRepository: {
        loadAnalysisInputs: async () => {
          throw new Error('simulated mongo outage');
        }
      }
    });
    const errRes = await request(failingApp).get('/internal/alerts');
    assert.equal(errRes.status, 500);
  });

  it('prevents silently subtracting prior-period skilled_candidates supply from newer demand records', async () => {
    const sample = buildSampleInputs();
    // Simulate new 2026-07 demand row (vac=999, seek=10) while skilled_candidates lags at 2026-06 (seek=8)
    const rowJul = {
      ...sample.seriesGroups[0].rawRows[0],
      reportingPeriod: '2026-07',
      value: 999,
      availableJobSeekersCount: 10
    };
    sample.seriesGroups[0].rawRows.push(rowJul);
    sample.seriesGroups[0].latestHistoricalRow = rowJul;
    sample.seriesGroups[0].latestSupply.reportingPeriod = '2026-06';
    sample.seriesGroups[0].latestSupply.availableJobSeekers = 8;

    const appAligned = createApp({
      forecastRepository: { loadAnalysisInputs: async () => sample }
    });
    const resAligned = await request(appAligned).get('/internal/analytics/gaps?basis=observed');
    assert.equal(resAligned.status, 200);
    const gapAligned = resAligned.body.data.items[0];
    assert.equal(gapAligned.demandVacancies, 999);
    assert.equal(gapAligned.comparableAvailableSupply, 10);
    assert.equal(gapAligned.absoluteGap, 989);
    assert.equal(gapAligned.supplyScenario, 'observed');
    assert.equal(gapAligned.measurementCompatibility.periodAligned, true);
    assert.equal(gapAligned.supportingMetrics.supplySource, 'historical_demand_snapshot');

    // Now omit same-period supply on the 2026-07 row -> MUST label prior-period fallback explicitly
    const fallbackSample = structuredClone(sample);
    fallbackSample.seriesGroups[0].latestHistoricalRow.availableJobSeekersCount = undefined;
    const appFallback = createApp({
      forecastRepository: { loadAnalysisInputs: async () => fallbackSample }
    });
    const resFallback = await request(appFallback).get('/internal/analytics/gaps?basis=observed');
    assert.equal(resFallback.status, 200);
    const gapFallback = resFallback.body.data.items[0];
    assert.equal(gapFallback.comparableAvailableSupply, 8);
    assert.equal(gapFallback.absoluteGap, 991);
    assert.equal(gapFallback.supplyScenario, 'prior-period-constant-supply-assumption');
    assert.equal(gapFallback.measurementCompatibility.periodAligned, false);
    assert.equal(gapFallback.supportingMetrics.supplySource, 'skilled_candidates_prior_period');

    // Verify supplyScenario & supplySource propagate into alerts and recommendations (never disguised as observed)
    const alertRes = await request(appFallback).get('/internal/alerts?alertType=SKILL_SHORTAGE');
    assert.equal(alertRes.status, 200);
    assert.equal(alertRes.body.data.items[0].supplyScenario, 'prior-period-constant-supply-assumption');
    assert.equal(alertRes.body.data.items[0].supplySource, 'skilled_candidates_prior_period');

    const recRes = await request(appFallback).get('/internal/recommendations');
    assert.equal(recRes.status, 200);
    assert.equal(recRes.body.data.items[0].supplyScenario, 'prior-period-constant-supply-assumption');
    assert.equal(recRes.body.data.items[0].supplySource, 'skilled_candidates_prior_period');
    assert.ok(recRes.body.data.items[0].assumptions.some((a) => a.includes('prior-period-constant-supply-assumption')));

    // Genuine zero supply on same-period row MUST NOT fall back to prior-period skilled_candidates (8)
    const zeroSample = structuredClone(sample);
    zeroSample.seriesGroups[0].latestHistoricalRow.availableJobSeekersCount = 0;
    const appZero = createApp({
      forecastRepository: { loadAnalysisInputs: async () => zeroSample }
    });
    const resZero = await request(appZero).get('/internal/analytics/gaps?basis=observed');
    assert.equal(resZero.status, 200);
    const gapZero = resZero.body.data.items[0];
    assert.equal(gapZero.comparableAvailableSupply, 0);
    assert.equal(gapZero.absoluteGap, 999);
    assert.equal(gapZero.supplyScenario, 'observed');
    assert.equal(gapZero.supportingMetrics.supplySource, 'historical_demand_snapshot');
    assert.equal(gapZero.demandToSupplyRatio, null);

    // Future skilled_candidates period (2026-08 > demandPeriod 2026-07) MUST NEVER be used as prior-period fallback
    const futureSample = structuredClone(fallbackSample);
    futureSample.seriesGroups[0].latestSupply.reportingPeriod = '2026-08';
    const appFuture = createApp({
      forecastRepository: { loadAnalysisInputs: async () => futureSample }
    });
    const resFuture = await request(appFuture).get('/internal/analytics/gaps?basis=observed');
    assert.equal(resFuture.status, 200);
    const gapFuture = resFuture.body.data.items[0];
    assert.equal(gapFuture.status, 'insufficient_data');
    assert.equal(gapFuture.comparableAvailableSupply, null);
    assert.equal(gapFuture.supportingMetrics.supplySource, 'unavailable');
  });

  it('serves read-only /internal/data-sources summary cleanly', async () => {
    const app = createApp({
      forecastRepository: {
        loadAnalysisInputs: async () => buildSampleInputs(),
        getDataSourcesSummary: async () => ({
          datasets: [{ datasetId: 'historical_demand', label: 'Historical Demand', recordCount: 3240 }],
          coverage: { states: ['Delhi', 'Haryana', 'Punjab'], districtsTotal: 12, tradesTotal: 15 },
          classificationVerification: { lgd: { verified: 0, total: 12 }, nco: { verified: 0, total: 15 }, nsqf: { verified: 0, total: 15 } },
          dataQualityScore: null
        })
      }
    });
    const res = await request(app).get('/internal/data-sources');
    assert.equal(res.status, 200);
    assert.equal(res.body.data.datasets[0].recordCount, 3240);
    assert.equal(res.body.data.dataQualityScore, null);
  });
});
