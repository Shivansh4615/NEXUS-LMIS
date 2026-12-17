# System Architecture — NEXUS LMIS

## 1. Architectural Overview

NEXUS LMIS uses a modular, multi-layer architecture tailored for national and state skilling intelligence (MSDE, NCVET, SSDMs). The architecture avoids premature microservice sprawl by keeping clear service boundaries across three application runtimes and shared data/messaging infrastructure.

```mermaid
flowchart LR
    subgraph Edge["Edge Network (nexus-edge)"]
        FE["React Frontend\n(Nginx :80 -> :3000)"]
        GW["Node.js API Gateway\n(Express :5000)"]
    end

    subgraph Internal["Internal Network (nexus-internal)"]
        INTEL["Node.js Intelligence Service\n(Express :8081)"]
        ING["Ingestion & Normalisation Service\n(CSV + Zod + Normalisers + Mongo)"]
        KAFKA["Apache Kafka 3.8 KRaft\n(:9092 — Streaming Planned)"]
        MONGO[("MongoDB 7.0\n(:27017)")]
        REDIS[("Redis 7.4\n(:6379)")]
    end

    FE -->|REST JSON| GW
    GW --> INTEL
    GW --> REDIS
    GW --> MONGO
    GW --> KAFKA
    KAFKA --> ING
    ING --> MONGO
    INTEL --> MONGO
```

## 2. Layer Responsibilities & Current Implementation Status

| Layer | Technology | Responsibilities | Current Status |
| :--- | :--- | :--- | :--- |
| **Presentation** | React 18, Tailwind CSS, Recharts, Leaflet | Dashboards, geospatial choropleth maps, forecasts, exports | **Shell Implemented** (Login placeholder, sidebar, topbar, overview shell, Recharts & Leaflet containers) |
| **API Gateway** | Node.js, Express, Zod | Routing, JWT auth, RBAC, rate limiting, validation, health aggregation | **Foundation Implemented** (`GET /api/health` liveness, `GET /api/ready` readiness, Zod validation, structured JSON logger, centralized error handler) |
| **Ingestion & Streaming** | Node.js, CSV-Parse, Zod, MongoDB Driver (+ Planned Kafka KRaft) | CSV ingestion, header/Zod/quality validation, Day 3 normalisation (geo, sector, trade, salary, experience, dates), controlled pilot aliases & LGD/NCO/NSQF reference hooks (unverified `null` placeholders), SHA-256 idempotency, strict `$jsonSchema` validation across **14 MongoDB collections / 51 custom indexes**, pooled connections & reversible schema migrations | **Days 2–4 Implemented** (Kafka streaming planned for Day 5) |
| **Intelligence** | Node.js, Express, MongoDB Driver, Worker Threads | Demand-supply gap engine, time-series forecasting, ranking, recommendations | **Foundation + Hardened Mongo Lifecycle Implemented** (`GET /internal/health` liveness, `GET /internal/ready` readiness, pooled singleton MongoDB client, hardened `SystemMetadataRepository`) |
| **Storage & Cache** | MongoDB 7.0, Redis 7.4 | Domain collections, dashboard/forecast caching, distributed rate limiting | **Configured in Docker Compose** |
| **Observability** | Prometheus, Grafana | API latency, error rates, Kafka consumer lag, Redis monitoring | **Scaffold Config Created** |

## 3. Security & Network Isolation

- `docker-compose.yml` separates `nexus-edge` (public-facing `frontend` and `api-gateway`) from `nexus-internal` (`internal: true`), preventing direct external access to MongoDB, Redis, Kafka, and the internal Node.js Intelligence Service.
- For local developer inspection only, `infrastructure/docker/docker-compose.dev.yml` binds internal ports exclusively to `127.0.0.1`.
- Secrets are injected strictly via environment variables (`.env`, never committed).

## 4. Health Semantics (Liveness vs. Readiness)

Both Node.js backend services enforce strict separation between liveness and readiness:
- **Liveness (`GET /api/health`, `GET /internal/health`):** Returns `200 OK` whenever the Node.js HTTP server is responsive, without failing on external DB outages.
- **Readiness (`GET /api/ready`, `GET /internal/ready`):** Verifies mandatory runtime dependencies (`MongoDB` ping in `intelligence-service`; downstream `intelligence-service` readiness in `api-gateway`) and returns **HTTP `503 Service Unavailable`** (`status: "not_ready"`) when any mandatory dependency is unreachable or unhealthy.

## 5. CPU-Bound Compute & Worker Threads Strategy (Planned for Intelligence Phase)

Because Node.js executes JavaScript on a single event loop, CPU-intensive analytical workloads in `backend/intelligence-service`—specifically **multi-district time-series forecasting** and **batch demand-supply gap & severity ranking runs**—must not run on the main HTTP thread.

- **Execution Isolation:** Offload forecasting loops and matrix/regression computations to a bounded `node:worker_threads` pool (`Math.max(1, os.cpus().length - 1)` workers, capped via env config) so `/internal/health`, `/internal/ready`, and fast read endpoints remain non-blocking.
- **Workload Boundaries:**
  - *Main Thread:* Request validation (Zod), MongoDB queries/aggregation reads, result persistence, and job dispatch.
  - *Worker Threads:* Time-series smoothing/forecasting (Holt-Winters, moving average, trend regression), district-trade gap scoring, and batch recommendation generation.
- **Data Transfer & Backpressure:** Pass lean numeric arrays/plain JSON (or `Float64Array` buffers for large historical series) via structured clone/transferables, enforce per-job execution timeouts, and queue excess batch jobs with bounded concurrency to prevent OOM crashes.
- **Implementation Schedule:** Worker pool scaffolding and forecasting algorithms are scheduled for **Phase 3 (Days 10–13)** and are intentionally not implemented prematurely on Day 1.

## 6. Event-Driven Ingestion Architecture (Day 7)

NEXUS LMIS decouples dataset submission from CSV validation and MongoDB persistence using **Apache Kafka 3.8.1 (KRaft)**:

- **API Gateway (`POST /api/ingestion/requests`, `GET /api/ingestion/events/:eventId`, `GET /api/ingestion/health`):** Authenticates & RBAC-authorizes (`admin`, `planner`, `training_provider`) approved dataset references (no arbitrary path or topic selection), publishes `eventVersion: 1` `ingestion.requested` events via `KafkaJS`, and distinguishes `eventStatus: "published"` (`202`) from downstream processing.
- **Ingestion Service Consumer Worker (`backend/ingestion-service`):** Subscribes to `nexus.ingestion.requested` in consumer group `nexus-ingestion-workers` (`autoCommit: false`), enforces atomic lease claims in MongoDB `event_processing_records`, invokes existing CSV parsing, quality checks, and `dedupKey` `$setOnInsert` persistence, retries transient faults with bounded exponential backoff + jitter, and quarantines permanent/exhausted messages into `nexus.ingestion.dlq`.
- See [kafka-ingestion.md](kafka-ingestion.md) and **ADR-013** in [decision-log.md](decision-log.md).

## 7. Polyglot Language Strategy (Planned Evaluation at Day 10)

NEXUS LMIS retains **JavaScript / Node.js** across Frontend, API Gateway, Ingestion Service, and Intelligence Service, while documenting an architectural proposal ([docs/architecture/language-strategy.md](docs/architecture/language-strategy.md) and **ADR-011**) for evaluating a separate Python microservice strictly for advanced statistical forecasting and ML around Day 10.
