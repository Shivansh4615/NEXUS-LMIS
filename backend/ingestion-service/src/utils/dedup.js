import crypto from 'node:crypto';

/**
 * Generates a deterministic SHA-256 deduplication key from canonical field values.
 * @param {Record<string, unknown>} keyFields
 * @returns {string}
 */
export function buildDedupKey(keyFields) {
  const sortedEntries = Object.keys(keyFields)
    .sort()
    .map((key) => [key, keyFields[key]]);
  const serialized = JSON.stringify(sortedEntries);
  return crypto.createHash('sha256').update(serialized).digest('hex');
}
