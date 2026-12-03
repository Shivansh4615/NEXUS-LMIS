# API Documentation — NEXUS LMIS

> **Scope Note:** Only endpoints verified in the codebase are marked **Implemented**. All domain endpoints are marked **Planned**.

## 1. Base URLs

- **API Gateway (Public Entry):** `http://localhost:5000/api`
- **Intelligence Service (Internal Only):** `http://localhost:8081/internal`

---

## 2. Implemented Endpoints (Day 1)

### `GET /api/health` (`api-gateway`)
Returns API Gateway liveness and optionally probes downstream `intelligence-service`.

**Query Parameters:**
- `deep` (optional, `"true" | "false"`, default `"false"`): When `"true"`, probes `GET /internal/health`. Invalid values return `400 VALIDATION_ERROR`.

**Sample Response (`200 OK`):**
```json
{
  "status": "ok",
  "service": "nexus-api-gateway",
  "version": "0.1.0",
  "environment": "development",
  "uptimeSeconds": 12,
  "timestamp": "2026-12-03T04:55:00.000Z"
}
```

**Error Format (`400` / `404` / `500`):**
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
  "timestamp": "2026-12-03T04:55:00.000Z"
}
```

---

### `GET /internal/health` (`intelligence-service`)
Returns Spring Boot Intelligence Service liveness and optional MongoDB connectivity ping.

**Query Parameters:**
- `checkDb` (optional, `boolean`, default `false`): When `true`, executes a `ping: 1` command against MongoDB and reports `"up"`, `"degraded"`, or `"unreachable"`. Non-boolean values return `400 INVALID_PARAMETER`.

**Sample Response (`200 OK`):**
```json
{
  "status": "ok",
  "service": "nexus-intelligence-service",
  "version": "0.1.0",
  "timestamp": "2026-12-03T04:55:00.000Z",
  "dependencies": {
    "mongodb": "skipped"
  }
}
```

### `GET /actuator/health` (`intelligence-service`)
Spring Boot Actuator health endpoint for infrastructure monitoring.

---

## 3. Planned Endpoints (Upcoming Phases)

- `POST /api/auth/login`, `POST /api/auth/refresh`, `GET /api/auth/me` — JWT authentication & RBAC
- `POST /api/ingestion/jobs`, `POST /api/ingestion/training` — Event-driven ingestion triggers
- `GET /api/analytics/national`, `GET /api/analytics/districts`, `GET /api/analytics/sectors` — Cached dashboard analytics
- `GET /api/forecasts` — District/trade/sector time-series forecasts
- `GET /api/alerts/gaps` — Ranked oversupply/undersupply alerts
- `GET /api/recommendations` — Training seat reallocation recommendations
- `GET /api/reports/export` — CSV/PDF policy exports
