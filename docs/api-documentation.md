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
1. **Google OAuth Layer:** Frontend sends a Google Identity ID token (`idToken`) to `POST /api/auth/google`. Backend verifies signature, issuer, expiration, audience (`GOOGLE_CLIENT_ID`), and `email_verified === true` via `google-auth-library` (`OAuth2Client`).
2. **NEXUS LMIS Session Layer:** NEXUS LMIS never exposes Google's ID token as a long-term API bearer token. Instead, it resolves/creates a MongoDB `users` record and issues:
   - **Access Token (JWT HS256, default `15m`):** Returned in JSON (`accessToken`), signed with `iss`, `aud`, `exp`, `jti`, `sub` (`userId`), `role`, and `permissions` (no email/PII or secrets inside JWT). Sent via `Authorization: Bearer <accessToken>`.
   - **Refresh Token (Opaque CSPRNG, default `7d`):** Delivered via **`HttpOnly; SameSite=Strict; Path=/api/auth`** cookie (`Secure` in production / `AUTH_COOKIE_SECURE=auto`) and also accepted from JSON `{ refreshToken }` for API clients. Only its **SHA-256 hash (`tokenHash`)** is persisted in `refresh_tokens`.
3. **CSRF Mitigation Strategy:** Because refresh cookies carry `SameSite=Strict` + `Path=/api/auth` and protected API endpoints require explicit `Authorization: Bearer <token>` headers (never cookie auth), cross-origin CSRF form submissions and `fetch` calls cannot replay cookies against authenticated routes.

### Endpoints

| Method & Path | Auth | Request Body / Cookie | Response (`200` / `201`) | Key Error Codes |
| :--- | :--- | :--- | :--- | :--- |
| `POST /api/auth/register` | Public (Rate-limited) | `{ name, email, password }` (min 8, upper/lower/digit/symbol; `role` forbidden) | `201`: `{ accessToken, refreshToken, tokenType, expiresIn, refreshExpiresAt, permissions, user }` + `Set-Cookie` | `400 VALIDATION_ERROR`, `403 FORBIDDEN_ROLE_ASSIGNMENT`, `409 EMAIL_ALREADY_EXISTS`, `429 RATE_LIMIT_EXCEEDED` |
| `POST /api/auth/login` | Public (Rate-limited) | `{ email, password }` | `200`: Token bundle + `user` (`passwordHash` never returned) + `Set-Cookie` | `400 VALIDATION_ERROR`, `401 INVALID_CREDENTIALS` (generic), `429 RATE_LIMIT_EXCEEDED` |
| `POST /api/auth/google` | Public (Rate-limited) | `{ idToken }` | `200`: NEXUS token bundle + `user` (`passwordHash: null` if Google-only; safely links verified email without overwriting password/role) + `Set-Cookie` | `400 VALIDATION_ERROR`, `401 INVALID_GOOGLE_TOKEN` / `GOOGLE_TOKEN_EXPIRED` / `GOOGLE_EMAIL_NOT_VERIFIED`, `409 GOOGLE_ACCOUNT_CONFLICT`, `503 GOOGLE_OAUTH_NOT_CONFIGURED` |
| `POST /api/auth/refresh` | Refresh Cookie or Body (Rate-limited) | Cookie `nexus_refresh_token` or `{ refreshToken }` | `200`: Rotated `{ accessToken, refreshToken, ... }` + new `Set-Cookie` (old token revoked) | `401 MISSING_REFRESH_TOKEN` / `INVALID_REFRESH_TOKEN` / `REFRESH_TOKEN_EXPIRED` / `REFRESH_TOKEN_REUSED` (revokes whole token family) |
| `POST /api/auth/logout` | Refresh Cookie or Body | Cookie `nexus_refresh_token` or `{ refreshToken }` | `200`: `{ status: "ok", revoked: true \| false }` (clears cookie) | — |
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

## 4. Data Ingestion CLI & Library Contracts (Day 2 Implemented)

`backend/ingestion-service` exposes modular programmatic entry points (`ingestCsvContent`, `ingestCsvFile`, `ensureMongoCollectionsAndIndexes`) and CLI scripts (`npm run generate:sample`, `npm run ingest:sample`, `npm run db:init`) backed by `data/schemas/`. HTTP ingestion routes on `api-gateway` remain planned for upcoming phases.

## 5. Planned Endpoints (Upcoming Phases)

- `POST /api/ingestion/jobs`, `POST /api/ingestion/training` — Event-driven ingestion triggers (Day 7)
- `GET /api/analytics/national`, `GET /api/analytics/districts`, `GET /api/analytics/sectors` — Cached dashboard analytics
- `GET /api/forecasts` — District/trade/sector time-series forecasts
- `GET /api/alerts/gaps` — Ranked oversupply/undersupply alerts
- `GET /api/recommendations` — Training seat reallocation recommendations
- `GET /api/reports/export` — CSV/PDF policy exports
