import { MODEL_RUNNERS, MODEL_SPECS } from './forecastModels.js';

export const MIN_OBSERVATIONS_FOR_EVALUATION = 9;
export const Z_90_INTERVAL = 1.6449; // Nominal normal quantile used for exploratory intervals only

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

  for (let i = 0; i < n; i += 1) {
    const actual = actuals[i];
    const pred = predictions[i];
    const err = actual - pred;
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
 * Evaluates a single model at a specific horizon h using chronological expanding-window
 * rolling-origin validation (zero shuffling, zero future leakage).
 * Compares predicted step t+h against actual values[t+h-1].
 */
export function evaluateModelAtHorizon(values, runner, horizon, { minTrainSize = 6, modelMinObs = 1 } = {}) {
  const effectiveMinTrain = Math.max(minTrainSize, modelMinObs);
  const actuals = [];
  const preds = [];
  let originCount = 0;

  for (let origin = effectiveMinTrain; origin + horizon - 1 < values.length; origin += 1) {
    const trainSlice = values.slice(0, origin);
    const forecastArr = runner(trainSlice, horizon);
    const targetIdx = origin + horizon - 1;
    actuals.push(values[targetIdx]);
    preds.push(forecastArr[horizon - 1]);
    originCount += 1;
  }

  const metrics = computeErrorMetrics(actuals, preds);
  return {
    horizonMonths: horizon,
    evaluated: originCount >= 2,
    validationOrigins: originCount,
    ...metrics,
    notes:
      originCount < 2
        ? [...metrics.notes, `Insufficient rolling origins (${originCount}) for horizon h=${horizon}`]
        : metrics.notes
  };
}

/**
 * Chronological rolling-origin validation (expanding window, zero shuffling, zero future leakage).
 * Evaluates every candidate model on the exact same one-step-ahead validation origins, and also
 * computes multi-step (3-month and 6-month) rolling-origin errors for the selected model when
 * history supports it.
 */
export function evaluateModelsRollingOrigin(values, { minTrainSize = 6 } = {}) {
  if (values.length < MIN_OBSERVATIONS_FOR_EVALUATION) {
    return {
      evaluated: false,
      reason: `Insufficient history (${values.length} observations; minimum ${MIN_OBSERVATIONS_FOR_EVALUATION} required for rolling-origin evaluation)`,
      comparisons: [],
      selectedModelId: null,
      baselineMetrics: null,
      multiStepEvaluation: null
    };
  }

  const effectiveMinTrain = Math.max(minTrainSize, Math.min(values.length - 3, 6));
  const comparisons = [];

  for (const spec of MODEL_SPECS) {
    const runner = MODEL_RUNNERS[spec.id];
    const h1 = evaluateModelAtHorizon(values, runner, 1, {
      minTrainSize: effectiveMinTrain,
      modelMinObs: spec.minObservations
    });
    comparisons.push({
      modelId: spec.id,
      modelName: spec.name,
      complexityRank: spec.complexityRank,
      validationObservations: h1.validationObservations,
      validationOrigins: h1.validationOrigins,
      mae: h1.mae,
      rmse: h1.rmse,
      wape: h1.wape,
      mape: h1.mape,
      residualStd: h1.residualStd,
      notes: h1.notes
    });
  }

  const baseline = comparisons.find((c) => c.modelId === 'naive') || null;
  const eligible = comparisons.filter((c) => c.rmse !== null && c.validationObservations >= 3);
  eligible.sort((a, b) => {
    if (a.rmse !== b.rmse) return a.rmse - b.rmse;
    return a.complexityRank - b.complexityRank;
  });

  const best = eligible[0] || baseline;
  let multiStepEvaluation = null;
  if (best) {
    const selectedSpec = MODEL_SPECS.find((m) => m.id === best.modelId);
    const selectedRunner = MODEL_RUNNERS[best.modelId];
    const eval3 = evaluateModelAtHorizon(values, selectedRunner, 3, {
      minTrainSize: effectiveMinTrain,
      modelMinObs: selectedSpec?.minObservations || 1
    });
    const eval6 = evaluateModelAtHorizon(values, selectedRunner, 6, {
      minTrainSize: effectiveMinTrain,
      modelMinObs: selectedSpec?.minObservations || 1
    });
    multiStepEvaluation = {
      h1: {
        horizonMonths: 1,
        evaluated: true,
        validationOrigins: best.validationOrigins,
        mae: best.mae,
        rmse: best.rmse,
        wape: best.wape,
        mape: best.mape
      },
      h3: eval3,
      h6: eval6
    };
  }

  return {
    evaluated: Boolean(best && best.rmse !== null),
    reason: best
      ? `Selected lowest chronological 1-step rolling-origin RMSE (${best.rmse}); multi-step errors reported separately`
      : 'No eligible models',
    selectionCriterion: 'lowest_1step_rolling_origin_rmse',
    comparisons,
    selectedModelId: best?.modelId || 'naive',
    selectedMetrics: best || null,
    baselineMetrics: baseline,
    multiStepEvaluation
  };
}
