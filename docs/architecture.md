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
        ING["Ingestion Service\n(Planned Kafka Workers)"]
        KAFKA["Apache Kafka 3.8 KRaft\n(:9092)"]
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

| Layer | Technology | Responsibilities | Day 1 Status |
| :--- | :--- | :--- | :--- |
| **Presentation** | React 18, Tailwind CSS, Recharts, Leaflet | Dashboards, geospatial choropleth maps, forecasts, exports | **Shell Implemented** (Login placeholder, sidebar, topbar, overview shell, Recharts & Leaflet containers) |
| **API Gateway** | Node.js, Express, Zod | Routing, JWT auth, RBAC, rate limiting, validation, health aggregation | **Foundation Implemented** (`GET /api/health`, Zod validation, structured JSON logger, centralized error handler) |
| **Ingestion & Streaming** | Apache Kafka (KRaft) | Job & training data producers/consumers, deduplication, retries, DLT | **Kafka Configured in Compose; Service Placeholder Created** |
| **Intelligence** | Node.js, Express, MongoDB Driver, Worker Threads | Demand-supply gap engine, time-series forecasting, ranking, recommendations | **Foundation Implemented** (`GET /internal/health`, Zod validation, MongoDB repository/model layers) |
| **Storage & Cache** | MongoDB 7.0, Redis 7.4 | Domain collections, dashboard/forecast caching, distributed rate limiting | **Configured in Docker Compose** |
| **Observability** | Prometheus, Grafana | API latency, error rates, Kafka consumer lag, Redis monitoring | **Scaffold Config Created** |

## 3. Security & Network Isolation

- `docker-compose.yml` separates `nexus-edge` (public-facing `frontend` and `api-gateway`) from `nexus-internal` (`internal: true`), preventing direct external access to MongoDB, Redis, Kafka, and the internal Node.js Intelligence Service.
- For local developer inspection only, `infrastructure/docker/docker-compose.dev.yml` binds internal ports exclusively to `127.0.0.1`.
- Secrets are injected strictly via environment variables (`.env`, never committed).
