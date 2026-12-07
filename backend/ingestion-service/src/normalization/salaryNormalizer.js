import { normalizeWhitespace } from './textUtils.js';

function detectPeriod(text, explicitPeriod) {
  const lower = text.toLowerCase();
  if (/\b(lpa|lakhs?\s*per\s*annum|lac\s*p\.?a\.?)\b/.test(lower)) {
    return 'lpa';
  }
  if (/\b(per\s*annum|p\.?a\.?|per\s*year|yearly|annual|annually|\/yr|\/year)\b/.test(lower)) {
    return 'annual';
  }
  if (/\b(per\s*month|p\.?m\.?|monthly|\/mo|\/month|pm)\b/.test(lower)) {
    return 'monthly';
  }
  if (explicitPeriod === 'monthly' || explicitPeriod === 'annual' || explicitPeriod === 'lpa') {
    return explicitPeriod;
  }
  return 'ambiguous';
}

function parseSingleAmount(token) {
  const cleaned = token
    .replace(/₹|rs\.?|inr/gi, '')
    .replace(/,/g, '')
    .trim()
    .toLowerCase();

  const match = cleaned.match(/^(-?\d+(?:\.\d+)?)\s*(k|lakh|lakhs|lac|lacs)?$/i);
  if (!match) return Number.NaN;

  const num = Number.parseFloat(match[1]);
  if (Number.isNaN(num)) return Number.NaN;

  const suffix = (match[2] || '').toLowerCase();
  if (suffix === 'k') return num * 1000;
  if (suffix.startsWith('lak') || suffix.startsWith('lac')) return num * 100000;
  return num;
}

function toAnnual(value, period) {
  if (period === 'monthly') return Math.round(value * 12);
  if (period === 'lpa') return Math.round(value * 100000);
  if (period === 'annual') return Math.round(value);
  return null;
}

/**
 * Parses and normalizes salary values/ranges into annual INR representations.
 * Never guesses ambiguous periods and never converts missing salary to 0.
 */
export function normalizeSalary(rawInput, { explicitPeriod = null } = {}) {
  // Handle structured numeric object e.g. { minMonthlyInr, maxMonthlyInr }
  if (rawInput && typeof rawInput === 'object' && !Array.isArray(rawInput)) {
    const minVal = rawInput.minMonthlyInr ?? rawInput.min ?? null;
    const maxVal = rawInput.maxMonthlyInr ?? rawInput.max ?? minVal;
    const period = rawInput.period || explicitPeriod;

    if (minVal === null || minVal === undefined) {
      return {
        salaryMinAnnual: null,
        salaryMaxAnnual: null,
        salaryCurrency: null,
        salaryPeriodOriginal: 'missing',
        salaryOriginal: null,
        salaryStatus: 'missing'
      };
    }

    if (typeof minVal !== 'number' || typeof maxVal !== 'number' || minVal < 0 || maxVal < minVal) {
      return {
        salaryMinAnnual: null,
        salaryMaxAnnual: null,
        salaryCurrency: null,
        salaryPeriodOriginal: 'invalid',
        salaryOriginal: JSON.stringify(rawInput),
        salaryStatus: 'invalid'
      };
    }

    if (!period || period === 'ambiguous') {
      return {
        salaryMinAnnual: null,
        salaryMaxAnnual: null,
        salaryCurrency: 'INR',
        salaryPeriodOriginal: 'ambiguous',
        salaryOriginal: JSON.stringify(rawInput),
        salaryStatus: 'ambiguous'
      };
    }

    return {
      salaryMinAnnual: toAnnual(minVal, period),
      salaryMaxAnnual: toAnnual(maxVal, period),
      salaryCurrency: 'INR',
      salaryPeriodOriginal: period,
      salaryOriginal: JSON.stringify(rawInput),
      salaryStatus: 'normalized'
    };
  }

  const salaryOriginal = rawInput === undefined || rawInput === null ? '' : String(rawInput);
  const cleaned = normalizeWhitespace(salaryOriginal);

  if (!cleaned) {
    return {
      salaryMinAnnual: null,
      salaryMaxAnnual: null,
      salaryCurrency: null,
      salaryPeriodOriginal: 'missing',
      salaryOriginal,
      salaryStatus: 'missing'
    };
  }

  const period = detectPeriod(cleaned, explicitPeriod);
  const stripped = cleaned
    .replace(/₹|rs\.?|inr/gi, '')
    .replace(/\b(lpa|lakhs?\s*per\s*annum|lac\s*p\.?a\.?|per\s*annum|p\.?a\.?|per\s*year|yearly|annual|annually|\/yr|\/year|per\s*month|p\.?m\.?|monthly|\/mo|\/month|pm)\b/gi, '')
    .replace(/\bto\b/gi, '-')
    .trim();

  const parts = stripped.split(/\s*-\s*/).filter(Boolean);
  if (parts.length === 0 || parts.length > 2) {
    return {
      salaryMinAnnual: null,
      salaryMaxAnnual: null,
      salaryCurrency: null,
      salaryPeriodOriginal: 'invalid',
      salaryOriginal,
      salaryStatus: 'invalid'
    };
  }

  const parsedNumbers = parts.map(parseSingleAmount);
  if (parsedNumbers.some((n) => Number.isNaN(n) || n < 0)) {
    return {
      salaryMinAnnual: null,
      salaryMaxAnnual: null,
      salaryCurrency: null,
      salaryPeriodOriginal: 'invalid',
      salaryOriginal,
      salaryStatus: 'invalid'
    };
  }

  const minRaw = parsedNumbers[0];
  const maxRaw = parsedNumbers.length === 2 ? parsedNumbers[1] : parsedNumbers[0];
  if (maxRaw < minRaw) {
    return {
      salaryMinAnnual: null,
      salaryMaxAnnual: null,
      salaryCurrency: null,
      salaryPeriodOriginal: 'invalid',
      salaryOriginal,
      salaryStatus: 'invalid'
    };
  }

  if (period === 'ambiguous') {
    return {
      salaryMinAnnual: null,
      salaryMaxAnnual: null,
      salaryCurrency: 'INR',
      salaryPeriodOriginal: 'ambiguous',
      salaryOriginal,
      salaryStatus: 'ambiguous'
    };
  }

  return {
    salaryMinAnnual: toAnnual(minRaw, period),
    salaryMaxAnnual: toAnnual(maxRaw, period),
    salaryCurrency: 'INR',
    salaryPeriodOriginal: period,
    salaryOriginal,
    salaryStatus: 'normalized'
  };
}
