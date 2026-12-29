# Changelog

All notable changes to **NEXUS LMIS** are documented in this file.

## [1.0.0] - Day 12 Release Preparation (Pre-Tag Integration Candidate)

> Release tag `v1.0.0` and GitHub release are intentionally **not** published yet; pending final review and approval.

### Added
- **Prometheus Instrumentation (`prom-client`):** Dedicated internal `/metrics` endpoints across `api-gateway` (`:5000`), `intelligence-service` (`:8081`), and `ingestion-worker` (`:9100`) with bounded, low-cardinality normalized route labels (zero PII/tokens/IDs). Public Nginx explicitly blocks `/metrics` and `/internal/` with `404`.
- **Observability Stack (`--profile monitoring`):** Pinned `prom/prometheus:v2.55.1` (`:9090` localhost-only) with 6 validated alerting rules (`infrastructure/prometheus/alerts.yml`) and pinned `grafana/grafana:11.4.0` (`:3001` localhost-only) auto-provisioning Prometheus datasource and **NEXUS LMIS — System Operations** dashboard.
- **Persistent Kafka Ingestion Worker (`--profile worker`):** Non-root `backend/ingestion-service/Dockerfile`, internal ops HTTP server (`/health`, `/ready`, `/metrics`), read-only `./data/sample` mount, and graceful `SIGTERM`/`SIGINT` shutdown.
- **Kafka & Redis Reliability:** Attempt-count **lease fencing** on `markCompleted` and `markRetryableFailure`, durable **completion-event publication recovery** (`completionPublishPending`, deterministic `eventId`, `completionEventPayload`), and bounded non-overlapping periodic recovery sweep (`runRecoverySweep`, `startRecoveryLoop`).
- **Production Hardening:** Non-root `USER node` across all backend Dockerfiles, `.env.production.example` placeholder template, expanded GitHub Actions CI validating all 5 Compose combinations + `promtool check config` / `check rules` + workspace lint, `docs/observability-and-runbook.md`, and `docs/demonstration-guide.md`.

### Security Fixes
- **Cookie-level refresh/logout race fix:** `AuthService.logout()` now revokes the entire `tokenFamilyId` (`revokeFamily(..., 'logout')`), and `MongoRefreshTokenRepository` / `InMemoryRefreshTokenRepository` include `'logout'` in pre-/post-insert rotation fences so delayed concurrent `Set-Cookie` refresh responses cannot resurrect a logged-out session (without affecting subsequent legitimate logins).

## [0.11.0] - Day 11: Geographical Intelligence, Google Sign-In UI, Alerts, Recommendations & Data Sources

### Added
- **Geographical Intelligence (`/geography`):** Responsive Leaflet + React Leaflet marker-based map using approximate administrative HQ reference coordinates (`districtCoordinates.js`, `© OpenStreetMap contributors`), 8 real backend metric layers, reset India / pilot coverage buttons, state→district drilldown panel, accessible keyboard-selectable table, and cross-workspace filter-preserving links (Leaflet CSS/JS lazy-split into `map-*.js` so it never loads on `/login`).
- **Google Identity Services UI:** Official `GoogleSignInButton.jsx` integrated into `/login` and `/register` wired to `authenticateWithGoogleIdToken()` / `POST /api/auth/google`, `VITE_GOOGLE_CLIENT_ID` build arg in `docker-compose.yml` & `frontend/Dockerfile`, honest unconfigured fallback, `authEpochRef` late-response guard on logout, `disableAutoSelect()`, and `docs/google-oauth-setup.md`. *(Live Google OAuth verification awaits real `GOOGLE_CLIENT_ID` / `VITE_GOOGLE_CLIENT_ID` credentials.)*
- **Alerts Console (`/alerts`):** Filterable, paginated read-only console displaying full-result summary counts, severity distribution, read-only detail panel, `isVerifiedRealWorldEmergency: false`, `supplyScenario`/`supplySource`, and zero fake acknowledge buttons.
- **Training Recommendations (`/recommendations`):** Planner workspace with priority/action/geography filters, explicit completion/placement denominators, `conditional_gross_seat_equivalent`, `netsOutInFlightCohorts: false`, human review disclaimer, and CWE-1236 formula-escaped current-page CSV export (`csvExport.js`).
- **Data Sources & Provenance (`/data-sources` + `GET /api/analytics/data-sources`):** Read-only authenticated & cached endpoint returning live MongoDB counts, period coverage, freshness timestamps, missing `expiryDate` counts, unverified LGD/NCO/NSQF status, `dataQualityScore: null`, and unconnected researched official Indian sources.
- Expanded Vitest & backend tests (`130/130` total workspace tests) and removed unused `UpcomingModulePage.jsx`.

