import { normalizeLookupKey, normalizeWhitespace } from './textUtils.js';

export const SECTOR_MAPPING_VERSION = '2026.12.07-pilot-v1';

const CONTROLLED_SECTORS = [
  {
    sectorId: 'SEC-MFG',
    canonicalName: 'Manufacturing',
    aliases: ['manufacturing', 'industrial manufacturing', 'production and manufacturing', 'discrete manufacturing']
  },
  {
    sectorId: 'SEC-HLT',
    canonicalName: 'Healthcare',
    aliases: ['healthcare', 'health care', 'health services', 'allied healthcare', 'medical and healthcare']
  },
  {
    sectorId: 'SEC-IT',
    canonicalName: 'IT/ITES',
    aliases: ['it ites', 'it/ites', 'it & ites', 'information technology', 'software and ites', 'it enabled services']
  },
  {
    sectorId: 'SEC-CON',
    canonicalName: 'Construction',
    aliases: ['construction', 'civil construction', 'infrastructure and construction', 'building and construction']
  },
  {
    sectorId: 'SEC-LOG',
    canonicalName: 'Logistics',
    aliases: ['logistics', 'transport and warehousing', 'warehousing and logistics', 'supply chain and logistics']
  }
];

const SECTOR_BY_ID = new Map(CONTROLLED_SECTORS.map((s) => [s.sectorId, s]));
const SECTOR_BY_KEY = new Map();
for (const sector of CONTROLLED_SECTORS) {
  SECTOR_BY_KEY.set(normalizeLookupKey(sector.canonicalName), sector);
  for (const alias of sector.aliases) {
    const key = normalizeLookupKey(alias);
    if (!SECTOR_BY_KEY.has(key)) {
      SECTOR_BY_KEY.set(key, sector);
    }
  }
}

/**
 * Normalizes a sector name or ID strictly against the controlled sector taxonomy.
 */
export function normalizeSector(rawSectorOrId) {
  const originalValue =
    rawSectorOrId === undefined || rawSectorOrId === null ? '' : String(rawSectorOrId);
  const cleaned = normalizeWhitespace(originalValue);

  if (!cleaned) {
    return {
      originalValue,
      normalizedValue: null,
      sectorId: null,
      mappingStatus: 'unresolved',
      mappingMethod: 'missing',
      confidence: 0,
      mappingVersion: SECTOR_MAPPING_VERSION
    };
  }

  const upper = cleaned.toUpperCase();
  if (SECTOR_BY_ID.has(upper)) {
    const match = SECTOR_BY_ID.get(upper);
    return {
      originalValue,
      normalizedValue: match.canonicalName,
      sectorId: match.sectorId,
      mappingStatus: 'exact',
      mappingMethod: 'canonical_id',
      confidence: 1,
      mappingVersion: SECTOR_MAPPING_VERSION
    };
  }

  const key = normalizeLookupKey(cleaned);
  const match = SECTOR_BY_KEY.get(key);
  if (!match) {
    return {
      originalValue,
      normalizedValue: null,
      sectorId: null,
      mappingStatus: 'unresolved',
      mappingMethod: 'none',
      confidence: 0,
      mappingVersion: SECTOR_MAPPING_VERSION
    };
  }

  const exact = cleaned === match.canonicalName;
  return {
    originalValue,
    normalizedValue: match.canonicalName,
    sectorId: match.sectorId,
    mappingStatus: exact ? 'exact' : 'alias_matched',
    mappingMethod: exact ? 'canonical_exact' : 'controlled_sector_alias',
    confidence: exact ? 1 : 0.92,
    mappingVersion: SECTOR_MAPPING_VERSION
  };
}

export { CONTROLLED_SECTORS };
