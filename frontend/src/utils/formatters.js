const numberFormatter = new Intl.NumberFormat('en-IN');

export function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

/**
 * Formats numbers using Indian digit grouping while preserving genuine 0 and
 * displaying null/undefined/NaN strictly as 'Unavailable' (or custom fallback).
 */
export function formatNumber(value, fallback = 'Unavailable') {
  if (!isFiniteNumber(value)) return fallback;
  return numberFormatter.format(value);
}

export function formatDecimal(value, digits = 2, fallback = 'Unavailable') {
  if (!isFiniteNumber(value)) return fallback;
  return value.toFixed(digits);
}

/**
 * Formats percentage values WITHOUT converting ratios or fabricating missing values.
 */
export function formatPercent(value, digits = 1, fallback = 'Unavailable') {
  if (!isFiniteNumber(value)) return fallback;
  return `${value.toFixed(digits)}%`;
}

/**
 * Formats a YYYY-MM reporting period into readable "Jun 2026".
 */
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatPeriod(period, fallback = '—') {
  if (typeof period !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) {
    return period || fallback;
  }
  const [y, m] = period.split('-');
  return `${MONTH_NAMES[Number(m) - 1]} ${y}`;
}

export function formatDateTime(isoString, fallback = 'Unavailable') {
  if (!isoString) return fallback;
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return fallback;
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

export function formatRoleLabel(role) {
  const map = {
    admin: 'Administrator',
    planner: 'Skill Planner',
    analyst: 'Labour Analyst',
    training_provider: 'Training Provider'
  };
  return map[role] || role || 'User';
}

export function formatSupplyScenario(scenario) {
  const map = {
    observed: 'Observed (same period)',
    'prior-period-constant-supply-assumption': 'Prior-period constant-supply assumption',
    'constant-supply-assumption': 'Forecast constant-supply assumption'
  };
  return map[scenario] || 'Unavailable';
}

export function formatSupplySource(source) {
  const map = {
    skilled_candidates: 'Skilled candidates (aligned)',
    historical_demand_snapshot: 'Historical demand snapshot',
    skilled_candidates_prior_period: 'Skilled candidates (prior period)',
    unavailable: 'Unavailable'
  };
  return map[source] || source || 'Unavailable';
}

export function formatClassificationLabel(cls) {
  const map = {
    severe_shortage: 'Potential Severe Shortage',
    moderate_shortage: 'Potential Moderate Shortage',
    mild_shortage: 'Potential Mild Shortage',
    balanced: 'Balanced',
    mild_oversupply: 'Potential Mild Oversupply',
    oversupply: 'Potential Oversupply',
    insufficient_data: 'Insufficient Data'
  };
  return map[cls] || cls || 'Unavailable';
}
