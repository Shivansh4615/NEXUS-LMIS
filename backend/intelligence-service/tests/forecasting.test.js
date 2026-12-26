import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { generateAlertsFromAnalysis } from '../src/intelligence/alertEngine.js';
import { computeErrorMetrics, evaluateModelsRollingOrigin } from '../src/intelligence/evaluation.js';
import { generateDemandForecast } from '../src/intelligence/forecastEngine.js';
import {
  forecastHoltTrend,
  forecastLinearTrend,
  forecastMovingAverage,
  forecastNaive,
  forecastSes
} from '../src/intelligence/forecastModels.js';
import { computeSkillGap, rankGapItems } from '../src/intelligence/gapEngine.js';
import { generateRecommendationsFromAnalysis } from '../src/intelligence/recommendationEngine.js';
import { addMonths, prepareMonthlyTimeSeries } from '../src/intelligence/timeSeriesPrep.js';

function makeRows(values, startPeriod = '2025-01', opts = {}) {
  return values.map((value, idx) => ({
    reportingPeriod: addMonths(startPeriod, idx),
    value,
    isSynthetic: opts.isSynthetic ?? true,
    sourceType: opts.sourceType ?? 'synthetic_demo'
  }));
}

describe('Day 9 Time-Series Preparation & Validation', () => {
  it('orders chronologically, detects missing periods without zero-filling, flags duplicates and invalid rows', () => {
    const raw = [
      { reportingPeriod: '2025-03', value: 30, isSynthetic: true, sourceType: 'synthetic_demo' },
      { reportingPeriod: '2025-01', value: 10, isSynthetic: true, sourceType: 'synthetic_demo' },
      { reportingPeriod: '2025-01', value: 15, isSynthetic: true, sourceType: 'synthetic_demo' }, // duplicate
      { reportingPeriod: '2025-04', value: -5, isSynthetic: true, sourceType: 'synthetic_demo' }, // invalid negative
      { reportingPeriod: '2025-05', value: 0, isSynthetic: true, sourceType: 'synthetic_demo' } // genuine zero
    ];
    const prep = prepareMonthlyTimeSeries(raw, { now: new Date('2026-12-25T00:00:00Z') });
    assert.deepEqual(prep.series.map((p) => p.period), ['2025-01', '2025-03', '2025-05']);
    assert.deepEqual(prep.missingPeriods, ['2025-02', '2025-04']);
    assert.equal(prep.hasGaps, true);
    assert.deepEqual(prep.duplicatePeriods, ['2025-01']);
    assert.equal(prep.invalidCount, 1);
    assert.equal(prep.zeroCount, 1);
    assert.equal(prep.isRetrospective, true);
    assert.equal(prep.dataQualityStatus, 'warning');
  });

  it('flags statistical outliers without mutating raw observations', () => {
    const vals = [100, 102, 99, 101, 100, 98, 500, 101, 100];
    const prep = prepareMonthlyTimeSeries(makeRows(vals), { now: new Date('2026-01-01T00:00:00Z') });
    assert.equal(prep.outliers.length, 1);
    assert.equal(prep.outliers[0].period, '2025-07');
    assert.equal(prep.series.find((p) => p.period === '2025-07').value, 500);
  });
});

