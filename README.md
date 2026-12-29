# NEXUS LMIS

**AI-Powered National Labour Market Intelligence and Skill Demand-Supply Forecasting System**

> *Bridging India's Skills Today with Tomorrow's Workforce Demand.*

---

## 1. Problem Statement

India's skilling ecosystem trains lakhs of candidates every year across ITIs, PMKVY centres, and sector skill councils, yet training capacity is frequently misaligned with actual industry demand at the district and trade level. Some trades experience persistent oversupply of certified candidates, while emerging sectors suffer acute shortages of skilled workers.

**NEXUS LMIS** converts fragmented job-demand and training-supply data into actionable planning intelligence for **MSDE**, **NCVET**, and **State Skill Development Missions (SSDMs)**.

## 2. Objectives

- Analyse industry labour demand across sectors, trades, states, and districts.
- Compare live/historical job demand against certified candidate supply and ITI/training seat capacity.
- Forecast future skill demand using time-series models.
- Detect and rank oversupply and undersupply severity by district and trade.
- Recommend actionable training capacity and seat reallocation adjustments.
- Deliver interactive national, state, and district dashboards with geospatial and trend visualisations.

## 3. Core Features (Target Architecture vs. Current Status)

| Module | Capability | Current Status |
| :--- | :--- | :--- |
| **Presentation Shell** | Enterprise React 18 + Tailwind + Recharts + Leaflet + TanStack Query dashboard, Google Identity Services UI (`POST /api/auth/google`), Overview / Demand / Supply / Forecasting / Skill Gaps / Geography / Alerts / Recommendations / Data Sources / Settings ([frontend-architecture.md](docs/frontend-architecture.md)) | **Implemented (Days 1, 10 & 11)** |
| **API Gateway** | Express.js foundation, env config, Zod validation, structured logging, error handling, `/api/health`, `/api/ready`, plus Day 6 Auth/RBAC (`register`, `login`, `google`, `refresh`, `logout`, `me`) | **Implemented (Days 1 & 6)** |
| **Intelligence Service** | Node.js + Express + MongoDB driver layer skeleton, `/internal/health` (liveness) & `/internal/ready` (503 readiness) | **Implemented (Day 1)** |
| **Infrastructure** | Docker Compose (MongoDB, Redis, Kafka KRaft, services), Redis config, CI workflow | **Configured & Verified (Docker Desktop 6/6 containers healthy)** |
| **Data Foundation & Ingestion** | Official source research (`docs/data-sources.md`), canonical Zod schemas (`data/schemas/`), Punjab/Haryana/Delhi pilot datasets, CSV validation, provenance, SHA-256 idempotency, 10 core MongoDB collections / 35 custom indexes | **Implemented (Day 2)** |
| **Data Cleaning & Normalisation** | Modular normalisers (state, district, sector, trade, salary, experience, dates), controlled pilot alias mapping, LGD/NCO/NSQF reference hooks (unverified `null` placeholders), quality reports, `data/processed/*_normalized.csv`, +4 reference/audit collections / +11 indexes (`docs/data-normalization.md`) | **Implemented (Day 3)** |
| **MongoDB Hardening & Validation** | Strict `$jsonSchema` document validators across all 14 collections, `$type: 'string'` partial LGD/NCO indexes, explain-verified compound indexes (**51 custom indexes / 65 total**), pooled `MongoClient` lifecycle & reversible migrations (`docs/database-design.md`) | **Implemented (Day 4)** |
| **Environment & Developer Readiness** | Root & per-service `.env.example` templates, strict non-leaking Zod env validation, Docker logging & 6-container health verification ([checkEnvironment.mjs](infrastructure/scripts/checkEnvironment.mjs)), root & service npm scripts, onboarding guide ([developer-setup.md](docs/developer-setup.md)) & polyglot language proposal ([language-strategy.md](docs/architecture/language-strategy.md)) | **Implemented (Day 5)** |
| **Kafka Streaming** | Kafka KRaft topics (`requested`, `processing`, `completed`, `failed`, `dlq`), versioned v1 Zod contracts, RBAC-protected API Gateway producer (`POST /api/ingestion/requests`), idempotent consumer worker (`event_processing_records` lease + `dedupKey`), bounded retries & DLQ replay (`docs/kafka-ingestion.md`) | **Implemented (Day 7)** |
| **Auth & RBAC** | `bcryptjs` local registration/login, Google OAuth 2.0 ID-token verification (`google-auth-library`), HS256 JWT access + SHA-256 rotating refresh tokens (`HttpOnly`), `users` & `refresh_tokens` MongoDB collections/indexes, RBAC (`admin`, `planner`, `analyst`, `training_provider`), targeted rate limiting (`docs/api-documentation.md`) | **Implemented (Day 6)** |
| **Redis Caching & Rate Limiting** | Official `redis` singleton client, versioned `nexus:v1:*` namespace caching (`INCR` post-ingestion invalidation, zero `KEYS *`), single-flight stampede guard, Lua-atomic distributed rate limiting (`auth`, `ingestion`, `analytics_read`, `api`) with bounded memory fallback (`docs/redis-caching.md`) | **Implemented (Day 8)** |
| **Intelligence Aggregation APIs** | 8 MongoDB aggregation pipeline endpoints (`/internal/overview`, `/geography`, `/geography/:stateId/districts`, `/districts/:districtId`, `/sectors`, `/sectors/:sectorId`, `/trades`, `/trades/:tradeId`) proxied via cached Gateway `/api/analytics/*` routes | **Implemented (Day 8)** |
| **Forecasting & Gap Engine** | Baseline time-series forecasting (`naive`, `moving-average`, `ses`, `linear-trend`, `holt-trend`, 3m/6m horizons) with rolling-origin evaluation, 90% residual intervals, comparable demand-supply gaps, 7 alert rules, advisory recommendations, and cached authenticated Gateway APIs ([forecasting-methodology.md](docs/forecasting-methodology.md)) | **Implemented (Day 9)** |
| **Observability & Worker** | `prom-client` internal `/metrics` on Gateway (`:5000`), Intelligence (`:8081`), & persistent Kafka Ingestion Worker (`:9100`, `--profile worker`); optional Prometheus (`:9090`) + Grafana (`:3001`, **NEXUS LMIS — System Operations** dashboard) + 6 alert rules (`--profile monitoring`); runbook in [observability-and-runbook.md](docs/observability-and-runbook.md) | **Implemented (Day 12)** |

