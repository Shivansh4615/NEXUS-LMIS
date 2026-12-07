import { normalizeState } from './stateNormalizer.js';
import { normalizeLookupKey, normalizeWhitespace } from './textUtils.js';

export const DISTRICT_MAPPING_VERSION = '2026.12.07-pilot-v1';

/**
 * Controlled district dictionary keyed strictly per stateId so same-named districts
 * in different states are never conflated.
 * Note: Includes disambiguation entries (e.g. Hamirpur in HP vs UP) alongside all 12 pilot districts.
 */
const CONTROLLED_DISTRICTS = [
  // Punjab
  { districtId: 'PB-LDH', stateId: 'PB', canonicalState: 'Punjab', canonicalDistrict: 'Ludhiana', aliases: ['ludhiana', 'ldh'], lgdCode: null, lgdVerified: false },
  { districtId: 'PB-AMR', stateId: 'PB', canonicalState: 'Punjab', canonicalDistrict: 'Amritsar', aliases: ['amritsar', 'asr'], lgdCode: null, lgdVerified: false },
  { districtId: 'PB-JAL', stateId: 'PB', canonicalState: 'Punjab', canonicalDistrict: 'Jalandhar', aliases: ['jalandhar', 'jullundur', 'jal'], lgdCode: null, lgdVerified: false },
  { districtId: 'PB-SAS', stateId: 'PB', canonicalState: 'Punjab', canonicalDistrict: 'SAS Nagar', aliases: ['sas nagar', 's a s nagar', 'mohali', 'sahibzada ajit singh nagar'], lgdCode: null, lgdVerified: false },
  // Haryana
  { districtId: 'HR-GGM', stateId: 'HR', canonicalState: 'Haryana', canonicalDistrict: 'Gurugram', aliases: ['gurugram', 'gurgaon', 'ggm'], lgdCode: null, lgdVerified: false },
  { districtId: 'HR-FBD', stateId: 'HR', canonicalState: 'Haryana', canonicalDistrict: 'Faridabad', aliases: ['faridabad', 'fbd'], lgdCode: null, lgdVerified: false },
  { districtId: 'HR-PNP', stateId: 'HR', canonicalState: 'Haryana', canonicalDistrict: 'Panipat', aliases: ['panipat', 'pnp'], lgdCode: null, lgdVerified: false },
  { districtId: 'HR-AMB', stateId: 'HR', canonicalState: 'Haryana', canonicalDistrict: 'Ambala', aliases: ['ambala', 'amb'], lgdCode: null, lgdVerified: false },
  // Delhi
  { districtId: 'DL-CDL', stateId: 'DL', canonicalState: 'Delhi', canonicalDistrict: 'Central Delhi', aliases: ['central delhi', 'delhi central'], lgdCode: null, lgdVerified: false },
  { districtId: 'DL-SDL', stateId: 'DL', canonicalState: 'Delhi', canonicalDistrict: 'South Delhi', aliases: ['south delhi', 'delhi south'], lgdCode: null, lgdVerified: false },
  { districtId: 'DL-EDL', stateId: 'DL', canonicalState: 'Delhi', canonicalDistrict: 'East Delhi', aliases: ['east delhi', 'delhi east'], lgdCode: null, lgdVerified: false },
  { districtId: 'DL-WDL', stateId: 'DL', canonicalState: 'Delhi', canonicalDistrict: 'West Delhi', aliases: ['west delhi', 'delhi west'], lgdCode: null, lgdVerified: false },
  // Disambiguation reference pairs (same district name across different states)
  { districtId: 'HP-HAM', stateId: 'HP', canonicalState: 'Himachal Pradesh', canonicalDistrict: 'Hamirpur', aliases: ['hamirpur'], lgdCode: null, lgdVerified: false },
  { districtId: 'UP-HAM', stateId: 'UP', canonicalState: 'Uttar Pradesh', canonicalDistrict: 'Hamirpur', aliases: ['hamirpur'], lgdCode: null, lgdVerified: false }
];

/**
 * Builds a lookup index from controlled district reference entries.
 */
export function buildDistrictDictionary(entries = CONTROLLED_DISTRICTS) {
  const byId = new Map();
  const byStateAndKey = new Map();
  const byDistrictKey = new Map();

  for (const entry of entries) {
    byId.set(entry.districtId, entry);
    const keys = new Set([
      normalizeLookupKey(entry.canonicalDistrict),
      ...entry.aliases.map((a) => normalizeLookupKey(a))
    ]);

    for (const key of keys) {
      if (!key) continue;
      byStateAndKey.set(`${entry.stateId}::${key}`, entry);
      if (!byDistrictKey.has(key)) {
        byDistrictKey.set(key, []);
      }
      byDistrictKey.get(key).push(entry);
    }
  }

  return { byId, byStateAndKey, byDistrictKey, entries };
}

