import crypto from 'node:crypto';
import {
  IngestionCompletedEventSchema,
  IngestionDlqEventSchema,
  IngestionFailedEventSchema,
  IngestionProcessingEventSchema,
  IngestionRequestedEventSchema,
  KAFKA_EVENT_TYPES,
  SUPPORTED_KAFKA_EVENT_VERSION,
  parseVersionedKafkaEvent
} from '../../../../data/schemas/index.js';
import { logger } from '../config/logger.js';
import { KafkaInfrastructureError, createKafkaClient } from './kafkaClient.js';
import { IngestionMetricsTracker } from './metrics.js';
import { KAFKA_TOPICS } from './topics.js';

const TOPIC_SCHEMAS = {
  [KAFKA_TOPICS.REQUESTED]: IngestionRequestedEventSchema,
  [KAFKA_TOPICS.PROCESSING]: IngestionProcessingEventSchema,
  [KAFKA_TOPICS.COMPLETED]: IngestionCompletedEventSchema,
  [KAFKA_TOPICS.FAILED]: IngestionFailedEventSchema,
  [KAFKA_TOPICS.DLQ]: IngestionDlqEventSchema
};

export function buildIngestionRequestedEvent({
  eventId = crypto.randomUUID(),
  ingestionId = `ING-${crypto.randomUUID().slice(0, 12).toUpperCase()}`,
  datasetType,
  sourceId,
  fileReference,
  isSynthetic = true,
  correlationId = crypto.randomUUID(),
  provenance = {},
  eventTimestamp = new Date().toISOString()
}) {
  return {
    eventId,
    eventType: KAFKA_EVENT_TYPES.REQUESTED,
    eventVersion: SUPPORTED_KAFKA_EVENT_VERSION,
    eventTimestamp,
    ingestionId,
    datasetId: datasetType,
    datasetType,
    sourceId,
    fileReference,
    isSynthetic,
    correlationId,
    provenance: {
      source: provenance.source || 'NEXUS LMIS Synthetic Pilot Generator (Punjab, Haryana, Delhi)',
      sourceType: provenance.sourceType || (isSynthetic ? 'synthetic_demo' : 'official_download'),
      reportingPeriod: provenance.reportingPeriod || '2025-01 to 2026-06',
      geographicCoverage: provenance.geographicCoverage || 'Punjab, Haryana, Delhi (12 Pilot Districts)',
      isSynthetic
    }
  };
}

/**
 * Reusable KafkaJS producer handling connection lifecycle, strict Zod contract validation,
 * deterministic keying, failure classification, and clean shutdown.
 */
export class KafkaProducerService {
  constructor({ kafkaClient, producer, metrics, log = logger } = {}) {
    this.kafkaClient = kafkaClient || (!producer ? createKafkaClient() : null);
    this.producer = producer || this.kafkaClient.producer({ allowAutoTopicCreation: false });
    this.metrics = metrics || new IngestionMetricsTracker();
    this.log = log;
    this.connected = false;
    this.connectPromise = null;
  }

  async connect() {
    if (this.connected) return;
    if (!this.connectPromise) {
      this.connectPromise = this.producer
        .connect()
        .then(() => {
          this.connected = true;
          this.log.info('Kafka producer connected');
        })
        .catch((error) => {
          this.connectPromise = null;
          this.connected = false;
          throw new KafkaInfrastructureError('producer.connect', error.message, error);
        });
    }
    await this.connectPromise;
  }

  async disconnect() {
    this.connectPromise = null;
    if (!this.connected) return;
    this.connected = false;
    await this.producer.disconnect().catch((err) => {
      this.log.warn('Kafka producer disconnect warning', { reason: err.message });
    });
    this.log.info('Kafka producer disconnected');
  }

  /**
   * Validates an event payload against its canonical topic schema and publishes it synchronously
   * awaiting broker acknowledgement (acks=-1 via KafkaJS default).
   */
  async publishEvent({ topic, event, key }) {
    const schema = TOPIC_SCHEMAS[topic];
    if (!schema) {
      throw new Error(`Unsupported target Kafka topic: ${topic}`);
    }

    const validatedEvent = parseVersionedKafkaEvent(schema, event);
    const messageKey = String(
      key || validatedEvent.ingestionId || validatedEvent.originalEventId || validatedEvent.eventId
    );

    await this.connect();

    try {
      const metadata = await this.producer.send({
        topic,
        messages: [
          {
            key: messageKey,
            value: JSON.stringify(validatedEvent),
            headers: {
              eventType: validatedEvent.eventType,
              eventVersion: String(validatedEvent.eventVersion),
              correlationId: String(validatedEvent.correlationId || '')
            }
          }
        ]
      });

      this.metrics.recordPublishSuccess();
      const firstAck = Array.isArray(metadata) ? metadata[0] : metadata;

      this.log.info('Published Kafka ingestion event', {
        topic,
        eventType: validatedEvent.eventType,
        eventId: validatedEvent.eventId,
        ingestionId: validatedEvent.ingestionId || null,
        correlationId: validatedEvent.correlationId || null,
        partition: firstAck?.partition ?? null,
        offset: firstAck?.baseOffset ?? null
      });

      return {
        status: 'published',
        topic,
        eventId: validatedEvent.eventId,
        ingestionId: validatedEvent.ingestionId || null,
        correlationId: validatedEvent.correlationId || null,
        partition: firstAck?.partition ?? null,
        offset: firstAck?.baseOffset ?? null
      };
    } catch (error) {
      this.metrics.recordPublishFailure();
      this.log.error('Failed to publish Kafka ingestion event', {
        topic,
        eventId: validatedEvent.eventId,
        ingestionId: validatedEvent.ingestionId || null,
        correlationId: validatedEvent.correlationId || null,
        reason: error.message
      });
      throw new KafkaInfrastructureError('producer.send', error.message, error);
    }
  }

  async publishIngestionRequested(input) {
    const event = buildIngestionRequestedEvent(input);
    const publishMeta = await this.publishEvent({
      topic: KAFKA_TOPICS.REQUESTED,
      event,
      key: event.ingestionId
    });
    return {
      ...publishMeta,
      event
    };
  }
}
