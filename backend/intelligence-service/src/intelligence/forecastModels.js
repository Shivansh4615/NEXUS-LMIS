export const FORECAST_MODEL_VERSION = '1.1.0';

export const MODEL_SPECS = Object.freeze([
  {
    id: 'naive',
    name: 'Naive Last Observation',
    version: FORECAST_MODEL_VERSION,
    complexityRank: 1,
    minObservations: 1,
    description: 'Projects the latest observed monthly demand forward unchanged. Baseline benchmark for model comparison.'
  },
  {
    id: 'moving-average',
    name: 'Moving Average (k=3)',
    version: FORECAST_MODEL_VERSION,
    complexityRank: 2,
    minObservations: 3,
    description: 'Projects the arithmetic mean of the trailing 3 monthly observations.'
  },
  {
    id: 'ses',
    name: 'Simple Exponential Smoothing',
    version: FORECAST_MODEL_VERSION,
    complexityRank: 3,
    minObservations: 4,
    description: 'Single-level exponentially weighted forecast with smoothing alpha tuned strictly on in-sample training history.'
  },
  {
    id: 'linear-trend',
    name: 'Ordinary Least Squares Linear Trend',
    version: FORECAST_MODEL_VERSION,
    complexityRank: 4,
    minObservations: 4,
    description: 'Closed-form OLS linear regression over chronological month indices.'
  },
  {
    id: 'holt-trend',
    name: 'Holt Damped Linear Trend',
    version: FORECAST_MODEL_VERSION,
    complexityRank: 5,
    minObservations: 6,
    description: 'Double exponential smoothing (level + damped trend phi=0.90) with (alpha, beta) tuned strictly on training history.'
  }
]);

const SES_ALPHA_GRID = [0.2, 0.4, 0.6, 0.8];
const HOLT_ALPHA_GRID = [0.2, 0.4, 0.6, 0.8];
const HOLT_BETA_GRID = [0.05, 0.15, 0.3];
const HOLT_DAMPING = 0.9;

function clampNonNegative(value) {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, value);
}

export function forecastNaive(values, horizon) {
  const last = values[values.length - 1] ?? 0;
  return Array.from({ length: horizon }, () => clampNonNegative(last));
}

export function forecastMovingAverage(values, horizon, window = 3) {
  const k = Math.min(window, values.length);
  const slice = values.slice(-k);
  const mean = slice.reduce((a, b) => a + b, 0) / slice.length;
  return Array.from({ length: horizon }, () => clampNonNegative(mean));
}

function fitSes(values, alpha) {
  let level = values[0];
  let sse = 0;
  for (let i = 1; i < values.length; i += 1) {
    const err = values[i] - level;
    sse += err * err;
    level = alpha * values[i] + (1 - alpha) * level;
  }
  return { level, sse };
}

export function forecastSes(values, horizon) {
  if (values.length < 2) return forecastNaive(values, horizon);
  let best = null;
  for (const alpha of SES_ALPHA_GRID) {
    const candidate = fitSes(values, alpha);
    if (!best || candidate.sse < best.sse) {
      best = { alpha, ...candidate };
    }
  }
  return Array.from({ length: horizon }, () => clampNonNegative(best.level));
}

export function forecastLinearTrend(values, horizon) {
  const n = values.length;
  if (n < 2) return forecastNaive(values, horizon);
  let sumX = 0;
  let sumY = 0;
  let sumXY = 0;
  let sumXX = 0;
  for (let i = 0; i < n; i += 1) {
    sumX += i;
    sumY += values[i];
    sumXY += i * values[i];
    sumXX += i * i;
  }
  const denom = n * sumXX - sumX * sumX;
  if (denom === 0) return forecastNaive(values, horizon);
  const slope = (n * sumXY - sumX * sumY) / denom;
  const intercept = (sumY - slope * sumX) / n;
  return Array.from({ length: horizon }, (_, idx) =>
    clampNonNegative(intercept + slope * (n + idx))
  );
}

function fitHoltDamped(values, alpha, beta, phi = HOLT_DAMPING) {
  let level = values[0];
  let trend = values.length >= 2 ? values[1] - values[0] : 0;
  let sse = 0;
  for (let i = 1; i < values.length; i += 1) {
    const pred = level + phi * trend;
    const err = values[i] - pred;
    sse += err * err;
    const prevLevel = level;
    level = alpha * values[i] + (1 - alpha) * (prevLevel + phi * trend);
    trend = beta * (level - prevLevel) + (1 - beta) * phi * trend;
  }
  return { level, trend, sse };
}

export function forecastHoltTrend(values, horizon) {
  if (values.length < 4) return forecastLinearTrend(values, horizon);
  let best = null;
  for (const alpha of HOLT_ALPHA_GRID) {
    for (const beta of HOLT_BETA_GRID) {
      const candidate = fitHoltDamped(values, alpha, beta);
      if (!best || candidate.sse < best.sse) {
        best = { alpha, beta, ...candidate };
      }
    }
  }
  const out = [];
  let dampingSum = 0;
  for (let h = 1; h <= horizon; h += 1) {
    dampingSum += HOLT_DAMPING ** h;
    out.push(clampNonNegative(best.level + dampingSum * best.trend));
  }
  return out;
}

export const MODEL_RUNNERS = Object.freeze({
  naive: forecastNaive,
  'moving-average': forecastMovingAverage,
  ses: forecastSes,
  'linear-trend': forecastLinearTrend,
  'holt-trend': forecastHoltTrend
});
