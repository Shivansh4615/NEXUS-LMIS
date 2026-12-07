import { normalizeLookupKey, normalizeWhitespace } from './textUtils.js';

export const STATE_MAPPING_VERSION = '2026.12.07-pilot-v1';

/**
 * Controlled state/UT taxonomy and unambiguous aliases.
 */
const CANONICAL_STATES = [
  {
    stateId: 'PB',
    canonicalState: 'Punjab',
    aliases: ['pb', 'punjab', 'panjab', 'state of punjab']
  },
  {
    stateId: 'HR',
    canonicalState: 'Haryana',
    aliases: ['hr', 'haryana', 'hariyana', 'state of haryana']
  },
  {
    stateId: 'DL',
    canonicalState: 'Delhi',
    aliases: [
      'dl',
      'delhi',
      'nct of delhi',
      'nct delhi',
      'national capital territory of delhi',
      'new delhi'
    ]
  },
  {
    stateId: 'HP',
    canonicalState: 'Himachal Pradesh',
    aliases: ['hp', 'himachal pradesh']
  },
  {
    stateId: 'UP',
    canonicalState: 'Uttar Pradesh',
    aliases: ['up', 'uttar pradesh']
  }
];

const STATE_BY_KEY = new Map();
for (const entry of CANONICAL_STATES) {
  STATE_BY_KEY.set(normalizeLookupKey(entry.canonicalState), { ...entry, isExact: true });
  STATE_BY_KEY.set(normalizeLookupKey(entry.stateId), { ...entry, isExact: false });
  for (const alias of entry.aliases) {
    const key = normalizeLookupKey(alias);
    if (!STATE_BY_KEY.has(key)) {
      STATE_BY_KEY.set(key, { ...entry, isExact: false });
    }
  }
}

/**
 * Normalizes an Indian state/UT name using a controlled dictionary.
 * Never invents mappings for unknown states.
 */
export function normalizeState(rawState) {
  const originalValue = rawState === undefined || rawState === null ? '' : String(rawState);
  const cleaned = normalizeWhitespace(originalValue);

  if (!cleaned) {
    return {
      originalValue,
      normalizedValue: null,
      stateId: null,
      mappingStatus: 'unresolved',
      mappingMethod: 'missing',
      confidence: 0,
      mappingVersion: STATE_MAPPING_VERSION
    };
  }

  const key = normalizeLookupKey(cleaned);
  const match = STATE_BY_KEY.get(key);

  if (!match) {
    return {
      originalValue,
      normalizedValue: null,
      stateId: null,
      mappingStatus: 'unresolved',
      mappingMethod: 'none',
      confidence: 0,
      mappingVersion: STATE_MAPPING_VERSION
    };
  }

  const exactCanonical = cleaned === match.canonicalState;
  return {
    originalValue,
    normalizedValue: match.canonicalState,
    stateId: match.stateId,
    mappingStatus: exactCanonical ? 'exact' : 'alias_matched',
    mappingMethod: exactCanonical ? 'canonical_exact' : 'controlled_state_alias',
    confidence: exactCanonical ? 1 : 0.95,
    mappingVersion: STATE_MAPPING_VERSION
  };
}