## [0.10.0] - Day 10: Enterprise Frontend, Auth Foundation & Real Backend Integration

### Added
- Enterprise design system (`frontend/src/styles/tokens.css`, updated `tailwind.config.js`, original SVG `BrandLogo.jsx`, reusable UI/feedback/dashboard component library).
- In-memory JWT authentication & single-flight `HttpOnly` refresh-cookie session management (`apiClient.js`, `authService.js`, `AuthContext.jsx`, `ProtectedRoute.jsx`), `/login` and `/register` pages (zero refresh tokens in browser storage; Day 11 Google Sign-In hook prepared without fake buttons).
- Same-origin `/api` reverse proxy in `frontend/nginx.conf`, Vite dev proxy, `VITE_API_BASE_URL=/api` default in `frontend/Dockerfile` and `docker-compose.yml` (zero hardcoded `localhost:5000` in production bundles).
- TanStack Query v5 server-state management (`lmisService.js`) and URL-synced dependent global filter system (`FilterContext.jsx`, `FilterBar.jsx`: `state → district`, `sector → trade`).
- Lazy-loaded pages: `OverviewPage`, `LabourDemandPage`, `SkillSupplyPage`, `ForecastingPage` (3m/6m, solid blue historical / dashed teal forecast / exploratory uncalibrated band, `h=1/3/6` rolling-origin metrics, retrospective disclosure), `SkillGapsPage` (observed vs forecast, prior-period assumption labeling, heuristic mismatch disclaimer), `SettingsPage`, and honest `UpcomingModulePage` stubs for Day 11 routes.
- Expanded Vitest suite (`8/8` frontend tests, `120/120` total workspace tests) and `docs/frontend-architecture.md`.

## [0.9.0] - Day 9: Forecasting, Demand-Supply Gaps, Alerts & Training Recommendations

### Added
- Pure-JavaScript forecasting & decision engine inside `backend/intelligence-service/src/intelligence/` (`timeSeriesPrep.js`, `forecastModels.js`, `evaluation.js`, `forecastEngine.js`, `gapEngine.js`, `alertEngine.js`, `recommendationEngine.js`) per `ADR-015` (deferring Python microservice until `≥24–36` months of real data exist).
- Five explainable baselines (`naive`, `moving-average`, `ses`, `linear-trend`, `holt-trend` damped `φ=0.90`) for 3- and 6-month horizons with chronological rolling-origin validation (`MAE`, `RMSE`, `WAPE`, safe `MAPE`), non-negative clamping, retrospective cutoff flags (`isRetrospective: true`), and 90% residual-based prediction intervals (explicit `null` when unsupported).
- Strictly comparable gap engine (`jobDemandVacancies - availableJobSeekers`, keeping training seats, certified candidates, graduates, actively seeking, and employed workers separate; `constant-supply-assumption` for forecast gaps), deterministic shortage/oversupply ranking, 7 deduplicated alert rules (`alertRuleVersion: 1.0.0`), and advisory training recommendations (`advisoryOnly: true`, `requiresHumanPlannerReview: true`) using observed completion × placement yield.
- `ForecastRepository`, `IntelligenceDecisionService`, `decisionValidator`, `decisionController`, and 8 `/internal/*` endpoints in `backend/intelligence-service`, proxied via JWT-authenticated, RBAC-protected, rate-limited, Redis-cached Gateway endpoints (`/api/forecasts`, `/api/forecasts/demand`, `/api/forecasts/models`, `/api/analytics/gaps`, `/api/analytics/shortages`, `/api/analytics/oversupply`, `/api/alerts`, `/api/recommendations`).
- Extended Redis cache scopes and post-ingestion invalidation (`gaps`, `alerts`, `recommendations` alongside `forecast`) across `backend/api-gateway` and `backend/ingestion-service`.
- 12 new offline unit & API tests (`113/113` total: `52/52` ingestion, `22/22` intelligence, `37/37` api-gateway, `2/2` frontend), `docs/forecasting-methodology.md`, `ADR-015`, and updated `docs/api-documentation.md`, `docs/development-roadmap.md`, and `README.md`.

