import crypto from 'node:crypto';
import { Z_90_INTERVAL, evaluateModelsRollingOrigin } from './evaluation.js';
import { FORECAST_MODEL_VERSION, MODEL_RUNNERS, MODEL_SPECS } from './forecastModels.js';
import { addMonths, prepareMonthlyTimeSeries } from './timeSeriesPrep.js';

export const MIN_OBSERVATIONS_FOR_FORECAST = 6;
export const SUPPORTED_HORIZONS = Object.freeze([3, 6]);

export function buildForecastId({ districtId, sectorId, tradeId, horizonMonths, trainingEndPeriod, model }) {
  const raw = [districtId || 'ALL', sectorId || 'ALL', tradeId || 'ALL', horizonMonths, trainingEndPeriod || 'NONE', model, FORECAST_MODEL_VERSION].join('|');
  return `FC-${crypto.createHash('sha256').update(raw).digest('hex').slice(0, 12).toUpperCase()}`;
}

/**
 * Generates an explainable, non-negative monthly demand forecast strictly after the latest
 * observed reportingPeriod with rolling-origin evaluation and statistically grounded intervals.
 */
export function generateDemandForecast({
  rawRows = [],
  districtId = null,
  stateId = null,
  sectorId = null,
  tradeId = null,
  horizonMonths = 3,
  metric = 'jobDemandVacancies',
  now = new Date()
}) {
  const safeHorizon = SUPPORTED_HORIZONS.includes(Number(horizonMonths)) ? Number(horizonMonths) : 3;
  const prep = prepareMonthlyTimeSeries(rawRows, { now });

  const baseMeta = {
    districtId,
    stateId,
    sectorId,
    tradeId,
    metric,
    modelVersion: FORECAST_MODEL_VERSION,
    horizonMonths: safeHorizon,
    trainingEndPeriod: prep.trainingEndPeriod,
    firstObservedPeriod: prep.firstPeriod,
    observations: prep.observations,
    isRetrospective: prep.isRetrospective,
    monthsSinceLastObservation: prep.monthsSinceLastObservation,
    isSynthetic: prep.isSynthetic,
    sourceTypes: prep.sourceTypes,
    dataQuality: {
      status: prep.dataQualityStatus,
      hasGaps: prep.hasGaps,
      missingPeriods: prep.missingPeriods,
      duplicatePeriods: prep.duplicatePeriods,
      invalidCount: prep.invalidCount,
      zeroCount: prep.zeroCount,
      outliers: prep.outliers
    },
    generatedAt: now.toISOString()
  };

  if (prep.observations < MIN_OBSERVATIONS_FOR_FORECAST) {
    return {
      ...baseMeta,
      status: 'insufficient_data',
      forecastId: buildForecastId({ districtId, sectorId, tradeId, horizonMonths: safeHorizon, trainingEndPeriod: prep.trainingEndPeriod, model: 'none' }),
      model: null,
      selectionReason: `Minimum ${MIN_OBSERVATIONS_FOR_FORECAST} chronological observations required; found ${prep.observations}`,
      predictions: [],
      evaluation: null,
      uncertainty: {
        supported: false,
        intervalMethod: 'unavailable',
        reason: 'Insufficient historical observations for forecasting or interval estimation'
      },
      modelComparisons: [],
      historicalSeries: prep.series
    };
  }

  const values = prep.series.map((p) => p.value);
  let selectedModelId = 'naive';
  let selectionReason = 'Constant or all-zero series; naive baseline selected deterministically';
  let evaluationSummary = null;
  let comparisons = [];
  let baselineMetrics = null;

  if (!prep.isConstant && !prep.isAllZero) {
    const evalResult = evaluateModelsRollingOrigin(values);
    comparisons = evalResult.comparisons;
    baselineMetrics = evalResult.baselineMetrics;
    if (evalResult.evaluated) {
      selectedModelId = evalResult.selectedModelId;
      selectionReason = evalResult.reason;
      evaluationSummary = {
        method: 'chronological_rolling_origin_1step',
        selectionCriterion: evalResult.selectionCriterion,
        validationObservations: evalResult.selectedMetrics.validationObservations,
        validationOrigins: evalResult.selectedMetrics.validationOrigins,
        mae: evalResult.selectedMetrics.mae,
        rmse: evalResult.selectedMetrics.rmse,
        wape: evalResult.selectedMetrics.wape,
        mape: evalResult.selectedMetrics.mape,
        residualStd: evalResult.selectedMetrics.residualStd,
        baselineNaiveRmse: baselineMetrics?.rmse ?? null,
        multiStepEvaluation: evalResult.multiStepEvaluation,
        notes: [
          ...evalResult.selectedMetrics.notes,
          'Model selection uses 1-step-ahead rolling-origin RMSE; multi-step errors (h=3, h=6) are reported separately and may differ.'
        ]
      };
    } else {
      selectedModelId = 'moving-average';
      selectionReason = `${evalResult.reason}; defaulted to conservative moving-average (k=3)`;
      evaluationSummary = {
        method: 'unavailable',
        validationObservations: 0,
        mae: null,
        rmse: null,
        wape: null,
        mape: null,
        residualStd: null,
        baselineNaiveRmse: null,
        notes: [evalResult.reason]
      };
    }
  } else {
    evaluationSummary = {
      method: 'degenerate_constant_series',
      validationObservations: 0,
      mae: 0,
      rmse: 0,
      wape: prep.isAllZero ? null : 0,
      mape: prep.isAllZero ? null : 0,
      residualStd: 0,
      baselineNaiveRmse: 0,
      notes: [prep.isAllZero ? 'All observed values are zero' : 'Series is constant across observed periods']
    };
  }

  // Refit chosen model on full chronological history before generating forward forecasts
  const runner = MODEL_RUNNERS[selectedModelId] || MODEL_RUNNERS.naive;
  const rawForecasts = runner(values, safeHorizon);

  const canComputeIntervals =
    !prep.hasGaps &&
    !prep.isAllZero &&
    evaluationSummary?.validationObservations >= 4 &&
    typeof evaluationSummary?.residualStd === 'number' &&
    Number.isFinite(evaluationSummary.residualStd);

  const uncertainty = canComputeIntervals
    ? {
        supported: true,
        nominalLevel: 0.9,
        calibrated: false,
        isExploratory: true,
        empiricalCoverageEvaluated: false,
        residualSampleSize: evaluationSummary.validationObservations,
        degreesOfFreedom: Math.max(1, evaluationSummary.validationObservations - 1),
        intervalMethod: 'nominal_residual_normal_exploratory',
        description:
          'Exploratory nominal residual-based interval (NOT calibrated 90% coverage): point ± 1.6449 × residualStd × sqrt(h), clamped to ≥ 0. Assumes i.i.d. normal homoscedastic errors and random-walk multi-step variance scaling; empirical coverage has not been verified.'
      }
    : {
        supported: false,
        nominalLevel: null,
        calibrated: false,
        isExploratory: true,
        empiricalCoverageEvaluated: false,
        residualSampleSize: evaluationSummary?.validationObservations ?? 0,
        degreesOfFreedom: null,
        intervalMethod: 'unavailable',
        reason: prep.hasGaps
          ? 'Missing calendar periods detected in series; reliable residual intervals unavailable'
          : prep.isAllZero
          ? 'Degenerate zero-demand series; residual intervals omitted'
          : 'Fewer than 4 out-of-sample rolling-origin validation residuals available'
      };

  const predictions = rawForecasts.map((rawVal, idx) => {
    const h = idx + 1;
    const period = addMonths(prep.trainingEndPeriod, h);
    const point = Math.max(0, Math.round(rawVal));
    if (!canComputeIntervals) {
      return {
        period,
        horizonStep: h,
        predictedDemand: point,
        lowerBound: null,
        upperBound: null
      };
    }
    const margin = Z_90_INTERVAL * evaluationSummary.residualStd * Math.sqrt(h);
    return {
      period,
      horizonStep: h,
      predictedDemand: point,
      lowerBound: Math.max(0, Math.round(rawVal - margin)),
      upperBound: Math.max(point, Math.round(rawVal + margin))
    };
  });

  const modelSpec = MODEL_SPECS.find((m) => m.id === selectedModelId);

  return {
    ...baseMeta,
    status: 'ok',
    forecastId: buildForecastId({
      districtId,
      sectorId,
      tradeId,
      horizonMonths: safeHorizon,
      trainingEndPeriod: prep.trainingEndPeriod,
      model: selectedModelId
    }),
    model: selectedModelId,
    modelName: modelSpec?.name || selectedModelId,
    selectionReason,
    predictions,
    evaluation: evaluationSummary,
    uncertainty,
    modelComparisons: comparisons,
    historicalSeries: prep.series
  };
}
