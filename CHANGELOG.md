# Changelog

All notable changes to **NEXUS LMIS** are documented in this file.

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