## [0.8.0] - Day 8: Redis Caching, Distributed Rate Limiting & Intelligence Aggregation APIs

### Added
- Singleton official `redis` client lifecycle (`backend/api-gateway/src/config/redis.js`), credential redaction, bounded exponential reconnect, ping diagnostics inside `GET /api/health?deep=true`, and graceful shutdown.
- Versioned Redis cache service (`cacheService.js`, `0`-indexed `nexus:ver:<scope>` atomic `INCR` invalidation with zero `KEYS *` scans), normalized filter hashing, JSON envelope validation with corrupt-entry eviction, single-flight stampede guard, and Express `cacheMiddleware.js` (`X-Cache: HIT | MISS | BYPASS`).
- Post-ingestion Redis namespace invalidator (`backend/ingestion-service/src/kafka/cacheInvalidator.js`) triggered strictly after successful MongoDB `event_processing_records` completion (never on DLQ or upload request).
- Atomic Redis Lua distributed rate limiting (`INCR` + `PEXPIRE` + `PTTL`) across `auth`, `ingestion`, `analytics_read`, and `api` tiers with `RateLimit-*`/`Retry-After` headers, `TRUST_PROXY=false` spoof resistance, and bounded `10,000`-key in-memory fallback when Redis is unavailable.
- 8 MongoDB aggregation pipeline APIs in `backend/intelligence-service` (`/internal/overview`, `/geography`, `/geography/:stateId/districts`, `/districts/:districtId`, `/sectors`, `/sectors/:sectorId`, `/trades`, `/trades/:tradeId`) preserving separated demand/capacity/certified/graduate/seeker/active/employed metrics, unverified `null` LGD/NCO/NSQF codes, and synthetic provenance, proxied via cached Gateway `/api/analytics/*` routes with `x-correlation-id` forwarding and timeout handling.
- 10 new unit tests (`100/100` offline total: `51/51` ingestion, `12/12` intelligence, `35/35` api-gateway, `2/2` frontend), live 8-endpoint Redis cache benchmark (`0.23–0.47 ms` Redis GET, `83.33%` hit ratio, `2.7x–10.6x` speedup), live `INCR` invalidation and Redis restart verification, `docs/redis-caching.md`, and `ADR-014`.

## [0.7.0] - Day 7: Apache Kafka Event-Driven Ingestion, Idempotency & DLQ

### Added
- Versioned Zod Kafka event contracts (`eventVersion: 1`) for `ingestion.requested`, `ingestion.processing`, `ingestion.completed`, `ingestion.failed`, and `ingestion.dlq` in `data/schemas/kafkaEventsSchema.js`, strictly banning raw CSV blobs, PII, path traversal (`..`), and unsupported event versions.
- Kafka KRaft topic topology (`ensureKafkaTopics`), approved file-reference path resolver (`resolveApprovedFileReference`), bounded exponential-backoff + jitter retry policy (`executeWithRetry`), metrics tracker (`IngestionMetricsTracker`), `KafkaProducerService`, `KafkaIngestionConsumer`, and sanitized DLQ / operator replay tooling (`replayDlq.js`) under `backend/ingestion-service/src/kafka/`.
- MongoDB `event_processing_records` collection with strict `$jsonSchema` validator, 4 indexes (`uniq_event_id`, `idx_evt_ingestion_status`, `idx_evt_status_received`, `idx_evt_correlation`), atomic lease claiming & crash-recovery repository (`MongoEventProcessingRepository`), and reversible migration CLI (`db:migrate:events`, `db:migrate:events:rollback`, `db:audit:events`).
- Protected API Gateway Kafka endpoints (`POST /api/ingestion/requests` with `202` queued semantics & RBAC `admin`/`planner`/`training_provider`, `GET /api/ingestion/events/:eventId`, and `GET /api/ingestion/health`), deep Kafka health reporting in `GET /api/health?deep=true`, and graceful Kafka producer shutdown in `backend/api-gateway`.
- Kafka dual-listener (`PLAINTEXT://kafka:9092` internal, `EXTERNAL://127.0.0.1:29092` local dev via `infrastructure/docker/docker-compose.dev.yml`) configuration preserving the 6-container stack and volumes.
- 17 new unit tests (`90/90` total offline unit tests: `49/49` ingestion, `9/9` intelligence, `30/30` api-gateway, `2/2` frontend), live Kafka + MongoDB end-to-end integration test (`test:integration:ingestion`), `docs/kafka-ingestion.md`, and `ADR-013`.

