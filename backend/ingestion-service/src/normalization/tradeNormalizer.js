import { normalizeLookupKey, normalizeWhitespace } from './textUtils.js';

export const TRADE_MAPPING_VERSION = '2026.12.07-pilot-v1';

/**
 * Controlled pilot trade taxonomy.
 * NCO codes and NSQF levels remain null/unverified until verified against official registries.
 */
const CONTROLLED_TRADES = [
  { tradeId: 'TRD-CNC', tradeName: 'CNC Operator', sectorId: 'SEC-MFG', occupationName: null, ncoCode: null, ncoVerified: false, nsqfLevel: null, nsqfVerified: false, aliases: ['cnc operator', 'cnc machine operator', 'computer numerical control operator', 'cnc machinist'] },
  { tradeId: 'TRD-WLD', tradeName: 'Welder', sectorId: 'SEC-MFG', occupationName: null, ncoCode: null, ncoVerified: false, nsqfLevel: null, nsqfVerified: false, aliases: ['welder', 'mig tig welder', 'arc welder', 'industrial welder'] },
  { tradeId: 'TRD-FIT', tradeName: 'Fitter', sectorId: 'SEC-MFG', occupationName: null, ncoCode: null, ncoVerified: false, nsqfLevel: null, nsqfVerified: false, aliases: ['fitter', 'mechanical fitter', 'iti fitter'] },
  { tradeId: 'TRD-NRA', tradeName: 'Nursing Assistant', sectorId: 'SEC-HLT', occupationName: null, ncoCode: null, ncoVerified: false, nsqfLevel: null, nsqfVerified: false, aliases: ['nursing assistant', 'general duty assistant', 'patient care assistant'] },
  { tradeId: 'TRD-MLT', tradeName: 'Medical Lab Technician', sectorId: 'SEC-HLT', occupationName: null, ncoCode: null, ncoVerified: false, nsqfLevel: null, nsqfVerified: false, aliases: ['medical lab technician', 'dmlt technician', 'pathology lab technician'] },
  { tradeId: 'TRD-PHM', tradeName: 'Pharmacy Assistant', sectorId: 'SEC-HLT', occupationName: null, ncoCode: null, ncoVerified: false, nsqfLevel: null, nsqfVerified: false, aliases: ['pharmacy assistant', 'dispensing assistant'] },
  { tradeId: 'TRD-DA', tradeName: 'Data Analyst', sectorId: 'SEC-IT', occupationName: null, ncoCode: null, ncoVerified: false, nsqfLevel: null, nsqfVerified: false, aliases: ['data analyst', 'junior data analyst', 'bi data analyst'] },
  { tradeId: 'TRD-FSD', tradeName: 'Full-Stack Web Developer', sectorId: 'SEC-IT', occupationName: null, ncoCode: null, ncoVerified: false, nsqfLevel: null, nsqfVerified: false, aliases: ['full stack web developer', 'full stack developer', 'fullstack developer', 'web developer'] },
  { tradeId: 'TRD-ITS', tradeName: 'IT Support Executive', sectorId: 'SEC-IT', occupationName: null, ncoCode: null, ncoVerified: false, nsqfLevel: null, nsqfVerified: false, aliases: ['it support executive', 'desktop support engineer', 'it helpdesk technician'] },
  { tradeId: 'TRD-ELC', tradeName: 'Electrician', sectorId: 'SEC-CON', occupationName: null, ncoCode: null, ncoVerified: false, nsqfLevel: null, nsqfVerified: false, aliases: ['electrician', 'industrial electrician', 'wireman electrician'] },
  { tradeId: 'TRD-PLM', tradeName: 'Plumber', sectorId: 'SEC-CON', occupationName: null, ncoCode: null, ncoVerified: false, nsqfLevel: null, nsqfVerified: false, aliases: ['plumber', 'pipe fitter plumber', 'sanitary plumber'] },
  { tradeId: 'TRD-SLR', tradeName: 'Solar Technician', sectorId: 'SEC-CON', occupationName: null, ncoCode: null, ncoVerified: false, nsqfLevel: null, nsqfVerified: false, aliases: ['solar technician', 'solar pv technician', 'suryamitra technician'] },
  { tradeId: 'TRD-WHX', tradeName: 'Warehouse Executive', sectorId: 'SEC-LOG', occupationName: null, ncoCode: null, ncoVerified: false, nsqfLevel: null, nsqfVerified: false, aliases: ['warehouse executive', 'warehouse supervisor', 'inventory warehouse executive'] },
  { tradeId: 'TRD-SCM', tradeName: 'Supply Chain Coordinator', sectorId: 'SEC-LOG', occupationName: null, ncoCode: null, ncoVerified: false, nsqfLevel: null, nsqfVerified: false, aliases: ['supply chain coordinator', 'logistics coordinator', 'dispatch coordinator'] },
  { tradeId: 'TRD-FLT', tradeName: 'Forklift & Fleet Operator', sectorId: 'SEC-LOG', occupationName: null, ncoCode: null, ncoVerified: false, nsqfLevel: null, nsqfVerified: false, aliases: ['forklift fleet operator', 'forklift operator', 'material handling operator'] }
];

