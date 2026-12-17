import crypto from 'node:crypto';
import { INGESTION_KAFKA_TOPICS, getSharedKafkaClient } from '../config/kafka.js';
import { logger } from '../config/logger.js';
import { AppError } from '../utils/AppError.js';

export const SUPPORTED_EVENT_VERSION = 1;

/**
 * Publishes validated `ingestion.requested` commands strictly to `nexus.ingestion.requested`.
 * Never accepts caller-chosen topic names and never reports success before broker ack.
 */
export class IngestionProducerService {
  constructor({ kafkaClient, producer } = {}) {
    this.kafkaClient = kafkaClient || (!producer ? getSharedKafkaClient() : null);
    this.producer =
      producer || this.kafkaClient.producer({ allowAutoTopicCreation: true });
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
          logger.info('API Gateway Kafka ingestion producer connected');
        })
        .catch((err) => {
          this.connectPromise = null;
          this.connected = false;
          throw new AppError(
            'Kafka broker unavailable; ingestion event could not be published',
            503,
            'KAFKA_BROKER_UNAVAILABLE'
          );
        });
    }
    await this.connectPromise;
  }

  async disconnect() {
    this.connectPromise = null;
    if (!this.connected) return;
    this.connected = false;
    await this.producer.disconnect().catch((err) => {
      logger.warn('API Gateway Kafka producer disconnect warning', { reason: err.message });
    });
  }

  async publishIngestionRequest({
    datasetType,
    fileReference,
    sourceId = 'manual-api-trigger',
    isSynthetic = true,
    correlationId = crypto.randomUUID(),
    provenance = {}
  }) {
    const eventId = crypto.randomUUID();
    const ingestionId = `ING-${crypto.randomUUID().slice(0, 12).toUpperCase()}`;
    const eventTimestamp = new Date().toISOString();

    const event = {
      eventId,
      eventType: 'ingestion.requested',
      eventVersion: SUPPORTED_EVENT_VERSION,
      eventTimestamp,
      ingestionId,
      datasetId: datasetType,
      datasetType,
      sourceId,
      fileReference,
      isSynthetic,
      correlationId,
      provenance: {
        source:
          provenance.source || 'NEXUS LMIS Synthetic Pilot Generator (Punjab, Haryana, Delhi)',
        sourceType:
          provenance.sourceType || (isSynthetic ? 'synthetic_demo' : 'official_download'),
        reportingPeriod: provenance.reportingPeriod || '2025-01 to 2026-06',
        geographicCoverage:
          provenance.geographicCoverage || 'Punjab, Haryana, Delhi (12 Pilot Districts)',
        isSynthetic
      }
    };

    await this.connect();

    try {
      const metadata = await this.producer.send({
        topic: INGESTION_KAFKA_TOPICS.REQUESTED,
        messages: [
          {
            key: ingestionId,
            value: JSON.stringify(event),
            headers: {
              eventType: event.eventType,
              eventVersion: String(event.eventVersion),
              correlationId: event.correlationId
            }
          }
        ]
      });

      const ack = Array.isArray(metadata) ? metadata[0] : metadata;

      logger.info('Published API ingestion request event to Kafka', {
        topic: INGESTION_KAFKA_TOPICS.REQUESTED,
        eventId,
        ingestionId,
        correlationId,
        datasetType,
        partition: ack?.partition ?? null,
        offset: ack?.baseOffset ?? null
      });

      return {
        accepted: true,
        eventStatus: 'published',
        processingStatus: 'queued',
        topic: INGESTION_KAFKA_TOPICS.REQUESTED,
        eventId,
        ingestionId,
        correlationId,
        partition: ack?.partition ?? null,
        offset: ack?.baseOffset ?? null
      };
    } catch (err) {
      logger.error('Failed to publish API ingestion request event', {
        topic: INGESTION_KAFKA_TOPICS.REQUESTED,
        eventId,
        ingestionId,
        correlationId,
        reason: err.message
      });
      throw new AppError(
        'Kafka broker unavailable; ingestion event was not published',
        503,
        'KAFKA_PUBLISH_FAILED'
      );
    }
  }
}
