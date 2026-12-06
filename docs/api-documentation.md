# API Documentation — NEXUS LMIS

> **Scope Note:** Only endpoints verified in the codebase are marked **Implemented**. All domain endpoints are marked **Planned**.

## 1. Base URLs

- **API Gateway (Public Entry):** `http://localhost:5000/api`
- **Intelligence Service (Internal Only):** `http://localhost:8081/internal`

---

## 2. Implemented Endpoints (Day 1)

### Liveness Probes (Process Running)

#### `GET /api/health` (`api-gateway`)
Returns API Gateway process liveness (`200 OK`). Optionally probes `GET /internal/health` when `?deep=true`.

**Query Parameters:**
- `deep` (optional, `"true" | "false"`, default `"false"`): Invalid values return `400 VALIDATION_ERROR`.

**Sample Response (`200 OK`):**
```json
{
  "status": "ok",
  "check": "liveness",
  "service": "nexus-api-gateway",
  "version": "0.1.0",
  "environment": "development",
  "uptimeSeconds": 12,
  "timestamp": "2026-12-03T05:10:00.000Z"
}
```

#### `GET /internal/health` (`intelligence-service`)
Returns Intelligence Service process liveness (`200 OK`).

**Sample Response (`200 OK`):**
```json
{
  "status": "ok",
  "check": "liveness",
  "service": "nexus-intelligence-service",
  "version": "0.1.0",
  "runtime": "nodejs",
  "uptimeSeconds": 12,
  "timestamp": "2026-12-03T05:10:00.000Z"
}
```

---

### Readiness Probes (Mandatory Dependencies Available)

#### `GET /internal/ready` (`intelligence-service`)
Pings mandatory **MongoDB** dependency (`ping: 1` with 1.5s timeout).
- Returns **`200 OK`** (`status: "ready"`) when MongoDB responds `"up"`.
- Returns **`503 Service Unavailable`** (`status: "not_ready"`) when MongoDB is `"unreachable"` or `"degraded"`.

**Sample Failure Response (`503 Service Unavailable`):**
```json
{
  "status": "not_ready",
  "check": "readiness",
  "service": "nexus-intelligence-service",
  "version": "0.1.0",
  "runtime": "nodejs",
  "timestamp": "2026-12-03T05:10:00.000Z",
  "dependencies": {
    "mongodb": "unreachable"
  }
}
```

#### `GET /api/ready` (`api-gateway`)
Probes mandatory downstream `intelligence-service` readiness (`GET /internal/ready`).
- Returns **`200 OK`** (`status: "ready"`) when `intelligence-service` and its mandatory MongoDB dependency are ready.
- Returns **`503 Service Unavailable`** (`status: "not_ready"`) when `intelligence-service` is unreachable or returns `503`.

---

### Standard Error Format (`400` / `404` / `500`)
```json
{
  "status": "error",
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request validation failed",
    "details": {
      "query": {
        "deep": ["Invalid enum value. Expected 'true' | 'false', received 'invalid'"]
      }
    }
  },
  "timestamp": "2026-12-03T05:10:00.000Z"
}
```

---

## 3. Data Ingestion CLI & Library Contracts (Day 2 Implemented)

`backend/ingestion-service` exposes modular programmatic entry points (`ingestCsvContent`, `ingestCsvFile`, `ensureMongoCollectionsAndIndexes`) and CLI scripts (`npm run generate:sample`, `npm run ingest:sample`, `npm run db:init`) backed by `data/schemas/`. HTTP ingestion routes on `api-gateway` remain planned for upcoming phases.

## 4. Planned Endpoints (Upcoming Phases)

- `POST /api/auth/login`, `POST /api/auth/refresh`, `GET /api/auth/me` — JWT authentication & RBAC
- `POST /api/ingestion/jobs`, `POST /api/ingestion/training` — Event-driven ingestion triggers
- `GET /api/analytics/national`, `GET /api/analytics/districts`, `GET /api/analytics/sectors` — Cached dashboard analytics
- `GET /api/forecasts` — District/trade/sector time-series forecasts
- `GET /api/alerts/gaps` — Ranked oversupply/undersupply alerts
- `GET /api/recommendations` — Training seat reallocation recommendations
- `GET /api/reports/export` — CSV/PDF policy exports
