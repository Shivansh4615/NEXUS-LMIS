import { normalizeWhitespace } from './textUtils.js';

const MONTH_MAP = {
  jan: '01', january: '01',
  feb: '02', february: '02',
  mar: '03', march: '03',
  apr: '04', april: '04',
  may: '05',
  jun: '06', june: '06',
  jul: '07', july: '07',
  aug: '08', august: '08',
  sep: '09', sept: '09', september: '09',
  oct: '10', october: '10',
  nov: '11', november: '11',
  dec: '12', december: '12'
};

function isValidCalendarDate(year, month, day) {
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

/**
 * Normalizes dates and reporting periods into canonical ISO-8601 YYYY-MM-DD / YYYY-MM.
 */
export function normalizeDateValue(rawValue, { mode = 'date' } = {}) {
  const originalValue = rawValue === undefined || rawValue === null ? '' : String(rawValue);
  const cleaned = normalizeWhitespace(originalValue);

  if (!cleaned) {
    return {
      originalValue,
      isoDate: null,
      reportingPeriod: null,
      dateStatus: 'missing'
    };
  }

  // ISO timestamp or YYYY-MM-DD / YYYY/MM/DD
  const isoMatch = cleaned.match(/^(\d{4})[-/](\d{2})[-/](\d{2})(?:T.*)?$/);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    if (!isValidCalendarDate(year, month, day)) {
      return { originalValue, isoDate: null, reportingPeriod: null, dateStatus: 'invalid' };
    }
    const mm = String(month).padStart(2, '0');
    const dd = String(day).padStart(2, '0');
    return {
      originalValue,
      isoDate: `${year}-${mm}-${dd}`,
      reportingPeriod: `${year}-${mm}`,
      dateStatus: 'normalized'
    };
  }

  // Reporting period YYYY-MM or YYYY/MM
  const ymMatch = cleaned.match(/^(\d{4})[-/](\d{1,2})$/);
  if (ymMatch) {
    const year = Number(ymMatch[1]);
    const month = Number(ymMatch[2]);
    if (month < 1 || month > 12) {
      return { originalValue, isoDate: null, reportingPeriod: null, dateStatus: 'invalid' };
    }
    const mm = String(month).padStart(2, '0');
    return {
      originalValue,
      isoDate: mode === 'period' ? null : `${year}-${mm}-01`,
      reportingPeriod: `${year}-${mm}`,
      dateStatus: 'normalized'
    };
  }

  // Explicit DD-MM-YYYY (hyphenated Indian standard)
  const dmyMatch = cleaned.match(/^(\d{2})-(\d{2})-(\d{4})$/);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]);
    const year = Number(dmyMatch[3]);
    if (!isValidCalendarDate(year, month, day)) {
      return { originalValue, isoDate: null, reportingPeriod: null, dateStatus: 'invalid' };
    }
    const mm = String(month).padStart(2, '0');
    const dd = String(day).padStart(2, '0');
    return {
      originalValue,
      isoDate: `${year}-${mm}-${dd}`,
      reportingPeriod: `${year}-${mm}`,
      dateStatus: 'normalized'
    };
  }

  // Month name + year e.g. "Jan 2025" or "January 2025"
  const monthYearMatch = cleaned.toLowerCase().match(/^([a-z]+)\s+(\d{4})$/);
  if (monthYearMatch && MONTH_MAP[monthYearMatch[1]]) {
    const mm = MONTH_MAP[monthYearMatch[1]];
    const year = monthYearMatch[2];
    return {
      originalValue,
      isoDate: mode === 'period' ? null : `${year}-${mm}-01`,
      reportingPeriod: `${year}-${mm}`,
      dateStatus: 'normalized'
    };
  }

  return { originalValue, isoDate: null, reportingPeriod: null, dateStatus: 'invalid' };
}
