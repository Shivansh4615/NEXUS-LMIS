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

## 3. Authentication, JWT & Google OAuth 2.0 Endpoints (Day 6 Implemented)

All authentication endpoints are exposed through `api-gateway` (`/api/auth/*`) with Zod validation, targeted rate limiting (`express-rate-limit`), secret-free logs, and centralized JSON error handling.

### Token & Cookie Transport Architecture
1. **Google OAuth Layer:** Frontend sends a Google Identity ID token (`idToken`) to `POST /api/auth/google`. Backend verifies signature, issuer, expiration, audience (`GOOGLE_CLIENT_ID`), and `email_verified === true` via `google-auth-library` (`OAuth2Client`). Silent account linking requires an already verified email on password accounts to prevent pre-account takeover.
2. **NEXUS LMIS Session Layer:** NEXUS LMIS never exposes Google's ID token as a long-term API bearer token. Instead, it resolves/creates a MongoDB `users` record and issues:
   - **Access Token (JWT HS256, default `15m`):** Returned in JSON (`accessToken`), signed with `iss`, `aud`, `exp`, `jti`, `sub` (`userId`), `role`, and `permissions` (no email/PII or secrets inside JWT). Sent via `Authorization: Bearer <accessToken>`.
   - **Refresh Token (Opaque CSPRNG, default `7d`):** Delivered **exclusively** via **`HttpOnly; SameSite=Strict; Path=/api/auth`** cookie (`Secure` automatically enabled when `NODE_ENV=production`) — raw refresh tokens are **never** returned in JSON response bodies so browser JavaScript cannot read them under XSS. Cookie-free API clients may pass `{ refreshToken }` in request bodies as an input fallback only when no cookie is present. Only the **SHA-256 hash (`tokenHash`)** is persisted in `refresh_tokens`.
3. **CSRF & Proxy Mitigation Strategy:** Browser clients use `withCredentials: true` against `SameSite=Strict; Path=/api/auth` cookies, plus server-side `Origin` allowlist verification (`403 CSRF_ORIGIN_MISMATCH`) on cookie-backed `/refresh` and `/logout` requests. Express `trust proxy` defaults to `false` so spoofed `X-Forwarded-For` headers cannot bypass auth rate limits.

### Endpoints

| Method & Path | Auth | Request Body / Cookie | Response (`200` / `201`) | Key Error Codes |
| :--- | :--- | :--- | :--- | :--- |
| `POST /api/auth/register` | Public (Rate-limited) | `{ name, email, password }` (min 8, upper/lower/digit/symbol; `role` forbidden) | `201`: `{ accessToken, tokenType, expiresIn, refreshExpiresAt, permissions, user }` + `HttpOnly` `Set-Cookie` | `400 VALIDATION_ERROR`, `403 FORBIDDEN_ROLE_ASSIGNMENT`, `409 EMAIL_ALREADY_EXISTS`, `429 RATE_LIMIT_EXCEEDED` |
| `POST /api/auth/login` | Public (Rate-limited) | `{ email, password }` | `200`: Session JSON + `user` (`passwordHash` & `refreshToken` omitted) + `HttpOnly` `Set-Cookie` | `400 VALIDATION_ERROR`, `401 INVALID_CREDENTIALS` (generic), `429 RATE_LIMIT_EXCEEDED` |
| `POST /api/auth/google` | Public (Rate-limited) | `{ idToken }` | `200`: NEXUS session JSON + `user` (`passwordHash: null` if Google-only; safely links verified email accounts without overwriting password/role) + `HttpOnly` `Set-Cookie` | `400 VALIDATION_ERROR`, `401 INVALID_GOOGLE_TOKEN` / `GOOGLE_TOKEN_EXPIRED` / `GOOGLE_EMAIL_NOT_VERIFIED`, `409 GOOGLE_ACCOUNT_CONFLICT` / `ACCOUNT_LINKING_REQUIRES_VERIFIED_EMAIL`, `503 GOOGLE_OAUTH_NOT_CONFIGURED` |
| `POST /api/auth/refresh` | Refresh Cookie or Body (Rate-limited) | Cookie `nexus_refresh_token` (browser default) or `{ refreshToken }` | `200`: Rotated `{ accessToken, tokenType, expiresIn, refreshExpiresAt, permissions, user }` + new `HttpOnly` `Set-Cookie` (old token revoked) | `401 MISSING_REFRESH_TOKEN` / `INVALID_REFRESH_TOKEN` / `REFRESH_TOKEN_EXPIRED` / `REFRESH_TOKEN_REUSED` (revokes whole token family), `403 CSRF_ORIGIN_MISMATCH` |
| `POST /api/auth/logout` | Refresh Cookie or Body (Rate-limited) | Cookie `nexus_refresh_token` or `{ refreshToken }` | `200`: `{ status: "ok", revoked: true \| false }` (clears cookie) | `403 CSRF_ORIGIN_MISMATCH`, `429 RATE_LIMIT_EXCEEDED` |
| `GET /api/auth/me` | `Bearer <accessToken>` | — | `200`: `{ user, permissions }` | `401 AUTHENTICATION_REQUIRED` / `INVALID_TOKEN` / `TOKEN_EXPIRED` |
| `GET /api/auth/rbac/{admin\|planner\|analyst\|training-provider}` | Non-production test probes (`Bearer` + `authorize`) | — | `200`: `{ status: "ok", scope, role }` (returns `404` when `NODE_ENV=production`) | `401 AUTHENTICATION_REQUIRED`, `403 FORBIDDEN` |

