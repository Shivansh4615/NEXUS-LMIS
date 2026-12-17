# Event-Driven Kafka Ingestion Architecture — NEXUS LMIS

This document specifies the Day 7 Apache Kafka (KRaft) event-driven ingestion pipeline connecting the API Gateway, Kafka topics, `backend/ingestion-service` worker consumers, MongoDB idempotency tracking, bounded retries, dead-letter queue (DLQ) recovery, and observability.

---

## 1. End-to-End Architecture & Service Boundaries

```text
Authorized Client (admin | planner | training_provider)
   │  POST /api/ingestion/requests (datasetType + approved fileReference)
   ▼
API Gateway (:5000) — Zod + RBAC (authenticate + authorize) + KafkaProducerService
   │  Publishes validated eventVersion=1 JSON keyed by ingestionId
   ▼
Apache Kafka 3.8.1 KRaft (nexus.ingestion.requested)
   │  At-least-once consumer group: nexus-ingestion-workers (autoCommit=false)
   ▼
Ingestion Service Worker (KafkaIngestionConsumer)
   ├─ 1. Parse & Validate versioned Zod schema (rejects v != 1 or bulk payloads -> DLQ)
   ├─ 2. Atomic Lease Claim in MongoDB `event_processing_records` (unique `eventId`)
   ├─ 3. Emit `nexus.ingestion.processing`
   ├─ 4. Resolve safe `fileReference` inside `data/{sample,raw,processed}` (blocks traversal)
   ├─ 5. Run existing `ingestCsvFile` pipeline + `dedupKey` `$setOnInsert` bulkWrite
   ├─ 6. Update `event_processing_records` -> `completed`
   ├─ 7. Emit `nexus.ingestion.completed`
   └─ 8. Commit Kafka partition offset (after step 6 & 7 succeed)
```

- **Strict Boundary Separation:** No raw CSV payloads, passwords, tokens, or PII ever cross Kafka. Events carry only lightweight identifiers and approved dataset references.
- **Honest Processing Guarantees:** The pipeline implements **at-least-once Kafka delivery + idempotent MongoDB persistence**, never claiming cross-system two-phase commit (2PC) exactly-once execution across Kafka and MongoDB.

---

## 2. Kafka Topic Catalogue

Defined in [topics.js](../backend/ingestion-service/src/kafka/topics.js) (`ensureKafkaTopics`).

| Topic | Partitions (Local / Prod) | Replication (Local / Prod Rec.) | Partition Key | Retention | Producer | Consumer / Purpose |
|---|---|---|---|---|---|---|
| `nexus.ingestion.requested` | `3` | `1` *(single-broker dev)* / `3` | `ingestionId` | `7 days` | `api-gateway` / CLI | `ingestion-service` worker requests CSV ingestion |
| `nexus.ingestion.processing` | `3` | `1` / `3` | `ingestionId` | `7 days` | `ingestion-service` | Audit/observability stream emitted on worker claim |
| `nexus.ingestion.completed` | `3` | `1` / `3` | `ingestionId` | `14 days` | `ingestion-service` | Downstream Day 8 cache invalidation & Day 9+ forecasting triggers |
| `nexus.ingestion.failed` | `3` | `1` / `3` | `ingestionId` | `14 days` | `ingestion-service` | Alerting/monitoring on permanent failure or retry exhaustion |
| `nexus.ingestion.dlq` | `1` | `1` / `3` | `originalEventId \|\| ingestionId` | `30 days` | `ingestion-service` | Operator quarantine & replay (`replayDlq.js`) |

> **Important Local vs. Production Note:** The local `docker-compose.yml` deploys a single-node Apache Kafka KRaft broker (`replicationFactor: 1`). Single-broker replication does **not** provide production high availability or disk fault tolerance; staging/production deployments must run at least 3 brokers with `replicationFactor: 3` and `min.insync.replicas >= 2`.

### Partition Ordering Behavior
- Keying messages by `ingestionId` routes all lifecycle events for a given ingestion job to the same partition, preserving relative order between `requested`, `processing`, `completed`, and `failed`.
- When strict serialization across multiple uploads of the same dataset is desired, producers may supply `datasetType` as the override partition key.

---

## 3. Versioned Event Contracts & Schema Rules

Defined in [kafkaEventsSchema.js](../data/schemas/kafkaEventsSchema.js) with strict `.strict()` Zod objects (`SUPPORTED_KAFKA_EVENT_VERSION = 1`).

### Example `ingestion.requested` (v1)
```json
{
  "eventId": "f47ac10b-58cc-4372-a567-0e02b2c3d479",
  "eventType": "ingestion.requested",
  "eventVersion": 1,
  "eventTimestamp": "2026-12-17T12:00:00.000Z",
  "ingestionId": "ING-A1B2C3D4E5F6",
  "datasetId": "job_demand",
  "datasetType": "job_demand",
  "sourceId": "src-pilot-01",
  "fileReference": "pilot:job_demand",
  "isSynthetic": true,
  "correlationId": "corr-9e8f7d6c-1234-4abc-9def-0123456789ab",
  "provenance": {
    "source": "NEXUS LMIS Synthetic Pilot Generator (Punjab, Haryana, Delhi)",
    "sourceType": "synthetic_demo",
    "reportingPeriod": "2025-01 to 2026-06",
    "geographicCoverage": "Punjab, Haryana, Delhi (12 Pilot Districts)",
    "isSynthetic": true
  }
}
```

