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
export {
  KAFKA_TOPICS,
  ALL_KAFKA_TOPICS,
  TOPIC_CATALOG,
  buildTopicDefinitions,
  ensureKafkaTopics
} from './kafka/topics.js';
export {
  KafkaInfrastructureError,
  buildKafkaClientConfig,
  createKafkaClient,
  probeKafkaHealth
} from './kafka/kafkaClient.js';
export {
  APPROVED_PILOT_REFERENCES,
  UnsafeFileReferenceError,
  resolveApprovedFileReference
} from './kafka/fileReferenceResolver.js';
export {
  PermanentIngestionError,
  TransientIngestionError,
  classifyProcessingError,
  calculateBackoffDelayMs,
  executeWithRetry
} from './kafka/retryPolicy.js';
export { IngestionMetricsTracker } from './kafka/metrics.js';
export { IngestionCacheInvalidator } from './kafka/cacheInvalidator.js';
export {
  buildIngestionRequestedEvent,
  KafkaProducerService
} from './kafka/producerService.js';
export {
  sanitizeEventForDlq,
  buildDlqEnvelope,
  publishToDlq,
  replayDlqEvent
} from './kafka/dlqService.js';
export { KafkaIngestionConsumer } from './kafka/consumerService.js';
export {
  KAFKA_EVENT_COLLECTIONS,
  KAFKA_EVENT_INDEXES,
  KAFKA_EVENT_VALIDATORS
} from './db/eventProcessingSchema.js';
export {
  DAY7_MIGRATION_KEY,
  DAY7_MIGRATION_VERSION,
  validateExistingEventDocuments,
  ensureEventCollectionsAndIndexes,
  auditEventDatabaseState,
  applyDay7EventMigration,
  rollbackDay7EventMigration
} from './db/eventMigration.js';
export {
  InMemoryEventProcessingRepository,
  MongoEventProcessingRepository
} from './repositories/eventProcessingRepository.js';
