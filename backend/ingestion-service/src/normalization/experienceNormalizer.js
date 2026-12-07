import { normalizeWhitespace } from './textUtils.js';

function unitToMonths(value, unit) {
  const lower = unit.toLowerCase();
  if (lower.startsWith('m')) return Math.round(value);
  return Math.round(value * 12);
}

/**
 * Normalizes experience strings into month bounds without confusing missing values with 0.
 */
export function normalizeExperience(rawInput) {
  const experienceOriginal = rawInput === undefined || rawInput === null ? '' : String(rawInput);
  const cleaned = normalizeWhitespace(experienceOriginal);

  if (!cleaned) {
    return {
      experienceMinMonths: null,
      experienceMaxMonths: null,
      isFresher: null,
      experienceOriginal,
      experienceStatus: 'missing'
    };
  }

  const lower = cleaned.toLowerCase();

  // Explicit Fresher handling
  if (/^(fresher|freshers|entry\s*level|no\s*experience)$/.test(lower)) {
    return {
      experienceMinMonths: 0,
      experienceMaxMonths: 0,
      isFresher: true,
      experienceOriginal,
      experienceStatus: 'normalized'
    };
  }

  // Range: e.g. "2-3 years", "0 - 2 yrs", "6-12 months"
  const rangeMatch = lower.match(
    /^(\d+(?:\.\d+)?)\s*(?:-|to)\s*(\d+(?:\.\d+)?)\s*(months?|mos?|m|years?|yrs?|y)$/
  );
  if (rangeMatch) {
    const minVal = Number.parseFloat(rangeMatch[1]);
    const maxVal = Number.parseFloat(rangeMatch[2]);
    const unit = rangeMatch[3];
    if (maxVal < minVal) {
      return {
        experienceMinMonths: null,
        experienceMaxMonths: null,
        isFresher: null,
        experienceOriginal,
        experienceStatus: 'invalid'
      };
    }
    const minMonths = unitToMonths(minVal, unit);
    const maxMonths = unitToMonths(maxVal, unit);
    return {
      experienceMinMonths: minMonths,
      experienceMaxMonths: maxMonths,
      isFresher: minMonths === 0 && maxMonths === 0,
      experienceOriginal,
      experienceStatus: 'normalized'
    };
  }

  // Open-ended minimum: e.g. "3+ years", "5 years minimum", "min 5 years", "at least 2 years"
  const minMatch =
    lower.match(/^(\d+(?:\.\d+)?)\s*\+\s*(months?|mos?|m|years?|yrs?|y)$/) ||
    lower.match(/^(\d+(?:\.\d+)?)\s*(months?|mos?|m|years?|yrs?|y)\s*(?:minimum|min|\+)$/) ||
    lower.match(/^(?:minimum|min|at\s*least)\s*(\d+(?:\.\d+)?)\s*(months?|mos?|m|years?|yrs?|y)$/);
  if (minMatch) {
    const minMonths = unitToMonths(Number.parseFloat(minMatch[1]), minMatch[2]);
    return {
      experienceMinMonths: minMonths,
      experienceMaxMonths: null,
      isFresher: false,
      experienceOriginal,
      experienceStatus: 'normalized'
    };
  }

  // Exact single duration: e.g. "0 years", "6 months", "1 year"
  const exactMatch = lower.match(/^(\d+(?:\.\d+)?)\s*(months?|mos?|m|years?|yrs?|y)$/);
  if (exactMatch) {
    const months = unitToMonths(Number.parseFloat(exactMatch[1]), exactMatch[2]);
    return {
      experienceMinMonths: months,
      experienceMaxMonths: months,
      isFresher: months === 0,
      experienceOriginal,
      experienceStatus: 'normalized'
    };
  }

  return {
    experienceMinMonths: null,
    experienceMaxMonths: null,
    isFresher: null,
    experienceOriginal,
    experienceStatus: 'invalid'
  };
}
