# Polyglot Language Strategy & Future Forecasting Architecture — NEXUS LMIS

> **Document Status:** Architectural Proposal (`Day 5`) — **Do NOT implement a Python service on Day 5.** Evaluate implementation readiness around **Day 10** when baseline forecasting begins.

---

## 1. Current Technology Baseline

| Layer | Technology | Role |
| :--- | :--- | :--- |
| **Frontend** | React 18 + JavaScript + Vite + Tailwind CSS | Interactive dashboards, charts, choropleth maps |
| **API Gateway** | Node.js + Express.js + Zod | Edge routing, validation, auth, rate limiting, response caching |
| **Ingestion & Data Layer** | Node.js + `csv-parse` + Zod + MongoDB Driver | CSV parsing, schema validation, normalisation, MongoDB persistence & migrations |
| **Intelligence Service** | Node.js + Express.js + MongoDB Driver | Internal intelligence APIs, metadata, Worker Thread baseline orchestration |
| **Storage, Cache & Messaging** | MongoDB 7, Redis 7.4, Apache Kafka 3.8 KRaft | Persistence, caching, distributed events |

All currently implemented backend services remain intentionally unified on **JavaScript / Node.js**.

---

## 2. Why JavaScript / Node.js Remains Right for Existing Services

1. **Shared Schema Contracts Without Duplication:** `data/schemas/*.js` provides one source of truth in Zod across API Gateway, Ingestion Service, and Intelligence Service, synchronized with MongoDB `$jsonSchema` rules.
2. **High-Throughput Non-Blocking I/O:** The API Gateway and ingestion/normalisation pipelines are overwhelmingly I/O-bound (HTTP proxying, Redis lookups, Kafka consumption, CSV streaming, MongoDB bulk upserts), matching Node.js's event-loop strengths.
3. **Fast Container & CI Ergonomics:** Shared `node:22-alpine` images, single-runtime debugging, fast startup (`< 1s`), and lightweight npm build pipelines minimize operational overhead during MVP delivery.
4. **Rule-Based Guard:** We do not rewrite any existing Node.js service in Python or reintroduce Java/Spring Boot. Every language must justify itself by clear workload suitability rather than convenience.

---

## 3. Why Python Is Appropriate for a Future Forecasting & ML Microservice

Around **Day 10–13**, NEXUS LMIS transitions from data engineering and simple arithmetic metrics into **multi-horizon statistical forecasting and demand-supply prediction** across districts, sectors, and trades. For these workloads, a dedicated Python service provides compelling technical advantages:
- **Mature Statistical Time-Series Ecosystem:** First-class, battle-tested implementations for seasonal decomposition, ETS / Holt-Winters, SARIMA/ARIMA, and structural state-space models (`statsmodels`, `pmdarima`).
- **Tabular Feature Engineering & ML Evaluation:** Native vectorised matrix operations (`numpy`, `pandas`, `scikit-learn`) for cross-validation (rolling origin backtesting), MAPE/RMSE scoring, confidence-interval estimation, and candidate scarcity classifiers.
- **Data-Science Maintainability:** Statistical diagnostics and backtesting pipelines remain concise and audit-friendly compared to re-implementing matrix algebra or ARIMA solvers from scratch in JavaScript.

---

## 4. Proposed Service Boundaries & Responsibilities

Should the Day 10 architecture checkpoint confirm the Python service is warranted, it will run strictly as an **additional bounded microservice** (`backend/forecasting-service`, internal port e.g. `8082` on `nexus-internal`), **not** as a replacement for `backend/intelligence-service` (`:8081`):

- **Existing Node.js `intelligence-service` (`:8081`) retains ownership of:**
  - Operational demand-supply gap queries, MongoDB read aggregations, ranking endpoints, metadata management, and API Gateway orchestration.
- **Future Python `forecasting-service` (`:8082`) would own exclusively:**
  - Time-series forecasting execution (Holt-Winters, ARIMA/regression, seasonal baselines).
  - Model training, rolling backtest evaluation metrics (`MAPE`, `RMSE`), and confidence intervals.
  - Generating versioned forecast projections written back via controlled API responses or domain persistence contracts.

---

## 5. Inter-Service Communication Patterns

Two clean, loosely coupled communication paths over `nexus-internal` (never exposed publicly):
1. **Synchronous Internal REST (`api-gateway` -> `intelligence-service` -> `forecasting-service`):**
   - For on-demand forecast inspection or targeted re-scoring with strict request timeouts (`AbortController`), correlation IDs (`X-Request-Id`), and circuit-breaking fallback in `intelligence-service`.
2. **Asynchronous Event-Driven Batch Runs (`Apache Kafka`):**
   - Triggered on scheduled recalculation or after normalized dataset ingestion (`lmis.jobs.clean` / `lmis.forecast.requested` -> `lmis.forecast.completed`), preventing HTTP thread blocking during multi-district batch training across hundreds of `(districtId, tradeId)` pairs.

---

## 6. Deployment, Scaling, Contracts, Monitoring & Error Handling

- **Independent Deployment & Scaling:** Built via its own minimal Dockerfile (`python:3.12-slim`) with Uvicorn/FastAPI and dedicated health/readiness endpoints (`/internal/health`, `/internal/ready`) in `docker-compose.yml`, allowing CPU/memory limits and horizontal replicas to scale independently of the API Gateway.
- **Versioned Data Contracts:** Exchange explicit JSON schemas (Pydantic v2 on Python matched to JSON Schema / Zod specs at the Node.js boundary), preserving **mandatory synthetic-data flags (`isSynthetic`, `sourceType`)** and strict domain counter separation (`jobVacanciesCount`, `trainingSeatsCount`, `certifiedCandidatesCount`, `availableJobSeekersCount`).
- **Observability:** Emit structured JSON logs with correlation IDs and expose Prometheus `/metrics` (inference latency histograms, failure counts, model run timestamps) compatible with NEXUS LMIS Grafana dashboards.
- **Resilient Error Handling:** Bounded execution timeouts, fallback to simpler baseline series or last cached valid forecast on non-convergent short series (< 12 months), and dead-letter topic routing for malformed Kafka batch events.

---

## 7. Avoiding Duplicated Business Logic

To prevent drift between Node.js and Python:
- **Single Owner per Domain Rule:** Authentication/RBAC, CSV validation, Zod normalisation, and taxonomy alias resolution stay **exclusively** in Node.js (`api-gateway` and `ingestion-service`). Python **consumes already-normalized canonical data**, never raw CSVs or alias dictionaries.
- **No Duplicated MongoDB Write Ownership:** Operational collections (`job_postings`, `training_capacity`, `skilled_candidates`, `geography_reference`) are owned solely by Ingestion/Intelligence Node.js services; Python operates strictly on clean historical series inputs and forecast outputs.
- **Day 10 Re-Evaluation Gate:** Baseline moving-average / linear-trend forecasting in Node.js Worker Threads vs introducing the Python service will be evaluated formally at Day 10 once baseline forecasting benchmarks and latency targets are measured.