### RBAC Roles & Permissions Matrix

| Role | Granted Permissions |
| :--- | :--- |
| **`admin`** | Full access (`users:read`, `users:manage`, `planning:read/write`, `recommendations:manage`, `analytics:read`, `forecasting:run`, `training_capacity:read/write`, `candidate_supply:read/write`) |
| **`planner`** | `planning:read`, `planning:write`, `recommendations:manage`, `analytics:read`, `training_capacity:read`, `candidate_supply:read` |
| **`analyst`** *(Safe Public Default)* | `analytics:read`, `forecasting:run`, `planning:read`, `training_capacity:read`, `candidate_supply:read` |
| **`training_provider`** | `training_capacity:read`, `training_capacity:write`, `candidate_supply:read`, `candidate_supply:write` |

---

## 4. Event-Driven Ingestion Endpoints (Day 7 Implemented on API Gateway)

Protected via Day 6 JWT `authenticate` + RBAC `authorize` middleware and backed by Apache Kafka (`nexus.ingestion.requested`) and MongoDB (`event_processing_records`). See [kafka-ingestion.md](kafka-ingestion.md) for full event contracts, ordering, retry, and DLQ procedures.

| Method & Path | Auth / RBAC | Request | Response | Key Errors |
| :--- | :--- | :--- | :--- | :--- |
| `POST /api/ingestion/requests` | `Bearer` + `admin`, `planner`, or `training_provider` | `{ datasetType, fileReference, sourceId?, isSynthetic?, correlationId?, provenance? }` (`.strict()`; no `..`, arbitrary paths, or user-chosen topics) | `202 Accepted`: `{ status: "accepted", data: { accepted: true, eventStatus: "published", processingStatus: "queued", topic, eventId, ingestionId, correlationId, partition, offset } }` | `400 VALIDATION_ERROR`, `401 AUTHENTICATION_REQUIRED`, `403 FORBIDDEN`, `503 KAFKA_BROKER_UNAVAILABLE` / `KAFKA_PUBLISH_FAILED` |
| `GET /api/ingestion/events/:eventId` | `Bearer` + any valid role | Path param `:eventId` | `200 OK`: `event_processing_records` status (`received` \| `processing` \| `completed` \| `failed` \| `dlq`), `attemptCount`, `replayCount`, `resultSummary`, `lastErrorCode` | `400 VALIDATION_ERROR`, `401 AUTHENTICATION_REQUIRED`, `404 EVENT_NOT_FOUND` |
| `GET /api/ingestion/health` | Public health endpoint | — | `200 OK` (or `503`) `{ status, service, dependencies: { kafka: { status, brokersCount, controllerId, topicsCount } }, timestamp }` | `503` when Kafka broker unreachable |

- `GET /api/health?deep=true` also includes `dependencies.kafka` diagnostics alongside `intelligenceService`, without blocking `/api/ready` in offline setups where Kafka is optional.
- `backend/ingestion-service` also exposes programmatic Kafka producer/consumer/DLQ replay modules and CLI tools (`npm run kafka:consumer`, `npm run kafka:dlq:list`, `npm run kafka:dlq:replay`).

## 5. Analytics Aggregation & Cached Read Endpoints (Day 8 Implemented)

Intelligence Service (`:8081`) serves MongoDB aggregation pipelines under `/internal/*`; API Gateway (`:5000`) validates query params, forwards `x-correlation-id`, applies `analytics_read` Redis Lua rate limiting (`200 / 15m`), and caches `2xx` responses via versioned Redis keys (`X-Cache: HIT | MISS | BYPASS`). See [redis-caching.md](redis-caching.md).