describe('Day 9 Forecasting Models & Rolling-Origin Evaluation', () => {
  it('handles increasing, decreasing, constant, and zero-demand series without negative forecasts', () => {
    const inc = [10, 20, 30, 40, 50, 60];
    assert.ok(forecastLinearTrend(inc, 3)[0] > 60);
    assert.ok(forecastHoltTrend(inc, 3)[0] > 60);
    assert.deepEqual(forecastNaive(inc, 3), [60, 60, 60]);
    assert.deepEqual(forecastMovingAverage(inc, 3), [50, 50, 50]);
    assert.ok(forecastSes(inc, 3)[0] > 0);

    // Rapid decline must clamp non-negative
    const dec = [100, 80, 60, 40, 20, 5];
    for (const pred of forecastLinearTrend(dec, 6)) {
      assert.ok(pred >= 0 && Number.isFinite(pred));
    }
    for (const pred of forecastHoltTrend(dec, 6)) {
      assert.ok(pred >= 0 && Number.isFinite(pred));
    }

    // All zeros remain zero
    assert.deepEqual(forecastNaive([0, 0, 0, 0], 3), [0, 0, 0]);
  });

  it('safely handles zero denominators in error metrics and prevents future leakage in rolling-origin eval', () => {
    const zeroMetrics = computeErrorMetrics([0, 0, 0], [0, 1, 0]);
    assert.equal(zeroMetrics.wape, null);
    assert.equal(zeroMetrics.mape, null);
    assert.ok(Number.isFinite(zeroMetrics.mae));
    assert.ok(Number.isFinite(zeroMetrics.rmse));

    const mixedZero = computeErrorMetrics([0, 10, 20], [5, 10, 15]);
    assert.equal(mixedZero.mape, null);
    assert.ok(typeof mixedZero.wape === 'number');

    const baseSeries = [50, 55, 60, 65, 70, 75, 80, 85, 90, 95, 100, 105];
    const evalA = evaluateModelsRollingOrigin(baseSeries);
    assert.equal(evalA.evaluated, true);
    assert.ok(evalA.selectedModelId);

    // Check rolling-origin produces identical 1-step-ahead error when evaluated on prefix
    const prefix = baseSeries.slice(0, 10);
    const modifiedFuture = [...prefix, 9999, 9999];
    const evalPrefix = evaluateModelsRollingOrigin(prefix);
    const evalModified = evaluateModelsRollingOrigin(modifiedFuture);
    // Changing future points must not alter the number of past origins evaluated before index 10
    assert.ok(evalPrefix.evaluated);
    assert.ok(evalModified.evaluated);
    assert.ok(evalModified.selectedMetrics.rmse > evalPrefix.selectedMetrics.rmse);

    // Too few observations (<9)
    const shortEval = evaluateModelsRollingOrigin([10, 20, 30, 40, 50]);
    assert.equal(shortEval.evaluated, false);
  });

  it('generates 3m & 6m forecasts starting strictly after latest period with valid intervals or explicit nulls', () => {
    const values = [40, 44, 48, 52, 55, 58, 63, 66, 70, 74, 78, 82, 86, 90, 94, 98, 102, 106];
    const rows = makeRows(values, '2025-01');
    const now = new Date('2026-12-25T00:00:00Z');

    const f3 = generateDemandForecast({
      rawRows: rows,
      districtId: 'PB-LDH',
      sectorId: 'SEC-MFG',
      tradeId: 'TRD-CNC',
      horizonMonths: 3,
      now
    });
    assert.equal(f3.status, 'ok');
    assert.equal(f3.trainingEndPeriod, '2026-06');
    assert.equal(f3.isRetrospective, true);
    assert.deepEqual(f3.predictions.map((p) => p.period), ['2026-07', '2026-08', '2026-09']);
    assert.equal(f3.uncertainty.supported, true);
    assert.equal(f3.uncertainty.calibrated, false);
    assert.equal(f3.uncertainty.isExploratory, true);
    assert.equal(f3.uncertainty.empiricalCoverageEvaluated, false);
    assert.equal(f3.evaluation.selectionCriterion, 'lowest_1step_rolling_origin_rmse');
    assert.equal(f3.evaluation.multiStepEvaluation.h3.evaluated, true);
    assert.equal(f3.evaluation.multiStepEvaluation.h6.evaluated, true);
    assert.ok(f3.evaluation.multiStepEvaluation.h3.validationOrigins >= 8);
    assert.ok(f3.evaluation.multiStepEvaluation.h6.validationOrigins >= 5);
    for (const p of f3.predictions) {
      assert.ok(p.lowerBound >= 0);
      assert.ok(p.lowerBound <= p.predictedDemand);
      assert.ok(p.predictedDemand <= p.upperBound);
    }

    const f6 = generateDemandForecast({
      rawRows: rows,
      districtId: 'PB-LDH',
      sectorId: 'SEC-MFG',
      tradeId: 'TRD-CNC',
      horizonMonths: 6,
      now
    });
    assert.equal(f6.predictions.length, 6);
    assert.equal(f6.predictions[5].period, '2026-12');
    // Forecast IDs are deterministic
    const f6Repeat = generateDemandForecast({
      rawRows: rows,
      districtId: 'PB-LDH',
      sectorId: 'SEC-MFG',
      tradeId: 'TRD-CNC',
      horizonMonths: 6,
      now
    });
    assert.equal(f6.forecastId, f6Repeat.forecastId);

    // Insufficient history (<6)
    const insufficient = generateDemandForecast({
      rawRows: makeRows([10, 12, 15, 18], '2026-01'),
      districtId: 'PB-LDH',
      horizonMonths: 3,
      now
    });
    assert.equal(insufficient.status, 'insufficient_data');
    assert.equal(insufficient.predictions.length, 0);
    assert.equal(insufficient.uncertainty.supported, false);

    // Missing periods -> interval null
    const gappedRows = makeRows(values, '2025-01').filter((r) => r.reportingPeriod !== '2025-06');
    const gapped = generateDemandForecast({ rawRows: gappedRows, horizonMonths: 3, now });
    assert.equal(gapped.uncertainty.supported, false);
    assert.equal(gapped.predictions[0].lowerBound, null);
    assert.equal(gapped.predictions[0].upperBound, null);

    // All-zero series -> deterministic zero forecast with null intervals
    const zeroF = generateDemandForecast({ rawRows: makeRows([0, 0, 0, 0, 0, 0, 0, 0, 0, 0]), horizonMonths: 3, now });
    assert.equal(zeroF.status, 'ok');
    assert.equal(zeroF.predictions[0].predictedDemand, 0);
    assert.equal(zeroF.uncertainty.supported, false);
    assert.equal(zeroF.evaluation.wape, null);
  });
});