const AMBIGUOUS_TRADE_ALIASES = new Map([
  ['technician', ['TRD-MLT', 'TRD-SLR']],
  ['operator', ['TRD-CNC', 'TRD-FLT']],
  ['assistant', ['TRD-NRA', 'TRD-PHM']],
  ['developer', ['TRD-FSD']],
  ['engineer', ['TRD-FSD', 'TRD-ITS']]
]);

export function buildTradeDictionary(entries = CONTROLLED_TRADES) {
  const byId = new Map();
  const byKey = new Map();

  for (const entry of entries) {
    byId.set(entry.tradeId, entry);
    const keys = new Set([
      normalizeLookupKey(entry.tradeName),
      ...entry.aliases.map((a) => normalizeLookupKey(a))
    ]);

    for (const key of keys) {
      if (!key) continue;
      if (!byKey.has(key)) {
        byKey.set(key, []);
      }
      byKey.get(key).push(entry);
    }
  }

  return { byId, byKey, entries };
}

const DEFAULT_TRADE_DICT = buildTradeDictionary();

/**
 * Normalizes a trade ID or trade/alias string without ever fabricating NCO/NSQF codes.
 */
export function normalizeTrade(rawTradeOrId, { dictionary = DEFAULT_TRADE_DICT } = {}) {
  const originalValue = rawTradeOrId === undefined || rawTradeOrId === null ? '' : String(rawTradeOrId);
  const cleaned = normalizeWhitespace(originalValue);

  if (!cleaned) {
    return {
      originalValue,
      normalizedValue: null,
      tradeId: null,
      sectorId: null,
      occupationName: null,
      ncoCode: null,
      ncoVerified: false,
      nsqfLevel: null,
      nsqfVerified: false,
      mappingStatus: 'unresolved',
      mappingMethod: 'missing',
      confidence: 0,
      mappingVersion: TRADE_MAPPING_VERSION
    };
  }

  const upper = cleaned.toUpperCase();
  if (dictionary.byId.has(upper)) {
    const match = dictionary.byId.get(upper);
    return {
      originalValue,
      normalizedValue: match.tradeName,
      tradeId: match.tradeId,
      sectorId: match.sectorId,
      occupationName: match.occupationName ?? null,
      ncoCode: match.ncoCode ?? null,
      ncoVerified: Boolean(match.ncoVerified),
      nsqfLevel: match.nsqfLevel ?? null,
      nsqfVerified: Boolean(match.nsqfVerified),
      mappingStatus: 'exact',
      mappingMethod: 'canonical_id',
      confidence: 1,
      mappingVersion: TRADE_MAPPING_VERSION
    };
  }

  const key = normalizeLookupKey(cleaned);

  if (AMBIGUOUS_TRADE_ALIASES.has(key)) {
    return {
      originalValue,
      normalizedValue: null,
      tradeId: null,
      sectorId: null,
      occupationName: null,
      ncoCode: null,
      ncoVerified: false,
      nsqfLevel: null,
      nsqfVerified: false,
      mappingStatus: 'ambiguous',
      mappingMethod: 'ambiguous_alias_table',
      candidates: AMBIGUOUS_TRADE_ALIASES.get(key),
      confidence: 0,
      mappingVersion: TRADE_MAPPING_VERSION
    };
  }

  const matches = dictionary.byKey.get(key) || [];
  if (matches.length > 1) {
    return {
      originalValue,
      normalizedValue: null,
      tradeId: null,
      sectorId: null,
      occupationName: null,
      ncoCode: null,
      ncoVerified: false,
      nsqfLevel: null,
      nsqfVerified: false,
      mappingStatus: 'ambiguous',
      mappingMethod: 'multiple_taxonomy_matches',
      candidates: matches.map((m) => m.tradeId),
      confidence: 0,
      mappingVersion: TRADE_MAPPING_VERSION
    };
  }

  if (matches.length === 0) {
    return {
      originalValue,
      normalizedValue: null,
      tradeId: null,
      sectorId: null,
      occupationName: null,
      ncoCode: null,
      ncoVerified: false,
      nsqfLevel: null,
      nsqfVerified: false,
      mappingStatus: 'unresolved',
      mappingMethod: 'none',
      confidence: 0,
      mappingVersion: TRADE_MAPPING_VERSION
    };
  }

  const match = matches[0];
  const exact = cleaned === match.tradeName;
  return {
    originalValue,
    normalizedValue: match.tradeName,
    tradeId: match.tradeId,
    sectorId: match.sectorId,
    occupationName: match.occupationName ?? null,
    ncoCode: match.ncoCode ?? null,
    ncoVerified: Boolean(match.ncoVerified),
    nsqfLevel: match.nsqfLevel ?? null,
    nsqfVerified: Boolean(match.nsqfVerified),
    mappingStatus: exact ? 'exact' : 'alias_matched',
    mappingMethod: exact ? 'canonical_exact' : 'controlled_trade_alias',
    confidence: exact ? 1 : 0.92,
    mappingVersion: TRADE_MAPPING_VERSION
  };
}

export { CONTROLLED_TRADES };
