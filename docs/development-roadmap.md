# 20-Day Development Roadmap — NEXUS LMIS

This roadmap breaks the 20-day engineering lifecycle into clear milestones, dependencies, and verification gates.

## Phase 1: Foundation & Data Engineering (Days 1–5)
- **Day 1 (Completed):** Monorepo setup, branching strategy, React shell, Express API Gateway foundation, Node.js Intelligence Service foundation, Docker Compose & infrastructure configuration, initial documentation, CI pipeline.
- **Day 2 (Completed):** Researched 10 Indian labour-market sources (`docs/data-sources.md`), created modular Zod canonical schemas (`data/schemas/`), generated Punjab/Haryana/Delhi 18-month pilot synthetic datasets (`data/sample/`), implemented CSV ingestion/quality/provenance/idempotency foundation (`backend/ingestion-service`), and designed/initialized 10 core MongoDB collections & 35 custom indexes.
- **Day 3 (Completed):** Implemented modular data normalisation layer (`state`, `district`, `sector`, `trade`, `salary`, `experience`, `date`), LGD/NCO/NSQF reference-data hooks & conflict checks, normalisation pipeline generating `data/processed/*_normalized.csv` and `data/reports/normalization_quality_report.json`, 4 MongoDB reference/audit collections & 11 indexes (**14 collections / 46 custom indexes total**), comprehensive tests, and `docs/data-normalization.md`.
- **Day 4 (Completed):** Audited live MongoDB collections & query plans, implemented strict `$jsonSchema` validation across all 14 canonical collections, replaced `sparse: true` LGD/NCO indexes with `$type: 'string'` partial indexes and added query-aligned compound indexes (**51 custom indexes / 65 total**), hardened pooled `MongoClient` lifecycle & repositories across `ingestion-service` and `intelligence-service`, and added idempotent/reversible schema migration tooling (`db:migrate`, `db:migrate:rollback`, `db:audit`).
- **Day 5 (Completed — Environment & DX Milestone):** Standardised root & per-service `.env.example` templates and startup Zod validation without hardcoded secrets, refined `docker-compose.yml` logging & env injection, added unified root workspace & service npm scripts (`test`, `lint`, `health:check`, `health:ready`), created comprehensive onboarding docs (`docs/developer-setup.md`), and documented the future Python forecasting architecture proposal (`docs/architecture/language-strategy.md` & `ADR-011`).

## Phase 2: Core Backend, Streaming, Caching & Security (Days 6–9)
- **Day 6 (Completed):** Implemented API Gateway authentication & RBAC foundation (`POST /api/auth/register`, `/login`, `/google`, `/refresh`, `/logout`, `GET /api/auth/me`), bcrypt password hashing, HS256 JWT access tokens & SHA-256 hashed rotating refresh tokens with reuse detection (`HttpOnly; SameSite=Strict`), Google ID-token verification via `google-auth-library`, `authenticate`/`authorize` RBAC middleware (`admin`, `planner`, `analyst`, `training_provider`), targeted auth rate limiting, MongoDB `users` & `refresh_tokens` `$jsonSchema` validators + indexes, and `ADR-012`.
- **Day 7 (Completed):** Implemented Apache Kafka KRaft topics (`nexus.ingestion.{requested,processing,completed,failed,dlq}`), versioned Zod event contracts (`eventVersion: 1`) with path-traversal protection, `KafkaProducerService` & RBAC-protected API Gateway endpoints (`POST /api/ingestion/requests`, `GET /api/ingestion/events/:eventId`, `GET /api/ingestion/health`), `KafkaIngestionConsumer` orchestrating existing CSV ingestion + `dedupKey` idempotency, MongoDB `event_processing_records` validator/indexes & reversible migration (`db:migrate:events`), bounded exponential-backoff retries, sanitized DLQ envelopes + replay CLI (`kafka:dlq:replay`), unit/live Kafka+MongoDB integration tests, `docs/kafka-ingestion.md`, and `ADR-013`.
- **Day 8 (Completed):** Integrated official `redis` client in `api-gateway` & `ingestion-service`, versioned namespace caching (`nexus:v1:<scope>:v<epoch>`, `0`-indexed atomic `INCR` invalidation strictly after ingestion persistence), single-flight stampede protection, Lua-atomic distributed rate limiting across policy tiers (`auth`, `ingestion`, `analytics_read`, `api`) with bounded memory fallback, MongoDB aggregation APIs across 8 `intelligence-service` `/internal/*` endpoints proxied via cached Gateway `/api/analytics/*` routes, live benchmarks (`0.23–0.47 ms` Redis GET, `83.33%` hit ratio), `docs/redis-caching.md`, and `ADR-014`.
- **Day 9:** Core Gateway analytical & metadata APIs (sectors, trades, districts, job demand, training capacity) with pagination & Gateway-to-Intelligence integration tests.

## Phase 3: Intelligence & Forecasting Engine (Days 10–13)
- **Day 10:** Demand-supply gap computation engine (absolute gap, gap ratio, capacity utilization) in Node.js Intelligence Service.
- **Day 11:** Historical trend analysis and time-series forecasting models (seasonal/moving-average/Holt-Winters/regression baseline executed via Node Worker Threads) for district & sector demand.
- **Day 12:** Trade & district severity ranking algorithm (shortage vs. oversupply classification).
- **Day 13:** Training seat reallocation recommendation engine with explainable rationale and confidence scores.

## Phase 4: Interactive Frontend Dashboards (Days 14–17)
- **Day 14:** Auth flow in React, protected routes, National Overview KPIs & demand-vs-supply Recharts visualisations.
- **Day 15:** State & District interactive Leaflet choropleth/marker analytics with drilldown filters.
- **Day 16:** Sector & Trade analytics, Time-Series Forecast visualisations with confidence bands, Shortage & Oversupply alert console.
- **Day 17:** Capacity Recommendations view, CSV/PDF report exports, responsive UX & accessibility polish.

## Phase 5: Observability, Hardening & Deployment (Days 18–20)
- **Day 18:** Prometheus metrics instrumentation (`/metrics` in API Gateway and Intelligence Service) & Grafana provisioning dashboards.
- **Day 19:** Full-stack Docker Compose integration testing, load/smoke testing, security review.
- **Day 20:** Final CI/CD hardening, production deployment guide, demo walkthrough, and final system verification.