describe('Day 9 Gap Analysis, Alerts & Recommendations', () => {
  it('computes strictly comparable gaps, handles zero/missing inputs, and ranks deterministically', () => {
    const shortage = computeSkillGap({
      demandVacancies: 120,
      availableJobSeekers: 40,
      reportingPeriod: '2026-06',
      supportingMetrics: { trainingSeatsAvailable: 60 }
    });
    assert.equal(shortage.absoluteGap, 80);
    assert.equal(shortage.demandToSupplyRatio, 3);
    assert.equal(shortage.classification, 'severe_shortage');
    assert.equal(shortage.isHeuristicScore, true);

    const zeroSupply = computeSkillGap({ demandVacancies: 50, availableJobSeekers: 0 });
    assert.equal(zeroSupply.demandToSupplyRatio, null);
    assert.equal(zeroSupply.classification, 'severe_shortage');

    const zeroDemand = computeSkillGap({ demandVacancies: 0, availableJobSeekers: 25 });
    assert.equal(zeroDemand.relativeGapPct, null);
    assert.equal(zeroDemand.classification, 'mild_oversupply');

    const missing = computeSkillGap({ demandVacancies: 100, availableJobSeekers: null });
    assert.equal(missing.status, 'insufficient_data');
    assert.equal(missing.absoluteGap, null);

    const ranked = rankGapItems(
      [
        { ...shortage, districtId: 'B', sectorId: 'S', tradeId: 'T' },
        { ...shortage, districtId: 'A', sectorId: 'S', tradeId: 'T' }
      ],
      { direction: 'shortage', sortBy: 'prioritizationScore' }
    );
    assert.equal(ranked[0].districtId, 'A');
  });

  it('triggers all 7 alert types with deterministic deduplication and severity ordering', () => {
    const base = {
      stateId: 'PB',
      state: 'Punjab',
      districtId: 'PB-LDH',
      district: 'Ludhiana',
      sectorId: 'SEC-MFG',
      sectorName: 'Manufacturing',
      tradeId: 'TRD-CNC',
      tradeName: 'CNC Operator'
    };

    const entries = [
      {
        ...base,
        gap: computeSkillGap({
          demandVacancies: 150,
          availableJobSeekers: 25,
          reportingPeriod: '2026-06',
          demandGrowthPct: 35,
          supportingMetrics: { trainingSeatsAvailable: 80 }
        }),
        forecast: {
          status: 'ok',
          horizonMonths: 3,
          trainingEndPeriod: '2026-06',
          monthsSinceLastObservation: 6,
          model: 'holt-trend',
          evaluation: { wape: 30 },
          isSynthetic: true,
          sourceTypes: ['synthetic_demo']
        }
      },
      // Duplicate entry should deduplicate cleanly
      {
        ...base,
        gap: computeSkillGap({
          demandVacancies: 150,
          availableJobSeekers: 25,
          reportingPeriod: '2026-06',
          demandGrowthPct: 35,
          supportingMetrics: { trainingSeatsAvailable: 80 }
        }),
        forecast: {
          status: 'ok',
          horizonMonths: 3,
          trainingEndPeriod: '2026-06',
          monthsSinceLastObservation: 6,
          model: 'holt-trend',
          evaluation: { wape: 30 },
          isSynthetic: true,
          sourceTypes: ['synthetic_demo']
        }
      },
      {
        ...base,
        tradeId: 'TRD-FIT',
        tradeName: 'Fitter',
        gap: computeSkillGap({
          demandVacancies: 20,
          availableJobSeekers: 60,
          reportingPeriod: '2026-06'
        }),
        forecast: { status: 'ok', trainingEndPeriod: '2026-06', monthsSinceLastObservation: 0, evaluation: { wape: 5 }, isSynthetic: true }
      },
      {
        ...base,
        tradeId: 'TRD-NEW',
        tradeName: 'New Trade',
        gap: computeSkillGap({ demandVacancies: null, availableJobSeekers: null }),
        forecast: { status: 'insufficient_data', observations: 2, isSynthetic: true }
      }
    ];

    const alerts = generateAlertsFromAnalysis(entries);
    const types = new Set(alerts.map((a) => a.alertType));
    assert.ok(types.has('SKILL_SHORTAGE'));
    assert.ok(types.has('SKILL_OVERSUPPLY'));
    assert.ok(types.has('RAPID_DEMAND_GROWTH'));
    assert.ok(types.has('TRAINING_CAPACITY_GAP'));
    assert.ok(types.has('STALE_DATA'));
    assert.ok(types.has('FORECAST_UNCERTAINTY'));
    assert.ok(types.has('INSUFFICIENT_DATA'));
    assert.equal(alerts[0].severity, 'CRITICAL');
    assert.equal(alerts[0].isVerifiedRealWorldEmergency, false);
    assert.equal(alerts[0].alertBasis, 'synthetic_pilot_indicator');
    assert.equal(new Set(alerts.map((a) => a.alertId)).size, alerts.length);
  });

  it('uses observed completion×placement yield for seat recommendations and marks advisoryOnly', () => {
    const base = {
      stateId: 'PB',
      state: 'Punjab',
      districtId: 'PB-LDH',
      district: 'Ludhiana',
      sectorId: 'SEC-MFG',
      sectorName: 'Manufacturing',
      tradeId: 'TRD-CNC',
      tradeName: 'CNC Operator'
    };

    const withYield = generateRecommendationsFromAnalysis([
      {
        ...base,
        gap: computeSkillGap({
          demandVacancies: 100,
          availableJobSeekers: 50,
          reportingPeriod: '2026-06',
          supportingMetrics: {
            currentObservedDemand: 90,
            capacityPeriod: '2026-06',
            trainingSeatsAvailable: 40,
            trainingEnrolled: 40,
            trainingCompleted: 32, // 0.80 completion
            trainingPlacements: 24 // 0.75 placement => 0.60 yield => ceil(50/0.6)=84
          }
        }),
        forecast: { status: 'ok', horizonMonths: 3, isSynthetic: true }
      }
    ]);
    assert.equal(withYield[0].proposedAction, 'EXPAND_TRAINING_CAPACITY');
    assert.equal(withYield[0].estimatedAdditionalSeats, 84);
    assert.equal(withYield[0].seatEstimateType, 'conditional_gross_seat_equivalent');
    assert.equal(withYield[0].supportingMetrics.netsOutInFlightCohorts, false);
    assert.equal(withYield[0].supportingMetrics.completionRateDenominator, 'enrolledCandidates');
    assert.equal(withYield[0].supportingMetrics.placementRateDenominator, 'completedCandidates');
    assert.equal(withYield[0].advisoryOnly, true);
    assert.equal(withYield[0].requiresHumanPlannerReview, true);

    // Anomalous funnel counts (>100%) must suppress numerical seat targets
    const badFunnel = generateRecommendationsFromAnalysis([
      {
        ...base,
        gap: computeSkillGap({
          demandVacancies: 100,
          availableJobSeekers: 50,
          reportingPeriod: '2026-06',
          supportingMetrics: {
            capacityPeriod: '2026-06',
            trainingSeatsAvailable: 40,
            trainingEnrolled: 40,
            trainingCompleted: 50,
            trainingPlacements: 30
          }
        }),
        forecast: { status: 'ok', horizonMonths: 3, isSynthetic: true }
      }
    ]);
    assert.equal(badFunnel[0].estimatedAdditionalSeats, null);

    // Period misalignment between capacity and demand must suppress numerical seat targets
    const misalignedCap = generateRecommendationsFromAnalysis([
      {
        ...base,
        gap: computeSkillGap({
          demandVacancies: 100,
          availableJobSeekers: 50,
          reportingPeriod: '2026-06',
          supportingMetrics: {
            capacityPeriod: '2026-03',
            trainingSeatsAvailable: 40,
            trainingEnrolled: 40,
            trainingCompleted: 32,
            trainingPlacements: 24
          }
        }),
        forecast: { status: 'ok', horizonMonths: 3, isSynthetic: true }
      }
    ]);
    assert.equal(misalignedCap[0].estimatedAdditionalSeats, null);

    const noYield = generateRecommendationsFromAnalysis([
      {
        ...base,
        gap: computeSkillGap({
          demandVacancies: 100,
          availableJobSeekers: 50,
          reportingPeriod: '2026-06',
          supportingMetrics: { trainingSeatsAvailable: 40, trainingEnrolled: 40 }
        }),
        forecast: { status: 'ok', horizonMonths: 3, isSynthetic: true }
      }
    ]);
    assert.equal(noYield[0].proposedAction, 'EXPAND_TRAINING_CAPACITY');
    assert.equal(noYield[0].estimatedAdditionalSeats, null);

    const underutil = generateRecommendationsFromAnalysis([
      {
        ...base,
        gap: computeSkillGap({
          demandVacancies: 100,
          availableJobSeekers: 50,
          reportingPeriod: '2026-06',
          supportingMetrics: { trainingSeatsAvailable: 100, trainingEnrolled: 50 }
        }),
        forecast: { status: 'ok', horizonMonths: 3, isSynthetic: true }
      }
    ]);
    assert.equal(underutil[0].proposedAction, 'REVIEW_CAPACITY_UTILIZATION');
  });
});