## [0.6.0] - Day 6: API Gateway Authentication, Authorization, JWT & Google OAuth 2.0

### Added
- Production-oriented authentication architecture under `backend/api-gateway/src/`: `controllers/authController.js`, `routes/authRoutes.js`, `services/authService.js`, `services/tokenService.js`, `services/googleAuthService.js`, `repositories/userRepository.js`, `repositories/refreshTokenRepository.js`, `schemas/authSchemas.js`, `constants/rbac.js`, `config/google.js`, `config/mongo.js`, `db/authSchemas.js`, and `db/authMigration.js`.
- Authentication endpoints: `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/google`, `POST /api/auth/refresh`, `POST /api/auth/logout`, and `GET /api/auth/me`, with isolated non-production RBAC verification probes under `/api/auth/rbac/*`.
- Bcryptjs password hashing, short-lived PII-free HS256 JWT access tokens (`issuer`/`audience`/`exp`), CSPRNG refresh tokens stored strictly as SHA-256 hashes in `refresh_tokens` with atomic rotation, token-family reuse revocation, and `HttpOnly; SameSite=Strict` cookie transport.
- Backend Google OAuth 2.0 ID-token verification (`google-auth-library` `OAuth2Client`) checking signature, `GOOGLE_CLIENT_ID` audience, issuer, expiration, and `email_verified === true`, with safe account creation/linking (never overwriting passwords or elevating privileges).
- RBAC roles (`admin`, `planner`, `analyst`, `training_provider`) and reusable `authenticate` / `authorize` middleware plus brute-force rate limiting (`express-rate-limit`).
- MongoDB `users` and `refresh_tokens` collections with strict `$jsonSchema` validators, 9 custom indexes (unique email, unique partial `googleSub`, unique `tokenHash`, TTL `expiresAt`), idempotent/reversible migrations (`db:migrate:auth`, `db:migrate:auth:rollback`, `db:audit:auth`), and `ADR-012`.
- 16 automated auth, RBAC, concurrency, CSRF/proxy, Google OAuth, and MongoDB auth-migration tests plus hardened env checks (`25/25` gateway tests, `37/37` ingestion, `9/9` intelligence, `2/2` frontend; `73/73` total workspace tests) and updated `docs/api-documentation.md`, `docs/database-design.md`, `docs/development-roadmap.md`, and `README.md`.
- Security review hardening: omitted raw `refreshToken` from JSON response bodies (strict `HttpOnly` cookie outbound), added post-insert family-compromise fence and `expiresAt` atomic guard to `rotateToken`, enforced `emailVerified` pre-takeover guard on Google email linking, added `TRUST_PROXY` control (`false` default) and `/logout` rate limit, and unconditionally refused placeholder/weak secrets when `NODE_ENV=production`.

## [0.5.0] - Day 5: Development Environment Setup, Infrastructure Readiness & Polyglot Strategy

### Added
- Root and per-service `.env.example` templates (`frontend/.env.example`, `backend/api-gateway/.env.example`, `backend/intelligence-service/.env.example`, `backend/ingestion-service/.env.example`) documenting dev, test, and production environment settings.
- Hardened startup environment validation (`parseEnv`, `EnvValidationError`) across `api-gateway`, `intelligence-service`, and `ingestion-service` with zero hardcoded passwords/secrets and safe error messages that never expose credentials, covered by 9 new unit tests (`36/36` ingestion, `9/9` intelligence, `9/9` gateway, `2/2` frontend).
- Unified workspace root `package.json` (`test`, `build`, `lint`, `compose:*`, `db:*`, `health:check`) and standardised `start`, `dev`, `test`, `lint`, `health:check`, and `health:ready` scripts across all four services without misrepresenting readiness checks as integration tests.
- Automated 6-container & infrastructure health verification script (`infrastructure/scripts/checkEnvironment.mjs`).
- Comprehensive developer onboarding and troubleshooting guide in `docs/developer-setup.md`.
- Polyglot language strategy architecture proposal (`docs/architecture/language-strategy.md`) and `ADR-011` in `docs/decision-log.md` retaining Node.js across existing services while proposing a Day 10+ evaluation for a separate Python forecasting microservice.

