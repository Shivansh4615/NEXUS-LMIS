/**
 * Collapses repeated whitespace and trims leading/trailing spaces.
 * @param {unknown} value
 * @returns {string}
 */
export function normalizeWhitespace(value) {
  if (value === null || value === undefined) return '';
  return String(value).replace(/\s+/g, ' ').trim();
}

/**
 * Produces a case-insensitive lookup key stripping punctuation noise.
 * @param {unknown} value
 * @returns {string}
 */
export function normalizeLookupKey(value) {
  return normalizeWhitespace(value)
    .toLowerCase()
    .replace(/[.,'’()/&-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