## 4. Technology Stack

- **Frontend:** React 18, JavaScript, Vite, Tailwind CSS, React Router, Axios, Recharts, Leaflet (`react-leaflet`)
- **Application & API Gateway:** Node.js, Express.js, Zod, Helmet, CORS
- **Intelligence Engine:** Node.js, Express.js, Zod, MongoDB Driver, `node:worker_threads` (planned pool for CPU-bound forecasting & batch gap calculations — see [docs/architecture.md](docs/architecture.md#5-cpu-bound-compute--worker-threads-strategy-planned-for-intelligence-phase))
- **Event Streaming:** Apache Kafka 3.8.1 (KRaft mode)
- **Storage & Caching:** MongoDB 7.0, Redis 7.4
- **Infrastructure & Observability:** Docker, Docker Compose, Prometheus, Grafana, GitHub Actions

## 5. System Architecture

```mermaid
flowchart TB
    User["MSDE / NCVET / State Planners"] --> FE["React Dashboard\n(Tailwind + Recharts + Leaflet)"]
    FE -->|REST / HTTPS| GW["Node.js + Express API Gateway\n(:5000 | Validation, Auth, Rate Limiting)"]

    GW -->|Internal HTTP| INTEL["Node.js Intelligence Service\n(:8081 | Gap Engine, Forecasting, Ranking)"]
    GW -->|Cache & Rate Limit| REDIS[("Redis 7.4\n(:6379)")]
    GW -->|Ingestion Events| KAFKA["Apache Kafka 3.8 KRaft\n(:9092 | requested / completed / dlq Topics)"]

    KAFKA --> ING["Ingestion Service\n(Kafka Worker + CSV + Zod + Mongo Idempotency)"]
    ING --> MONGO[("MongoDB 7.0\n(:27017)")]
    INTEL --> MONGO
    GW --> MONGO

    PROM["Prometheus v2.55\n(:9090 | --profile monitoring)"] -.-> GW
    PROM -.-> INTEL
    PROM -.-> ING
    GRAF["Grafana 11.4\n(:3001 | System Operations)"] -.-> PROM
```

See [docs/architecture.md](docs/architecture.md) for detailed layer responsibilities and network boundaries.

## 6. Repository Structure

```text
NEXUS-LMIS/
├── frontend/                     # React + Vite + Tailwind + Recharts + Leaflet shell
├── backend/
│   ├── api-gateway/              # Node.js + Express API gateway
│   ├── ingestion-service/        # CSV ingestion, Zod validation, quality, idempotency & Mongo indexes
│   └── intelligence-service/     # Node.js intelligence & forecasting engine
├── data/
│   ├── raw/                      # Git-ignored raw ingested feeds
│   ├── processed/                # Git-ignored normalized CSV outputs (see data/processed/README.md)
│   ├── sample/                   # Pilot synthetic datasets (Punjab, Haryana, Delhi) & taxonomy
│   ├── schemas/                  # Modular canonical Zod validation schemas
│   └── reports/                  # Data quality & ingestion reports
├── infrastructure/
│   ├── docker/                   # Optional local dev compose override
│   ├── kafka/                    # Kafka topic plan & KRaft notes
│   ├── redis/                    # Redis server configuration
│   ├── prometheus/               # Prometheus scrape configuration scaffold
│   └── grafana/                  # Grafana provisioning placeholder
├── docs/                         # Architecture, DB, API, roadmap & decision logs
├── .github/
│   ├── ISSUE_TEMPLATE/           # Daily task, bug, and feature issue templates
│   ├── workflows/                # GitHub Actions CI pipeline
│   └── PULL_REQUEST_TEMPLATE.md  # Standardized PR checklist
├── docker-compose.yml            # Container orchestration for full stack
├── .env.example                  # Environment variable template (never commit .env)
├── .gitignore
├── CHANGELOG.md
└── README.md
```

## 7. Setup Instructions (Local Development)

See the complete step-by-step onboarding, troubleshooting, and safe shutdown guide in [docs/developer-setup.md](docs/developer-setup.md). Quick workspace shortcuts from the root [package.json](package.json):
```bash
npm run compose:up       # Start all 6 containers cleanly (preserves volumes)
npm run health:check     # Verify 6 containers, Gateway, Intelligence, MongoDB, Redis & Kafka
npm test                 # Run all 4 service test suites (ingestion, intelligence, api-gateway, frontend)
npm run build            # Run frontend Vite production build
npm run lint             # Run Node.js syntax checks across all packages
```

### Prerequisites
- **Node.js** >= 22 (tested on v24.13.0) & **npm**
- **Docker Desktop** (for running MongoDB, Redis, Kafka, and containerized services)

### 1. Configure Environment Variables
```bash
cp .env.example .env
```
Update placeholder secrets in `.env` before running containers or enabling auth.

### 2. Run API Gateway (`backend/api-gateway`)
```bash
cd backend/api-gateway
npm install
npm test
npm run dev
```
Verify: `GET http://localhost:5000/api/health`

### 3. Run Intelligence Service (`backend/intelligence-service`)
```bash
cd backend/intelligence-service
npm install
npm test
npm run dev
```
Verify: `GET http://localhost:8081/internal/health`

### 4. Run Ingestion, Normalisation & DB Hardening (`backend/ingestion-service`)
```bash
cd backend/ingestion-service
npm install
npm test
npm run ingest:sample
npm run normalize:sample
npm run db:audit
```

### 5. Run Frontend (`frontend`)
```bash
cd frontend
npm install
npm test
npm run dev
```
Open: `http://localhost:3000`

## 8. Docker Instructions

Validate configuration:
```bash
cp .env.example .env
docker compose config -q
```

Start the stack (databases, Kafka, and `intelligence-service` remain on `nexus-internal` without public host ports):
```bash
docker compose up --build -d
```

Optional Compose profiles:
```bash
docker compose --profile worker up --build -d                     # 7 containers (+ persistent ingestion-worker)
docker compose --profile monitoring up -d                         # 8 containers (+ Prometheus :9090, Grafana :3001)
docker compose --profile worker --profile monitoring up --build -d # 9 containers (full stack)
```

For local debugging where localhost access to MongoDB (`27017`), Redis (`6379`), Kafka (`29092`), or Intelligence Service (`8081`) is explicitly needed:
```bash
docker compose -f docker-compose.yml -f infrastructure/docker/docker-compose.dev.yml up --build -d
```

Production placeholder template: see `.env.production.example` (never commit real secrets). Operational troubleshooting: [docs/observability-and-runbook.md](docs/observability-and-runbook.md). Academic walkthrough: [docs/demonstration-guide.md](docs/demonstration-guide.md).

> **Note (Scope & Limitations):** NEXUS LMIS is a demonstrable MVP built on **synthetic** pilot data (`12` districts across Punjab, Haryana, and Delhi; `3,240` records per dataset = `12,960` total). It is **not** an officially deployed government portal. Official LGD/NCO/NSQF codes remain unverified (`null`), forecast intervals are exploratory and uncalibrated, mismatch indicators are heuristic, training recommendations are advisory, and single-node Docker infrastructure is **not** highly available.

## 9. API Documentation Overview

Currently implemented endpoints (`docs/api-documentation.md`):
- `GET /api/health` (`api-gateway`, port `5000`) — Liveness check (`200 OK`; supports `?deep=true` to check `intelligence-service` & `kafka`).
- `GET /api/ready` (`api-gateway`, port `5000`) — Readiness check (`200 OK` when downstream `intelligence-service` + MongoDB are ready; `503` otherwise).
- `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/google`, `POST /api/auth/refresh`, `POST /api/auth/logout`, `GET /api/auth/me` — Day 6 JWT, refresh rotation, RBAC & Google OAuth authentication APIs.
- `POST /api/ingestion/requests`, `GET /api/ingestion/events/:eventId`, `GET /api/ingestion/health` — Day 7 RBAC-protected Kafka ingestion request trigger, event status lookup, and Kafka broker health check.
- `GET /api/analytics/{overview,geography,sectors,trades}` (+ `/geography/:stateId/districts`, `/districts/:districtId`, `/sectors/:sectorId`, `/trades/:tradeId`) — Day 8 cached Intelligence Service MongoDB aggregations with `X-Cache` & distributed Redis rate limiting.
- `GET /api/forecasts/models`, `GET /api/forecasts`, `GET /api/forecasts/demand`, `GET /api/analytics/{gaps,shortages,oversupply}`, `GET /api/alerts`, `GET /api/recommendations` — Day 9 JWT-protected forecasting, demand-supply gap, alert, and advisory recommendation APIs (`docs/forecasting-methodology.md`).
- `GET /internal/health` & `GET /internal/ready` (`intelligence-service`, port `8081`) — Internal service liveness & MongoDB readiness.

Full API contracts and planned domain routes are tracked in [docs/api-documentation.md](docs/api-documentation.md).

## 10. Development Roadmap

The project follows the compressed 12-day roadmap (**Days 1–11 merged to `develop`**, **Day 12 release candidate `v1.0.0` prep**: Prometheus/Grafana observability, persistent Kafka ingestion worker, lease fencing, completion-event & cache-invalidation recovery, cookie-level logout race fix, non-root backend containers, `.env.production.example`, CI `promtool`/Compose matrix, runbook, and demo guide; tag/release pending final approval). See [docs/development-roadmap.md](docs/development-roadmap.md), [docs/frontend-architecture.md](docs/frontend-architecture.md), [docs/google-oauth-setup.md](docs/google-oauth-setup.md), [docs/observability-and-runbook.md](docs/observability-and-runbook.md), and [docs/demonstration-guide.md](docs/demonstration-guide.md).

## 11. Application Screenshots

Captured from the live local Docker Compose stack (`docs/screenshots/`):

- **Auth & Overview:** [login.png](docs/screenshots/login.png) · [overview.png](docs/screenshots/overview.png) · [tablet-overview.png](docs/screenshots/tablet-overview.png) · [mobile-dashboard.png](docs/screenshots/mobile-dashboard.png)
- **Analytics & Forecasting:** [demand.png](docs/screenshots/demand.png) · [supply.png](docs/screenshots/supply.png) · [forecasting.png](docs/screenshots/forecasting.png) · [skill-gaps.png](docs/screenshots/skill-gaps.png)
- **Geography & Decision Support:** [geography.png](docs/screenshots/geography.png) · [alerts.png](docs/screenshots/alerts.png) · [recommendations.png](docs/screenshots/recommendations.png) · [data-sources.png](docs/screenshots/data-sources.png) · [settings.png](docs/screenshots/settings.png)
- **Observability:** [prometheus-targets.png](docs/screenshots/prometheus-targets.png) · [grafana-operations.png](docs/screenshots/grafana-operations.png)

*(Notes: All figures reflect the synthetic 12-district pilot dataset; `settings.png` shows a temporary QA account removed after capture. Chrome Windows DPI `fullPage` screenshots clip the far-right margin on desktop captures. Owner manually verified Google Sign-In works in normal Chrome; the automated isolated-context `gsi/button` HTTP `403` is tracked separately as an unresolved browser-context discrepancy. Not claimed as national-scale production ready.)*

## 12. Contribution Guidelines

1. Never commit directly to `main`. Branch from `develop` using `feature/day-XX-<topic>`.
2. Keep pull requests focused, link them to GitHub issues (`Closes #<id>`), and run all unit/build tests before requesting review.
3. Update `README.md`, `docs/`, and `CHANGELOG.md` alongside code changes.
4. Never commit `.env` files, credentials, tokens, or raw datasets.
