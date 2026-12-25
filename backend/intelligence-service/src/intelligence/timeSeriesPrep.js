const PERIOD_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;

export function isValidPeriod(period) {
  return typeof period === 'string' && PERIOD_REGEX.test(period);
}

/**
 * Adds a signed integer number of months to a YYYY-MM period string.
 */
export function addMonths(period, offset) {
  if (!isValidPeriod(period)) {
    throw new TypeError(`Invalid reportingPeriod: ${period}`);
  }
  const [yStr, mStr] = period.split('-');
  const totalMonths = Number(yStr) * 12 + (Number(mStr) - 1) + Number(offset);
  const year = Math.floor(totalMonths / 12);
  const month = (totalMonths % 12) + 1;
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`;
}

export function diffMonths(fromPeriod, toPeriod) {
  const [y1, m1] = fromPeriod.split('-').map(Number);
  const [y2, m2] = toPeriod.split('-').map(Number);
  return (y2 - y1) * 12 + (m2 - m1);
}

export function currentCalendarPeriod(now = new Date()) {
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth() + 1;
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}`;
}

function median(sorted) {
  if (sorted.length === 0) return 0;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

/**
 * Flags statistical outliers using Modified Z-score (MAD) without mutating or deleting raw points.
 */
export function detectOutliers(series) {
  if (series.length < 6) return [];
  const values = series.map((p) => p.value);
  const sorted = [...values].sort((a, b) => a - b);
  const med = median(sorted);
  const absDevs = values.map((v) => Math.abs(v - med)).sort((a, b) => a - b);
  const mad = median(absDevs);
  if (mad === 0) return [];

  const outliers = [];
  for (const point of series) {
    const modifiedZ = (0.6745 * (point.value - med)) / mad;
    if (Math.abs(modifiedZ) > 3.5) {
      outliers.push({
        period: point.period,
        value: point.value,
        modifiedZScore: Number(modifiedZ.toFixed(2))
      });
    }
  }
  return outliers;
}

/**
 * Validates and prepares a chronological monthly time series.
 * - Explicitly reports duplicate periods and missing calendar months.
 * - Never silently fills missing months with zero.
 * - Distinguishes genuine zero demand from missing periods.
 */
export function prepareMonthlyTimeSeries(rawRows = [], { now = new Date() } = {}) {
  const validByPeriod = new Map();
  const duplicatePeriods = [];
  let invalidCount = 0;
  let containsSyntheticData = false;
  const sourceTypes = new Set();

  for (const row of rawRows) {
    const period = row?.reportingPeriod;
    const rawValue = row?.value;
    if (!isValidPeriod(period) || typeof rawValue !== 'number' || !Number.isFinite(rawValue) || rawValue < 0) {
      invalidCount += 1;
      continue;
    }

    if (row.isSynthetic) containsSyntheticData = true;
    if (row.sourceType) sourceTypes.add(row.sourceType);

    if (validByPeriod.has(period)) {
      duplicatePeriods.push(period);
      // Flag duplicate explicitly; retain summed aggregate only when rows aren't exact duplicates
      continue;
    }
    validByPeriod.set(period, rawValue);
  }

  const orderedPeriods = Array.from(validByPeriod.keys()).sort();
  const series = orderedPeriods.map((period) => ({
    period,
    value: validByPeriod.get(period)
  }));

  const missingPeriods = [];
  if (orderedPeriods.length >= 2) {
    let cursor = orderedPeriods[0];
    const end = orderedPeriods[orderedPeriods.length - 1];
    while (cursor < end) {
      cursor = addMonths(cursor, 1);
      if (!validByPeriod.has(cursor)) {
        missingPeriods.push(cursor);
      }
    }
  }

  const values = series.map((p) => p.value);
  const zeroCount = values.filter((v) => v === 0).length;
  const uniqueValues = new Set(values);
  const isAllZero = values.length > 0 && zeroCount === values.length;
  const isConstant = values.length > 0 && uniqueValues.size === 1;
  const outliers = detectOutliers(series);
  const firstPeriod = orderedPeriods[0] || null;
  const lastPeriod = orderedPeriods[orderedPeriods.length - 1] || null;
  const currentPeriod = currentCalendarPeriod(now);
  const monthsSinceLastObservation = lastPeriod ? diffMonths(lastPeriod, currentPeriod) : null;

  let dataQualityStatus = 'valid';
  if (series.length === 0) {
    dataQualityStatus = 'empty';
  } else if (invalidCount > 0 || duplicatePeriods.length > 0 || missingPeriods.length > 0 || outliers.length > 0) {
    dataQualityStatus = 'warning';
  }

  return {
    series,
    observations: series.length,
    firstPeriod,
    lastPeriod,
    trainingEndPeriod: lastPeriod,
    hasGaps: missingPeriods.length > 0,
    missingPeriods,
    duplicatePeriods: [...new Set(duplicatePeriods)].sort(),
    duplicateHandlingStrategy: 'retain_first_ordered_row_and_flag',
    invalidCount,
    zeroCount,
    isConstant,
    isAllZero,
    outliers,
    monthsSinceLastObservation,
    isRetrospective: lastPeriod ? lastPeriod < currentPeriod : false,
    dataQualityStatus,
    isSynthetic: containsSyntheticData,
    sourceTypes: [...sourceTypes].sort()
  };
}
