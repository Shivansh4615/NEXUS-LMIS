import { MODEL_RUNNERS, MODEL_SPECS } from './forecastModels.js';

export const MIN_OBSERVATIONS_FOR_EVALUATION = 9;
export const Z_90_INTERVAL = 1.6449; // Approximate two-sided 90% normal interval

/**
 * Computes MAE, RMSE, WAPE, and MAPE safely without returning NaN or Infinity.
 */
export function computeErrorMetrics(actuals = [], predictions = []) {
  const n = Math.min(actuals.length, predictions.length);
  if (n === 0) {
    return {
      validationObservations: 0,
      mae: null,
      rmse: null,
      wape: null,
      mape: null,
      residualStd: null,
      notes: ['No out-of-sample validation observations available']
    };
  }

  let absErrSum = 0;
  let sqErrSum = 0;
  let absActualSum = 0;
  let apeSum = 0;
  let allPositiveActuals = true;
  const residuals = [];

  for (let i = 0; i < n; i += 1) {
    const actual = actuals[i];
    const pred = predictions[i];
    const err = actual - pred;
    residuals.push(err);
    absErrSum += Math.abs(err);
    sqErrSum += err * err;
    absActualSum += Math.abs(actual);
    if (actual <= 0) {
      allPositiveActuals = false;
    } else {
      apeSum += Math.abs(err / actual);
    }
  }

  const mae = Number((absErrSum / n).toFixed(4));
  const rmse = Number(Math.sqrt(sqErrSum / n).toFixed(4));
  const wape = absActualSum > 0 ? Number(((absErrSum / absActualSum) * 100).toFixed(2)) : null;
  const mape = allPositiveActuals ? Number(((apeSum / n) * 100).toFixed(2)) : null;
  const residualStd = n >= 2 ? Number(Math.sqrt(sqErrSum / Math.max(1, n - 1)).toFixed(4)) : null;

  const notes = [];
  if (wape === null) notes.push('WAPE omitted because sum of actual validation values is zero');
  if (mape === null) notes.push('MAPE omitted because validation window contains zero actual values');

  return {
    validationObservations: n,
    mae,
    rmse,
    wape,
    mape,
    residualStd,
    notes
  };
}

/**
 * Chronological rolling-origin validation (expanding window, zero shuffling, zero future leakage).
 * Evaluates every candidate model on the exact same one-step-ahead validation origins.
 */
export function evaluateModelsRollingOrigin(values, { minTrainSize = 6 } = {}) {
  if (values.length < MIN_OBSERVATIONS_FOR_EVALUATION) {
    return {
      evaluated: false,
      reason: `Insufficient history (${values.length} observations; minimum ${MIN_OBSERVATIONS_FOR_EVALUATION} required for rolling-origin evaluation)`,
      comparisons: [],
      selectedModelId: null,
      baselineMetrics: null
    };
  }

  const effectiveMinTrain = Math.max(minTrainSize, Math.min(values.length - 3, 6));
  const comparisons = [];

  for (const spec of MODEL_SPECS) {
    const runner = MODEL_RUNNERS[spec.id];
    const actuals = [];
    const preds = [];

    for (let origin = effectiveMinTrain; origin < values.length; origin += 1) {
      const trainSlice = values.slice(0, origin);
      if (trainSlice.length < spec.minObservations) continue;
      const [oneStepPred] = runner(trainSlice, 1);
      actuals.push(values[origin]);
      preds.push(oneStepPred);
    }

    const metrics = computeErrorMetrics(actuals, preds);
    comparisons.push({
      modelId: spec.id,
      modelName: spec.name,
      complexityRank: spec.complexityRank,
      ...metrics
    });
  }

  const baseline = comparisons.find((c) => c.modelId === 'naive') || null;
  const eligible = comparisons.filter((c) => c.rmse !== null && c.validationObservations >= 3);
  eligible.sort((a, b) => {
    if (a.rmse !== b.rmse) return a.rmse - b.rmse;
    return a.complexityRank - b.complexityRank;
  });

  const best = eligible[0] || baseline;
  return {
    evaluated: Boolean(best && best.rmse !== null),
    reason: best ? `Selected lowest chronological rolling-origin RMSE (${best.rmse})` : 'No eligible models',
    comparisons,
    selectedModelId: best?.modelId || 'naive',
    selectedMetrics: best || null,
    baselineMetrics: baseline
  };
}
