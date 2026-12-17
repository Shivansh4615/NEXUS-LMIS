export const KAFKA_TOPICS = Object.freeze({
  REQUESTED: 'nexus.ingestion.requested',
  PROCESSING: 'nexus.ingestion.processing',
  COMPLETED: 'nexus.ingestion.completed',
  FAILED: 'nexus.ingestion.failed',
  DLQ: 'nexus.ingestion.dlq'
});

export const ALL_KAFKA_TOPICS = Object.freeze(Object.values(KAFKA_TOPICS));

export const TOPIC_CATALOG = Object.freeze([
  {
    topic: KAFKA_TOPICS.REQUESTED,
    purpose: 'Commands requesting asynchronous ingestion of an approved CSV dataset reference.',
    producer: 'api-gateway / ingestion CLI',
    consumer: 'ingestion-service (nexus-ingestion-workers)',
    keyStrategy: 'ingestionId (or datasetType for batch serialization)',
    defaultPartitions: 3,
    localReplicationFactor: 1,
    productionRecommendedReplicationFactor: 3,
    retentionMs: 7 * 24 * 60 * 60 * 1000, // 7 days
    retryDlqRelationship: 'Bounded transient retries on worker before routing poison/exhausted events to nexus.ingestion.dlq'
  },
  {
    topic: KAFKA_TOPICS.PROCESSING,
    purpose: 'Lifecycle notification emitted when an ingestion worker claims an event for processing.',
    producer: 'ingestion-service',
    consumer: 'audit/observability consumers',
    keyStrategy: 'ingestionId',
    defaultPartitions: 3,
    localReplicationFactor: 1,
    productionRecommendedReplicationFactor: 3,
    retentionMs: 7 * 24 * 60 * 60 * 1000,
    retryDlqRelationship: 'Diagnostic status stream; failures remain tracked in event_processing_records'
  },
  {
    topic: KAFKA_TOPICS.COMPLETED,
    purpose: 'Authoritative completion event emitted after MongoDB ingestion + event status persistence succeed.',
    producer: 'ingestion-service',
    consumer: 'future Day 8 cache invalidation & Day 9+ intelligence forecasting triggers',
    keyStrategy: 'ingestionId',
    defaultPartitions: 3,
    localReplicationFactor: 1,
    productionRecommendedReplicationFactor: 3,
    retentionMs: 14 * 24 * 60 * 60 * 1000, // 14 days
    retryDlqRelationship: 'Emitted only when ingestion completes; never emitted on DLQ exhaustion'
  },
  {
    topic: KAFKA_TOPICS.FAILED,
    purpose: 'Structured failure notification emitted when an ingestion event fails (retryable or permanent).',
    producer: 'ingestion-service',
    consumer: 'alerting & monitoring tools',
    keyStrategy: 'ingestionId',
    defaultPartitions: 3,
    localReplicationFactor: 1,
    productionRecommendedReplicationFactor: 3,
    retentionMs: 14 * 24 * 60 * 60 * 1000,
    retryDlqRelationship: 'Emitted alongside retry exhaustion or permanent rejection before/with DLQ routing'
  },
  {
    topic: KAFKA_TOPICS.DLQ,
    purpose: 'Dead-letter queue storing sanitized failed event envelopes + metadata for operator triage and replay.',
    producer: 'ingestion-service',
    consumer: 'operator replay tooling (replayDlq.js)',
    keyStrategy: 'originalEventId || ingestionId',
    defaultPartitions: 1,
    localReplicationFactor: 1,
    productionRecommendedReplicationFactor: 3,
    retentionMs: 30 * 24 * 60 * 60 * 1000, // 30 days
    retryDlqRelationship: 'Terminal quarantine sink after permanent errors or transient retry exhaustion'
  }
]);

export function buildTopicDefinitions({
  partitions = 3,
  replicationFactor = 1
} = {}) {
  return TOPIC_CATALOG.map((spec) => ({
    topic: spec.topic,
    numPartitions: spec.topic === KAFKA_TOPICS.DLQ ? 1 : partitions,
    replicationFactor,
    configEntries: [
      { name: 'retention.ms', value: String(spec.retentionMs) },
      { name: 'cleanup.policy', value: 'delete' }
    ]
  }));
}

/**
 * Creates any missing NEXUS LMIS Kafka topics idempotently without modifying existing partitions.
 */
export async function ensureKafkaTopics(
  admin,
  { partitions = 3, replicationFactor = 1 } = {}
) {
  if (!admin || typeof admin.listTopics !== 'function' || typeof admin.createTopics !== 'function') {
    throw new TypeError('ensureKafkaTopics requires a valid Kafka admin client');
  }

  const existingTopics = new Set(await admin.listTopics());
  const desired = buildTopicDefinitions({ partitions, replicationFactor });
  const missing = desired.filter((item) => !existingTopics.has(item.topic));

  if (missing.length === 0) {
    return { created: [], existing: desired.map((d) => d.topic) };
  }

  await admin.createTopics({
    waitForLeaders: true,
    topics: missing
  });

  return {
    created: missing.map((m) => m.topic),
    existing: desired.filter((d) => existingTopics.has(d.topic)).map((d) => d.topic)
  };
}
