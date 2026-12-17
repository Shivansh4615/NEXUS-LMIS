# Database & Caching Design — NEXUS LMIS

## 1. Storage Engine Overview

NEXUS LMIS uses **MongoDB 7.0** as its primary operational and analytical document store, paired with **Redis 7.4** for low-latency caching and distributed API rate limiting.

## 2. Canonical Domain Collections, Validators & Indexes (Days 2–4 Implemented in `backend/ingestion-service`)

All **14 canonical collections** (10 core ingestion/taxonomy collections from Day 2 + 4 Day 3 reference/audit collections) are defined in [collections.js](file:///d:/NEXUS%20LMIS/backend/ingestion-service/src/constants/collections.js), protected by strict MongoDB `$jsonSchema` document validators in [collectionValidators.js](file:///d:/NEXUS%20LMIS/backend/ingestion-service/src/constants/collectionValidators.js), and initialized/migrated idempotently via [mongoSetupService.js](file:///d:/NEXUS%20LMIS/backend/ingestion-service/src/services/mongoSetupService.js) and [migrationService.js](file:///d:/NEXUS%20LMIS/backend/ingestion-service/src/services/migrationService.js), aligned with modular Zod schemas in `data/schemas/`.

> **Strict Domain Separation Rules (Enforced by both Zod & MongoDB `$jsonSchema`):**
> - **Job Vacancies (`job_postings`) ≠ Employed Workers**
> - **Training Seats (`training_capacity`) ≠ Certified Candidates**
> - **Certified Candidates ≠ Available Job Seekers** (`skilled_candidates` requires five separated non-negative integer counters: `certifiedCandidatesCount`, `trainingGraduatesCount`, `availableJobSeekersCount`, `activelySeekingCount`, and `employedWorkersCount`).

### Day 4 Hardening Summary
- **Database-Level `$jsonSchema` Enforcement (`validationLevel: 'strict'`, `validationAction: 'error'`):** Enforces required canonical fields, BSON integer/number types (`['int', 'long']`), non-negative counts (`minimum: 0`), enum constraints, ISO date / `YYYY-MM` period regexes, provenance metadata (`isSynthetic`, `sourceType`), and unverified nullable placeholder types across all 14 collections.
- **Query-Driven Index Optimization (51 Custom Indexes / 65 Total with `_id_`):**
  - Replaced `sparse: true` indexes on nullable `lgdCode` and `ncoCode` fields with **`partialFilterExpression: { <field>: { $type: 'string' } }`** so unverified `null` placeholders are excluded from index storage and partial uniqueness can be safely enforced once real LGD strings arrive.
  - Added state/sector/period & status/district compound indexes eliminating baseline `COLLSCAN` plans identified with `explain('executionStats')` (`idx_job_state_sector_date`, `idx_cap_state_period_sector`, `idx_cap_sector_period_district`, `idx_cand_state_period_sector`, `idx_cand_sector_period`, `idx_cand_status_district_period`).
  - Upgraded status indexes on `ingestion_jobs` (`idx_ingestion_status_started`) and `normalization_jobs` (`idx_norm_status_started`) with descending `startedTimestamp: -1` to sort job histories without in-memory scans.
- **Connection Pooling, Lifecycle & Idempotent Migrations:** Pooled singleton `MongoClient` configuration (`maxPoolSize`, `minPoolSize`, `maxIdleTimeMS`, `connectTimeoutMS`, `serverSelectionTimeoutMS`, `socketTimeoutMS`), credential-redacted error reporting, `SIGINT`/`SIGTERM` cleanup, pre-migration existing-document validation, and reversible rollback helpers (`npm run db:migrate`, `npm run db:migrate:rollback`, `npm run db:audit`).

### Collection Specifications

| Collection | Primary Identifier | Key Fields & Relationships | Indexes (`uniq_*` / compound / `partial`) |
| :--- | :--- | :--- | :--- |
| **`districts`** | `districtId` | `country`, `countryCode`, `state`, `stateId`, `parentStateCode`, `lgdCode` (nullable), `lgdVerified`, `verificationStatus` | `uniq_district_id` (`{ districtId: 1 }` unique), `idx_state_district` (`{ stateId: 1, district: 1 }`), `idx_lgd_code_partial` (`{ lgdCode: 1 }` unique partial `$type: 'string'`) |
| **`sectors`** | `sectorId` | `name`, `description`, `parentSectorId` (nullable), `source`, `verificationStatus` | `uniq_sector_id` (`{ sectorId: 1 }` unique), `uniq_sector_name` (`{ name: 1 }` unique) |
| **`trades`** | `tradeId` | `tradeName`, `sectorId` (ref `sectors`), `relatedSkills[]`, `ncoCode` (nullable), `ncoVerified`, `nsqfLevel` (1–10 nullable), `nsqfVerified`, `source`, `verificationStatus` | `uniq_trade_id` (`{ tradeId: 1 }` unique), `idx_sector_trade_name` (`{ sectorId: 1, tradeName: 1 }`), `idx_nco_code_partial` (`{ ncoCode: 1 }` partial `$type: 'string'`) |
| **`job_postings`** | `jobRecordId` | `employerId`, `jobTitle`, `sectorId`, `tradeId`, `districtId`, `state`, `vacancyCount`, `employmentType`, `postingDate`, `dedupKey`, `provenance`, `isSynthetic`, `sourceType` | `uniq_job_record_id`, `uniq_job_dedup_key`, `idx_job_district_trade_date`, `idx_job_sector_state_date`, `idx_job_state_sector_date`, `idx_job_provenance` |
| **`training_centres`** | `trainingCentreId` | `centreName`, `centreType`, `districtId`, `state`, `sectorIds[]`, `source`, `sourceType`, `isSynthetic` | `uniq_training_centre_id` (`{ trainingCentreId: 1 }` unique), `idx_centre_district_type` (`{ districtId: 1, centreType: 1 }`) |
| **`training_capacity`** | `capacityRecordId` | `trainingCentreId`, `districtId`, `sectorId`, `tradeId`, `availableSeats`, `enrolledCandidates`, `completedCandidates`, `placementCount`, `reportingPeriod` (`YYYY-MM`), `dedupKey`, `provenance`, `isSynthetic` | `uniq_capacity_record_id`, `uniq_capacity_dedup_key`, `idx_cap_district_trade_period`, `idx_cap_state_period_sector`, `idx_cap_sector_period_district`, `idx_cap_centre_period`, `idx_cap_provenance` |
| **`skilled_candidates`** | `recordId` | `districtId`, `sectorId`, `tradeId`, `qualification`, `certificationStatus`, `availabilityStatus`, separated counters (`certifiedCandidatesCount`, `trainingGraduatesCount`, `availableJobSeekersCount`, `activelySeekingCount`, `employedWorkersCount`), `reportingPeriod`, `dedupKey`, `isSynthetic` | `uniq_candidate_record_id`, `uniq_candidate_dedup_key`, `idx_cand_district_trade_period`, `idx_cand_state_period_sector`, `idx_cand_sector_period`, `idx_cand_status_district_period`, `idx_cand_provenance` |
| **`historical_demand`** | `snapshotId` | `reportingPeriod` (`YYYY-MM`), `state`, `districtId`, `sectorId`, `tradeId`, `jobVacanciesCount`, `trainingSeatsCount`, `enrolledCandidatesCount`, `certifiedCandidatesCount`, `availableJobSeekersCount`, `employedWorkersCount`, `dedupKey`, `isSynthetic` | `uniq_snapshot_id`, `uniq_hist_dedup_key`, `idx_hist_district_trade_period` (`{ districtId: 1, tradeId: 1, reportingPeriod: 1 }`), `idx_hist_sector_period`, `idx_hist_state_period` |
| **`data_sources`** | `sourceId` | `sourceName`, `officialUrl`, `sourceType`, `licence`, `retrievalTimestamp`, `reportingPeriod`, `geographicCoverage`, `dataFormat`, `verificationStatus`, `isSynthetic` | `uniq_source_id` (`{ sourceId: 1 }` unique), `idx_source_type_verification` (`{ sourceType: 1, verificationStatus: 1 }`) |
| **`ingestion_jobs`** | `ingestionId` | `source`, `fileName`, `datasetType`, `startedTimestamp`, `completedTimestamp`, `recordsProcessed`, `recordsAccepted`, `recordsRejected`, `duplicatesSkipped`, `errorSummary[]`, `processingStatus` | `uniq_ingestion_id` (`{ ingestionId: 1 }` unique), `idx_ingestion_type_started`, `idx_ingestion_status_started` (`{ processingStatus: 1, startedTimestamp: -1 }`) |
| **`geography_reference`** *(Day 3)* | `districtId` | `referenceId`, `stateId`, `canonicalCountry`, `canonicalState`, `canonicalDistrict`, `aliases[]`, `lgdCode`, `lgdVerified`, `source`, `retrievalDate`, `version`, `verificationStatus` | `uniq_ref_district_id` (`{ districtId: 1 }` unique), `idx_ref_state_district`, `idx_ref_lgd_code_partial` (`{ lgdCode: 1 }` unique partial `$type: 'string'`) |
| **`sector_reference`** *(Day 3)* | `sectorId` | `referenceId`, `canonicalName`, `aliases[]`, `parentSectorId`, `source`, `retrievalDate`, `version`, `verificationStatus` | `uniq_ref_sector_id` (`{ sectorId: 1 }` unique), `uniq_ref_sector_name` (`{ canonicalName: 1 }` unique) |
| **`trade_reference`** *(Day 3)* | `tradeId` | `referenceId`, `sectorId`, `canonicalTradeName`, `occupationName`, `aliases[]`, `ncoCode`, `ncoVerified`, `nsqfLevel`, `nsqfVerified`, `source`, `retrievalDate`, `version`, `verificationStatus` | `uniq_ref_trade_id` (`{ tradeId: 1 }` unique), `idx_ref_sector_trade`, `idx_ref_nco_code_partial` (`{ ncoCode: 1 }` partial `$type: 'string'`) |
| **`normalization_jobs`** *(Day 3)* | `normalizationId` | `datasetType`, `sourceFile`, `outputFile`, `totalRecords`, `normalizedRecords`, `partiallyNormalizedRecords`, `rejectedRecords`, resolution/warning counts, `referenceVersion`, `isSynthetic`, `status` | `uniq_normalization_id` (`{ normalizationId: 1 }` unique), `idx_norm_type_started`, `idx_norm_status_started` (`{ status: 1, startedTimestamp: -1 }`) |

### Time-Series & Partial Index Query Notes
- `historical_demand` uses `{ districtId: 1, tradeId: 1, reportingPeriod: 1 }` ascending on `reportingPeriod` (`YYYY-MM`) so future Worker Thread forecasting pipelines can stream chronologically ordered 12–24 month series without in-memory sorting.
- All transactional ingestion collections enforce a unique SHA-256 `dedupKey` index paired with `$setOnInsert` bulk upserts for database-level idempotency.
- Partial LGD/NCO indexes use `partialFilterExpression: { <field>: { $type: 'string' } }`; queries targeting them should include `$type: 'string'` in the filter predicate so MongoDB's planner selects `IXSCAN` when partial conditions apply.

## 3. Intelligence Service Metadata Collection (Days 1 & 4)

### `system_metadata` (Managed via `SystemMetadataRepository` & Day 4 Migrations)
Tracks dataset ingestion timestamps, schema migration markers (`schema_migration_day_04`), model version metadata, and system execution markers (`key`, `value`, `updatedAt`) using pooled singleton connections in [mongo.js](file:///d:/NEXUS%20LMIS/backend/intelligence-service/src/config/mongo.js) and validated accessors in [systemMetadataRepository.js](file:///d:/NEXUS%20LMIS/backend/intelligence-service/src/repositories/systemMetadataRepository.js).

## 4. Authentication & Refresh Token Collections (Day 6 Implemented in `backend/api-gateway`)

Defined in [authSchemas.js](../backend/api-gateway/src/db/authSchemas.js) and managed via idempotent/reversible migrations in [authMigration.js](../backend/api-gateway/src/db/authMigration.js) (`npm run --prefix backend/api-gateway db:migrate:auth`):

| Collection | Primary Identifier | Key Fields | Indexes (`uniq_*` / partial / TTL) |
| :--- | :--- | :--- | :--- |
| **`users`** | `userId` | `email` (lowercased), `name`, `passwordHash` (bcrypt or `null` for Google-only), `role` (`admin` \| `planner` \| `analyst` \| `training_provider`), `authProviders[]`, `googleSub` (nullable), `emailVerified`, `isActive`, `lastLoginAt`, `createdAt`, `updatedAt` | `uniq_user_id` (`{ userId: 1 }` unique), `uniq_user_email` (`{ email: 1 }` unique), `uniq_user_google_sub_partial` (`{ googleSub: 1 }` unique partial `$type: 'string'`), `idx_user_role_active` (`{ role: 1, isActive: 1 }`) |
| **`refresh_tokens`** | `tokenId` | `tokenFamilyId`, `userId`, `tokenHash` (SHA-256 hex digest only — never raw tokens), `expiresAt`, `createdAt`, `revokedAt` (nullable), `revokedReason` (nullable), `replacedByTokenId` (nullable), `userAgent`, `ipAddress` | `uniq_refresh_token_id` (`{ tokenId: 1 }` unique), `uniq_refresh_token_hash` (`{ tokenHash: 1 }` unique), `idx_refresh_user_active` (`{ userId: 1, revokedAt: 1, expiresAt: -1 }`), `idx_refresh_family_revoked` (`{ tokenFamilyId: 1, revokedAt: 1 }`), `idx_refresh_expires_ttl` (`{ expiresAt: 1 }`, `expireAfterSeconds: 0`) |

- Strict MongoDB `$jsonSchema` validators (`validationLevel: 'strict'`, `validationAction: 'error'`) enforce `^[a-f0-9]{64}$` SHA-256 hashes on `refresh_tokens`, role enums, nullable types, and automatic TTL expiration cleanup (`expireAfterSeconds: 0`).

## 5. Event Processing & Idempotency Tracking Collection (Day 7 Implemented in `backend/ingestion-service`)

Defined in [eventProcessingSchema.js](../backend/ingestion-service/src/db/eventProcessingSchema.js) and managed via additive, reversible migrations in [eventMigration.js](../backend/ingestion-service/src/db/eventMigration.js) (`npm run db:migrate:events`, `npm run db:migrate:events:rollback`, `npm run db:audit:events`) without modifying Day 4's 14 collections or Day 6's 2 auth collections:

| Collection | Primary Identifier | Key Fields | Indexes (`uniq_*` / compound) |
| :--- | :--- | :--- | :--- |
| **`event_processing_records`** | `eventId` | `ingestionId`, `datasetId`, `status` (`received` \| `processing` \| `completed` \| `failed` \| `dlq`), `attemptCount`, `receivedAt`, `processingStartedAt`, `processingLeaseExpiresAt`, `completedAt`, `failedAt`, `lastErrorCode`, `lastErrorMessage`, `dlqTopic`, `dlqPublishedAt`, `replayCount`, `correlationId`, `isSynthetic`, `resultSummary` | `uniq_event_id` (`{ eventId: 1 }` unique), `idx_evt_ingestion_status` (`{ ingestionId: 1, status: 1 }`), `idx_evt_status_received` (`{ status: 1, receivedAt: -1 }`), `idx_evt_correlation` (`{ correlationId: 1 }`) |

- Strict MongoDB `$jsonSchema` validator (`validationLevel: 'strict'`, `validationAction: 'error'`) enforces atomic lease tracking, prevents duplicate processing of redelivered Kafka `eventId`s, and supports safe crash recovery and operator DLQ replay.

## 6. Planned Collections (Upcoming Phases)

- `forecasts`: Generated future demand projections, confidence intervals, model metadata.
- `recommendations`: Ranked seat expansion/reduction recommendations with severity scores and rationale.

## 7. Redis Keyspace Plan (Upcoming Caching Phase)

Configured with `maxmemory 256mb` and `allkeys-lru` eviction in `infrastructure/redis/redis.conf`:
- `lmis:dash:{scope}:{hash}` — Cached national/state/district dashboard summaries (configurable TTL).
- `lmis:forecast:{district}:{trade}` — Cached forecast responses invalidated on new model runs.
- `lmis:ratelimit:{ip_or_user}` — Sliding-window/token-bucket distributed rate-limit counters.