### Contract Enforcement Rules
1. **Version Gate:** Messages with `eventVersion !== 1` throw `KafkaEventValidationError` (`UNSUPPORTED_EVENT_VERSION`) and route straight to `nexus.ingestion.dlq` without retries.
2. **File-Reference Security:** Only `pilot:<dataset>` aliases or relative `.csv` paths inside `sample/`, `raw/`, or `processed/` are permitted ([fileReferenceResolver.js](../backend/ingestion-service/src/kafka/fileReferenceResolver.js)). Path traversal (`..`), drive letters, null bytes, backslashes, symlinks escaping `data/`, and missing files are rejected cleanly.
3. **Provenance Consistency:** `isSynthetic` at the event root must equal `provenance.isSynthetic`; synthetic pilot data remains tagged `isSynthetic: true`, `sourceType: "synthetic_demo"`.
4. **Status Semantics (`accepted` vs `published` vs `completed`):** `POST /api/ingestion/requests` awaits Kafka broker ack (`acks=-1` default) and returns HTTP `202` with `eventStatus: "published"`, `processingStatus: "queued"`. Broker outages return HTTP `503` — the gateway never reports `accepted`/`published` when broker delivery fails.

---

## 4. Ordering Between MongoDB Writes, Event Publishing & Offset Commits

`KafkaIngestionConsumer` runs with **`autoCommit: false`** and executes operations in this exact order:

1. Validate JSON & v1 Zod schema (if invalid -> emit `failed` + `dlq`, record `dlq` in MongoDB, commit offset to unblock partition).
2. Execute atomic lease claim (`claimEvent`) in `event_processing_records`:
   - `already_completed` or `already_dlq`: log duplicate skip, skip CSV pipeline, commit offset cleanly.
   - `in_progress` (active unexpired lease held by peer worker): treat as transient conflict so retry backoff yields safely until completion or lease expiry.
   - `claimed`: increment `attemptCount`, set `processingLeaseExpiresAt = now + KAFKA_PROCESSING_LEASE_MS`.
3. Resolve safe `fileReference` and run `ingestCsvFile` using `MongoIngestionRepository` (`dedupKey` unique index + `$setOnInsert` bulkWrite).
4. Mark `event_processing_records.status = 'completed'` and persist `resultSummary`.
5. Publish `nexus.ingestion.completed`.
6. **Commit Kafka offset** via `consumer.commitOffsets([{ topic, partition, offset: nextOffset }])`.

### Crash Recovery Scenarios
- **Crash before step 4 (e.g., partial MongoDB batch inserted, offset uncommitted):** Lease expires (`processingLeaseExpiresAt <= now`), worker reclaims event on redelivery/restart, `ingestCsvFile` idempotently skips already-inserted rows via `dedupKey`, marks `completed`, publishes `completed`, and commits offset.
- **Crash after step 4, before step 6 (MongoDB completed, offset uncommitted):** Kafka redelivers message; `claimEvent` returns `already_completed`; worker skips pipeline and commits offset.

---

## 5. Error Classification, Exponential Backoff & DLQ Replay

- **Permanent Failures (`PermanentIngestionError`, no retry):** `INVALID_JSON_PAYLOAD`, `UNSUPPORTED_EVENT_VERSION`, `INVALID_EVENT_CONTRACT`, `UNSAFE_FILE_REFERENCE`, `UNAPPROVED_FILE_REFERENCE`, `DATASET_FILE_NOT_FOUND`, `CSV_HEADER_ERROR`. Routed immediately to `nexus.ingestion.dlq` and offset committed so poison pills never block partitions.
- **Transient Failures (`TransientIngestionError`, bounded retry):** `MONGO_CONNECTION_ERROR`, `DATABASE_OPERATION_ERROR`, `KAFKA_INFRASTRUCTURE_ERROR`, `EVENT_IN_PROGRESS`, socket/timeout errors (`ETIMEDOUT`, `ECONNRESET`, `ECONNREFUSED`).
- **Backoff Formula:** `min(KAFKA_RETRY_MAX_DELAY_MS, KAFKA_RETRY_BASE_DELAY_MS * 2^(attempt-1)) +/- 25% jitter`, bounded by `KAFKA_MAX_RETRIES` (default `3`).
- **DLQ Scrubbing:** [dlqService.js](../backend/ingestion-service/src/kafka/dlqService.js) redacts keys matching `password|secret|token|authorization|cookie|credential` (`[REDACTED]`) and omits any accidental bulk data keys before persisting DLQ envelopes containing `originalTopic`, `originalPartition`, `originalOffset`, `originalEventId`, `ingestionId`, `failureCode`, `failureReason`, `attemptCount`, and `failedAt`.

### Operator DLQ Inspection & Replay Procedure
```powershell
# 1. Inspect dead-lettered records in MongoDB
npm --prefix backend/ingestion-service run kafka:dlq:list

# 2. Fix underlying dataset / infrastructure / mapping issue

# 3. Replay specific event safely (resets event_processing_records to `received`, increments `replayCount`, republishes with REPLAY-* correlationId)
npm --prefix backend/ingestion-service run kafka:dlq:replay -- --event-id <originalEventId>
```

---

## 6. Observability & Health Checks

- Structured logs include `eventId`, `ingestionId`, `correlationId`, `topic`, `partition`, and `offset` without raw payloads or secrets.
- `IngestionMetricsTracker` records `eventsPublished`, `publishFailures`, `eventsConsumed`, `successfulIngestions`, `failedIngestions`, `duplicateEventsSkipped`, `retryCount`, `dlqCount`, and `averageProcessingDurationMs`.
- Kafka health checks:
  - `GET /api/ingestion/health` -> live Kafka admin `describeCluster()` + `listTopics()` probe (`200` when reachable, `503` when unreachable).
  - `GET /api/health?deep=true` -> includes `dependencies.kafka` alongside `intelligenceService` without impacting `/api/ready` or unrelated services when Kafka is absent in offline tests.