### Changed
- Added log rotation (`json-file`, `10m` x 3), `VITE_APP_NAME` build arg, and consistent env pass-through in `docker-compose.yml` while preserving all persistent storage volumes and internal network isolation.
- Strengthened `.gitignore` patterns to ignore `.env*` environment variants across workspace subdirectories while keeping `.env.example` templates tracked.

## [0.4.0] - Day 4: MongoDB Data Layer Hardening, Schema Validation & Index Optimization

### Added
- Strict MongoDB `$jsonSchema` validators (`validationLevel: 'strict'`, `validationAction: 'error'`) across all 14 canonical collections in `backend/ingestion-service/src/constants/collectionValidators.js`, preserving Day 2/3 provenance metadata and strict domain counter separation.
- Idempotent/reversible database migration & live audit utilities in `backend/ingestion-service/src/services/migrationService.js` and CLI scripts `npm run db:migrate`, `npm run db:migrate:rollback`, and `npm run db:audit` (`src/scripts/migrateDb.js`).
- Credential-redacted connection pooling (`DEFAULT_MONGO_OPTIONS`, `sanitizeMongoUri`, `MongoConnectionError`, `registerMongoShutdownHooks`) in `backend/ingestion-service/src/config/mongo.js` and `DatabaseOperationError` wrapping in `MongoIngestionRepository`.
- Pooled singleton connection lifecycle (`getConnectedMongoClient`, reused `pingMongo`) and hardened `SystemMetadataRepository` (`findByKey`, `upsertKey`, `AppError` wrapping) in `backend/intelligence-service`.
- 9 new automated tests across `backend/ingestion-service/tests/databaseHardening.test.js` (6 tests -> 34 total) and `backend/intelligence-service/tests/mongoLifecycle.test.js` (3 tests -> 6 total).
- Updated `docs/database-design.md`, `docs/architecture.md`, `docs/development-roadmap.md`, `backend/ingestion-service/README.md`, `README.md`, and `ADR-010` in `docs/decision-log.md`.

### Changed
- Upgraded `COLLECTION_INDEXES` in `backend/ingestion-service/src/constants/collections.js` from 46 to **51 custom indexes (65 total with `_id_`)**: replaced `sparse: true` LGD/NCO indexes with `$type: 'string'` `partialFilterExpression` indexes, added 5 compound query indexes eliminating baseline `COLLSCAN` plans, and upgraded job status indexes to sort by `startedTimestamp: -1`.

## [0.3.0] - Day 3: Data Cleaning, Normalisation, Taxonomy Mapping & Quality Assurance

### Added
- Modular normalisation layer in `backend/ingestion-service/src/normalization/` (`textUtils`, `stateNormalizer`, `districtNormalizer`, `sectorNormalizer`, `tradeNormalizer`, `salaryNormalizer`, `experienceNormalizer`, `dateNormalizer`, `normalizationPipeline`, `normalizationReport`).
- Official LGD/NCO/NSQF reference-data registry and conflict/outdated mapping detector in `backend/ingestion-service/src/reference/referenceRegistry.js`, backed by Zod schemas in `data/schemas/referenceDataSchema.js` and `data/schemas/normalizationJobSchema.js`.
- Four MongoDB reference/audit collections (`geography_reference`, `sector_reference`, `trade_reference`, `normalization_jobs`) with 11 indexes (14 total collections, 46 custom indexes).
- Processed output script `npm run normalize:sample` generating `data/processed/*_normalized.csv` and `data/reports/normalization_quality_report.json` without modifying `data/raw/` or `data/sample/`.
- 11 new Day 3 automated tests covering geographic, sector, trade, salary, experience, date, reference conflict, and end-to-end pipeline normalisation (28 total tests in `backend/ingestion-service`).
- Dedicated documentation `docs/data-normalization.md`, `data/processed/README.md`, and `ADR-009` in `docs/decision-log.md`.

