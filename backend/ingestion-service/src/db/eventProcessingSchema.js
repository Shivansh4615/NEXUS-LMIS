export const KAFKA_EVENT_COLLECTIONS = Object.freeze({
  EVENT_PROCESSING_RECORDS: 'event_processing_records'
});

export const KAFKA_EVENT_INDEXES = {
  [KAFKA_EVENT_COLLECTIONS.EVENT_PROCESSING_RECORDS]: [
    { key: { eventId: 1 }, name: 'uniq_event_id', unique: true },
    { key: { ingestionId: 1, status: 1 }, name: 'idx_evt_ingestion_status' },
    { key: { status: 1, receivedAt: -1 }, name: 'idx_evt_status_received' },
    { key: { correlationId: 1 }, name: 'idx_evt_correlation' }
  ]
};

export const KAFKA_EVENT_VALIDATORS = {
  [KAFKA_EVENT_COLLECTIONS.EVENT_PROCESSING_RECORDS]: {
    $jsonSchema: {
      bsonType: 'object',
      additionalProperties: true,
      required: [
        'eventId',
        'ingestionId',
        'datasetId',
        'status',
        'attemptCount',
        'receivedAt',
        'correlationId',
        'isSynthetic'
      ],
      properties: {
        eventId: { bsonType: 'string', minLength: 4 },
        ingestionId: { bsonType: 'string', minLength: 4 },
        datasetId: { bsonType: 'string', minLength: 1 },
        status: { enum: ['received', 'processing', 'completed', 'failed', 'dlq'] },
        attemptCount: { bsonType: ['int', 'long', 'double'], minimum: 0 },
        receivedAt: { bsonType: 'date' },
        processingStartedAt: { bsonType: ['date', 'null'] },
        processingLeaseExpiresAt: { bsonType: ['date', 'null'] },
        completedAt: { bsonType: ['date', 'null'] },
        failedAt: { bsonType: ['date', 'null'] },
        lastErrorCode: { bsonType: ['string', 'null'] },
        lastErrorMessage: { bsonType: ['string', 'null'] },
        dlqTopic: { bsonType: ['string', 'null'] },
        dlqPublishedAt: { bsonType: ['date', 'null'] },
        replayCount: { bsonType: ['int', 'long', 'double'], minimum: 0 },
        correlationId: { bsonType: 'string', minLength: 4 },
        isSynthetic: { bsonType: 'bool' },
        cacheInvalidationPending: { bsonType: ['bool', 'null'] },
        cacheInvalidatedAt: { bsonType: ['date', 'null'] },
        completionPublishPending: { bsonType: ['bool', 'null'] },
        completionPublishedAt: { bsonType: ['date', 'null'] },
        completionEventPayload: { bsonType: ['object', 'null'] },
        resultSummary: { bsonType: ['object', 'null'] }
      }
    }
  }
};