| Gateway Endpoint | Intelligence Upstream | Cache Scope / Default TTL | Notes |
| :--- | :--- | :--- | :--- |
| `GET /api/analytics/overview` | `GET /internal/overview` | `overview` / `300s` | Distinct demand, capacity, certified, graduate, seeker, active, employed metrics + time series + provenance |
| `GET /api/analytics/geography` | `GET /internal/geography` | `geography` / `300s` | State-level summary (`DL`, `HR`, `PB`) |
| `GET /api/analytics/geography/:stateId/districts` | `GET /internal/geography/:stateId/districts` | `district` / `300s` | Paginated district metrics; preserves `lgdCode: null` unverified |
| `GET /api/analytics/districts/:districtId` | `GET /internal/districts/:districtId` | `district` / `300s` | District detail with sector/trade breakdown & time series |
| `GET /api/analytics/sectors` | `GET /internal/sectors` | `sector` / `600s` | Paginated sector aggregations |
| `GET /api/analytics/sectors/:sectorId` | `GET /internal/sectors/:sectorId` | `sector` / `600s` | Sector detail with district/trade breakdown & time series |
| `GET /api/analytics/trades` | `GET /internal/trades` | `trade` / `600s` | Paginated trade aggregations (`ncoCode`/`nsqfLevel` unverified `null` preserved) |
| `GET /api/analytics/trades/:tradeId` | `GET /internal/trades/:tradeId` | `trade` / `600s` | Trade detail with district breakdown & time series |

## 6. Forecasting & Decision Intelligence Endpoints (Day 9 Implemented)

All endpoints require Bearer JWT (`admin`, `planner`, `analyst`, or `training_provider`), rate limiting (`analytics_read`), and Redis versioned caching (`forecast`, `gaps`, `alerts`, `recommendations` — invalidated automatically after successful Kafka ingestion). See [forecasting-methodology.md](forecasting-methodology.md).

| Gateway Endpoint | Intelligence Upstream | Cache Scope / TTL | Query Params |
| :--- | :--- | :--- | :--- |
| `GET /api/forecasts/models` | `GET /internal/forecasts/models` | `forecast` / `900s` | — |
| `GET /api/forecasts` & `/api/forecasts/demand` | `GET /internal/forecasts/demand` | `forecast` / `900s` | `stateId`, `districtId`, `sectorId`, `tradeId`, `fromPeriod`, `toPeriod`, `horizonMonths` (`3`\|`6`), `includeSynthetic`, `page`, `limit` |
| `GET /api/analytics/gaps` | `GET /internal/analytics/gaps` | `gaps` / `300s` | Above + `basis` (`observed`\|`forecast`), `sortBy`, `classification` |
| `GET /api/analytics/shortages` | `GET /internal/analytics/shortages` | `gaps` / `300s` | Above + `basis`, `sortBy` |
| `GET /api/analytics/oversupply` | `GET /internal/analytics/oversupply` | `gaps` / `300s` | Above + `basis`, `sortBy` |
| `GET /api/alerts` | `GET /internal/alerts` | `alerts` / `300s` | Above + `severity`, `alertType` |
| `GET /api/recommendations` | `GET /internal/recommendations` | `recommendations` / `300s` | Above + `priority`, `proposedAction` |

- `GET /api/analytics/gaps` / `shortages` / `oversupply` responses include `indicatorType` (`"heuristic_potential_mismatch_indicator"`), `supplyScenario` (`"observed"` | `"prior-period-constant-supply-assumption"` | `"constant-supply-assumption"`), `supportingMetrics.supplySource` (`"skilled_candidates"` | `"historical_demand_snapshot"` | `"skilled_candidates_prior_period"` | `"unavailable"`), and `measurementCompatibility` (`periodAligned`, `provenanceCompatible`, `verifiedWorkerShortage: false`). Supply rows **later than** `demandPeriod` are never used as prior-period fallbacks, and genuine `0` supply never falls back.
- `GET /api/analytics/data-sources` (`GET /internal/data-sources`, cached under `taxonomy` scope / `3600s`) — read-only live MongoDB counts, coverage periods, freshness timestamps, missing `expiryDate` counts, unverified LGD/NCO/NSQF statuses, `dataQualityScore: null`, and researched unconnected official Indian portals (no PII, secrets, or filesystem paths).
- `GET /api/alerts` and `GET /api/recommendations` propagate `supplyScenario`, `supplySource`, `isRetrospective`, `isSynthetic`, and explicit disclaimers (`isVerifiedRealWorldEmergency: false`, `advisoryOnly: true`, `requiresHumanPlannerReview: true`, `seatEstimateType: "conditional_gross_seat_equivalent"` | `null`, `netsOutInFlightCohorts: false`).

## 7. Planned Endpoints (Upcoming Phases)

- `GET /api/reports/export` — CSV/PDF policy exports