const DEFAULT_DICTIONARY = buildDistrictDictionary();

/**
 * Normalizes a (state, district) pair without ever conflating same-named districts
 * across states or silently mapping uncertain values.
 */
export function normalizeDistrict({
  district: rawDistrict,
  state: rawState,
  districtId: rawDistrictId,
  dictionary = DEFAULT_DICTIONARY
}) {
  const originalDistrict = rawDistrict === undefined || rawDistrict === null ? '' : String(rawDistrict);
  const originalDistrictId = rawDistrictId === undefined || rawDistrictId === null ? '' : String(rawDistrictId);
  const cleanedDistrict = normalizeWhitespace(originalDistrict);
  const cleanedId = normalizeWhitespace(originalDistrictId).toUpperCase();
  const stateResult = normalizeState(rawState);

  // If districtId is explicitly provided, validate it strictly against state if state was provided
  if (cleanedId && dictionary.byId.has(cleanedId)) {
    const entry = dictionary.byId.get(cleanedId);
    if (stateResult.stateId && entry.stateId !== stateResult.stateId) {
      return {
        originalDistrict,
        originalState: stateResult.originalValue,
        originalDistrictId,
        normalizedDistrict: null,
        normalizedState: stateResult.normalizedValue,
        districtId: null,
        stateId: stateResult.stateId,
        lgdCode: null,
        lgdVerified: false,
        mappingStatus: 'invalid_state_district_pair',
        mappingMethod: 'id_state_mismatch',
        confidence: 0,
        mappingVersion: DISTRICT_MAPPING_VERSION
      };
    }

    const nameMatches =
      !cleanedDistrict ||
      normalizeLookupKey(cleanedDistrict) === normalizeLookupKey(entry.canonicalDistrict) ||
      entry.aliases.some((a) => normalizeLookupKey(a) === normalizeLookupKey(cleanedDistrict));

    if (!nameMatches) {
      return {
        originalDistrict,
        originalState: stateResult.originalValue,
        originalDistrictId,
        normalizedDistrict: null,
        normalizedState: entry.canonicalState,
        districtId: null,
        stateId: entry.stateId,
        lgdCode: null,
        lgdVerified: false,
        mappingStatus: 'unresolved',
        mappingMethod: 'id_name_mismatch',
        confidence: 0,
        mappingVersion: DISTRICT_MAPPING_VERSION
      };
    }

    const exact =
      (!cleanedDistrict || cleanedDistrict === entry.canonicalDistrict) &&
      stateResult.mappingStatus === 'exact';

    return {
      originalDistrict,
      originalState: stateResult.originalValue,
      originalDistrictId,
      normalizedDistrict: entry.canonicalDistrict,
      normalizedState: entry.canonicalState,
      districtId: entry.districtId,
      stateId: entry.stateId,
      lgdCode: entry.lgdCode ?? null,
      lgdVerified: Boolean(entry.lgdVerified),
      mappingStatus: exact ? 'exact' : 'alias_matched',
      mappingMethod: exact ? 'canonical_id_exact' : 'controlled_id_and_alias',
      confidence: exact ? 1 : 0.95,
      mappingVersion: DISTRICT_MAPPING_VERSION
    };
  }

  // If districtId was provided but unknown, mark unresolved (never fall back silently)
  if (cleanedId && !dictionary.byId.has(cleanedId)) {
    return {
      originalDistrict,
      originalState: stateResult.originalValue,
      originalDistrictId,
      normalizedDistrict: null,
      normalizedState: stateResult.normalizedValue,
      districtId: null,
      stateId: stateResult.stateId,
      lgdCode: null,
      lgdVerified: false,
      mappingStatus: 'unresolved',
      mappingMethod: 'unknown_district_id',
      confidence: 0,
      mappingVersion: DISTRICT_MAPPING_VERSION
    };
  }

  const districtKey = normalizeLookupKey(cleanedDistrict);
  if (!districtKey) {
    return {
      originalDistrict,
      originalState: stateResult.originalValue,
      originalDistrictId,
      normalizedDistrict: null,
      normalizedState: stateResult.normalizedValue,
      districtId: null,
      stateId: stateResult.stateId,
      lgdCode: null,
      lgdVerified: false,
      mappingStatus: 'unresolved',
      mappingMethod: 'missing_district',
      confidence: 0,
      mappingVersion: DISTRICT_MAPPING_VERSION
    };
  }

  // State resolved -> resolve strictly within that stateId
  if (stateResult.stateId) {
    const scopedMatch = dictionary.byStateAndKey.get(`${stateResult.stateId}::${districtKey}`);
    if (scopedMatch) {
      const exact =
        cleanedDistrict === scopedMatch.canonicalDistrict &&
        stateResult.mappingStatus === 'exact';
      return {
        originalDistrict,
        originalState: stateResult.originalValue,
        originalDistrictId,
        normalizedDistrict: scopedMatch.canonicalDistrict,
        normalizedState: scopedMatch.canonicalState,
        districtId: scopedMatch.districtId,
        stateId: scopedMatch.stateId,
        lgdCode: scopedMatch.lgdCode ?? null,
        lgdVerified: Boolean(scopedMatch.lgdVerified),
        mappingStatus: exact ? 'exact' : 'alias_matched',
        mappingMethod: exact ? 'canonical_exact' : 'controlled_state_scoped_alias',
        confidence: exact ? 1 : 0.95,
        mappingVersion: DISTRICT_MAPPING_VERSION
      };
    }

    // Check if that district name exists in a DIFFERENT state -> invalid state-district combination
    const otherStateMatches = dictionary.byDistrictKey.get(districtKey) || [];
    if (otherStateMatches.length > 0) {
      return {
        originalDistrict,
        originalState: stateResult.originalValue,
        originalDistrictId,
        normalizedDistrict: null,
        normalizedState: stateResult.normalizedValue,
        districtId: null,
        stateId: stateResult.stateId,
        lgdCode: null,
        lgdVerified: false,
        mappingStatus: 'invalid_state_district_pair',
        mappingMethod: 'district_belongs_to_other_state',
        confidence: 0,
        mappingVersion: DISTRICT_MAPPING_VERSION
      };
    }

    return {
      originalDistrict,
      originalState: stateResult.originalValue,
      originalDistrictId,
      normalizedDistrict: null,
      normalizedState: stateResult.normalizedValue,
      districtId: null,
      stateId: stateResult.stateId,
      lgdCode: null,
      lgdVerified: false,
      mappingStatus: 'unresolved',
      mappingMethod: 'none',
      confidence: 0,
      mappingVersion: DISTRICT_MAPPING_VERSION
    };
  }

  // No valid state provided: only resolve if districtKey uniquely maps to ONE entity across all states
  const candidates = dictionary.byDistrictKey.get(districtKey) || [];
  if (candidates.length > 1) {
    return {
      originalDistrict,
      originalState: stateResult.originalValue,
      originalDistrictId,
      normalizedDistrict: null,
      normalizedState: null,
      districtId: null,
      stateId: null,
      lgdCode: null,
      lgdVerified: false,
      mappingStatus: 'ambiguous',
      mappingMethod: 'ambiguous_across_states',
      candidates: candidates.map((c) => ({ districtId: c.districtId, state: c.canonicalState })),
      confidence: 0,
      mappingVersion: DISTRICT_MAPPING_VERSION
    };
  }

  return {
    originalDistrict,
    originalState: stateResult.originalValue,
    originalDistrictId,
    normalizedDistrict: null,
    normalizedState: null,
    districtId: null,
    stateId: null,
    lgdCode: null,
    lgdVerified: false,
    mappingStatus: 'unresolved',
    mappingMethod: 'missing_or_invalid_state',
    confidence: 0,
    mappingVersion: DISTRICT_MAPPING_VERSION
  };
}

/**
 * Detects duplicate geographic entities (by districtId or (stateId, canonicalDistrict)).
 */
export function detectDuplicateGeographicEntities(records) {
  const seenById = new Map();
  const seenByStateDistrict = new Map();
  const duplicates = [];

  for (const entry of records) {
    if (seenById.has(entry.districtId)) {
      duplicates.push({
        reason: 'DUPLICATE_DISTRICT_ID',
        districtId: entry.districtId,
        first: seenById.get(entry.districtId),
        duplicate: entry
      });
    } else {
      seenById.set(entry.districtId, entry);
    }

    const pairKey = `${entry.stateId}::${normalizeLookupKey(entry.canonicalDistrict || entry.district)}`;
    if (seenByStateDistrict.has(pairKey)) {
      duplicates.push({
        reason: 'DUPLICATE_STATE_DISTRICT_NAME',
        pairKey,
        first: seenByStateDistrict.get(pairKey),
        duplicate: entry
      });
    } else {
      seenByStateDistrict.set(pairKey, entry);
    }
  }

  return duplicates;
}

export { CONTROLLED_DISTRICTS };
