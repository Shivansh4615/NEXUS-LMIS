export { normalizeWhitespace, normalizeLookupKey } from './textUtils.js';
export { normalizeState, STATE_MAPPING_VERSION } from './stateNormalizer.js';
export {
  normalizeDistrict,
  buildDistrictDictionary,
  detectDuplicateGeographicEntities,
  CONTROLLED_DISTRICTS,
  DISTRICT_MAPPING_VERSION
} from './districtNormalizer.js';
export {
  normalizeSector,
  CONTROLLED_SECTORS,
  SECTOR_MAPPING_VERSION
} from './sectorNormalizer.js';
export {
  normalizeTrade,
  buildTradeDictionary,
  CONTROLLED_TRADES,
  TRADE_MAPPING_VERSION
} from './tradeNormalizer.js';
export { normalizeSalary } from './salaryNormalizer.js';
export { normalizeExperience } from './experienceNormalizer.js';
export { normalizeDateValue } from './dateNormalizer.js';
export { createNormalizationReportBuilder } from './normalizationReport.js';
export {
  normalizeDatasetRows,
  normalizeCsvContent,
  normalizeCsvFile
} from './normalizationPipeline.js';
