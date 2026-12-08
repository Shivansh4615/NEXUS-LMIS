export {
  COLLECTIONS,
  COLLECTION_INDEXES,
  DEPRECATED_COLLECTION_INDEXES
} from './constants/collections.js';
export {
  COLLECTION_VALIDATORS,
  getCollectionValidator
} from './constants/collectionValidators.js';
export { DATASET_REGISTRY } from './constants/datasetRegistry.js';
export {
  DEFAULT_MONGO_OPTIONS,
  MongoConnectionError,
  sanitizeMongoUri,
  getSharedMongoClient,
  connectMongo,
  pingMongo,
  closeMongoClient,
  registerMongoShutdownHooks
} from './config/mongo.js';
export {
  DatabaseOperationError,
  InMemoryIngestionRepository,
  MongoIngestionRepository
} from './repositories/ingestionRepository.js';
export { ingestCsvContent, ingestCsvFile } from './services/ingestionService.js';
export { ensureMongoCollectionsAndIndexes } from './services/mongoSetupService.js';
export {
  DAY4_MIGRATION_KEY,
  DAY4_MIGRATION_VERSION,
  validateExistingDocuments,
  auditDatabaseState,
  applyDay4HardeningMigration,
  rollbackDay4HardeningMigration
} from './services/migrationService.js';
export { parseCsvWithHeaders, CsvHeaderError } from './utils/csvParser.js';
export { buildDedupKey } from './utils/dedup.js';
export { loadTaxonomyIndex } from './validators/taxonomyIndex.js';
export { validateRecordQuality } from './validators/qualityChecker.js';
export * from './normalization/index.js';
export {
  createDefaultReferenceData,
  detectReferenceConflicts
} from './reference/referenceRegistry.js';