## [0.2.0] - Day 2: Data Source Research, Canonical Schemas & Ingestion Foundation

### Added
- Official Indian labour-market & skilling data source assessment in `docs/data-sources.md` (10 sources evaluated, API/download feasibility, GODL/MoU constraints, MVP recommendations).
- Modular canonical Zod schemas under `data/schemas/` (`geographySchema`, `sectorSchema`, `tradeSchema`, `jobDemandSchema`, `trainingCapacitySchema`, `skilledCandidateSupplySchema`, `historicalDemandSchema`, `dataSourceMetadataSchema`, `ingestionJobSchema`).
- Pilot synthetic datasets for **Punjab**, **Haryana**, and **Delhi** (`12` districts, `5` sectors, `15` trades, `18` months `2025-01`..`2026-06`, `3,240` records per CSV) under `data/sample/`, strictly tagged with `isSynthetic: true` and `sourceType: "synthetic_demo"`, with unverified `lgdCode`/`ncoCode`/`nsqfLevel` kept `null`.
- Data directories `data/schemas/` and `data/reports/.gitkeep`.
- Node.js ingestion foundation in `backend/ingestion-service/`: CSV header & RFC-4180 parsing, Zod & referential taxonomy quality validation, provenance preservation, deterministic SHA-256 deduplication & `$setOnInsert` idempotency, and idempotent creation of 10 core MongoDB collections & 35 custom indexes.
- 16 automated tests covering CSV headers, missing/invalid/negative values, dates, duplicates, invalid districts, unverified trades, synthetic flags, idempotency, provenance, and MongoDB index/upsert operations.
- GitHub Actions CI job for `ingestion-service` and `ADR-007` / `ADR-008` in `docs/decision-log.md`.

## [0.1.1] - Day 1 Stack Alignment: Node.js Intelligence Service

### Changed
- Replaced the Java/Spring Boot `backend/intelligence-service` implementation with a Node.js + Express + MongoDB Driver service on port `8081`, retaining the modular layer structure (`config`, `controllers`, `middleware`, `models`, `repositories`, `routes`, `services`, `tests`).
- Separated liveness (`GET /api/health`, `GET /internal/health` -> `200`) from readiness (`GET /api/ready`, `GET /internal/ready` -> `200` when MongoDB/downstream ready, `503` when unavailable) across both backend services and Docker healthchecks.
- Documented the `node:worker_threads` strategy for CPU-bound forecasting and batch gap calculations in `docs/architecture.md` and `ADR-005`.
- Updated `docker-compose.yml`, `.github/workflows/ci.yml`, `.env.example`, `.gitignore`, Prometheus/Grafana placeholders, frontend labels, `README.md`, and `docs/*` to reflect the unified Node.js backend stack.

## [0.1.0] - Day 1: Project Initialisation and System Architecture

### Added
- Monorepo directory layout (`frontend/`, `backend/api-gateway/`, `backend/ingestion-service/`, `backend/intelligence-service/`, `data/`, `infrastructure/`, `docs/`, `.github/`).
- Git branching baseline (`develop` and `feature/day-01-project-setup`).
- Frontend React 18 + Vite + Tailwind CSS + React Router + Axios + Recharts + Leaflet application shell (`LoginPage`, `DashboardLayout`, `Sidebar`, `TopNav`, `DashboardOverviewPage`, section placeholders) with Vitest tests.
- Node.js Express API Gateway with Zod validation, structured JSON logging, centralised error handling, `GET /api/health`, and `node:test` + Supertest suite.
- Java Spring Boot Intelligence Service (Spring Web, Actuator, Spring Data MongoDB) with Maven Wrapper (`mvnw` / `mvnw.cmd`), controller/service/repository/model layers, `GET /internal/health`, and JUnit/MockMvc tests.
- Docker Compose configuration (`mongodb`, `redis`, `kafka` KRaft, `intelligence-service`, `api-gateway`, `frontend`), Redis config, optional dev port-expose override, and Prometheus/Grafana/Kafka placeholders.
- GitHub Issue templates, Pull Request template, and GitHub Actions CI workflow.
- Documentation suite (`README.md`, `docs/architecture.md`, `docs/database-design.md`, `docs/api-documentation.md`, `docs/development-roadmap.md`, `docs/decision-log.md`).
