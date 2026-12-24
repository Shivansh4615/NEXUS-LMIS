# Redis Caching, Distributed Rate Limiting & Intelligence APIs — NEXUS LMIS (Day 8)

## 1. Architecture Overview

- **API Gateway (`backend/api-gateway`)** owns the shared singleton official `redis` client ([redis.js](../backend/api-gateway/src/config/redis.js)), versioned response cache ([cacheService.js](../backend/api-gateway/src/services/cacheService.js)), Express caching middleware ([cacheMiddleware.js](../backend/api-gateway/src/middleware/cacheMiddleware.js)), and Redis-backed Lua atomic rate limiting ([rateLimiter.js](../backend/api-gateway/src/middleware/rateLimiter.js)).
- **Intelligence Service (`backend/intelligence-service`)** remains the single source of truth for analytical MongoDB aggregation pipelines ([analyticsRepository.js](../backend/intelligence-service/src/repositories/analyticsRepository.js)).
- **Ingestion Service (`backend/ingestion-service`)** triggers post-persistence cache invalidation via [cacheInvalidator.js](../backend/ingestion-service/src/kafka/cacheInvalidator.js) strictly after MongoDB `event_processing_records.status = 'completed'`.

## 2. Cache Key Convention & TTL Policies

Format: `nexus:v1:<scope>:v<epoch>[:<identifier>]:<sha256_16_normalized_filters>`

| Scope | Example Key | Default TTL | Env Override |
|---|---|---|---|
| `overview` | `nexus:v1:overview:v0:<hash>` | `300s` (5 min) | `CACHE_TTL_OVERVIEW_SECONDS` |
| `geography` | `nexus:v1:geography:v0:<hash>` | `300s` (5 min) | `CACHE_TTL_GEOGRAPHY_SECONDS` |
| `district` | `nexus:v1:district:v0:PB-LDH:<hash>` | `300s` (5 min) | `CACHE_TTL_GEOGRAPHY_SECONDS` |
| `sector` | `nexus:v1:sector:v0:SEC-MFG:<hash>` | `600s` (10 min) | `CACHE_TTL_SECTOR_TRADE_SECONDS` |
| `trade` | `nexus:v1:trade:v0:TRD-CNC:<hash>` | `600s` (10 min) | `CACHE_TTL_SECTOR_TRADE_SECONDS` |
| `taxonomy` | `nexus:v1:taxonomy:v0:<hash>` | `3600s` (1 hr) | `CACHE_TTL_TAXONOMY_SECONDS` |
| `forecast` | `nexus:v1:forecast:v0:<geo>:<sec>:<trd>` | `900s` (15 min) | `CACHE_TTL_FORECAST_SECONDS` |

- Default namespace version starts at **`0`** so the very first atomic `INCR nexus:ver:<scope>` transitions `0 -> 1`, immediately invalidating cached `v0` entries with zero `KEYS *` scans.
- **Eventual Cache Consistency & Failure Recovery:** Upon successful MongoDB ingestion persistence, `event_processing_records.markCompleted` atomically persists `cacheInvalidationPending: true`. Only after Redis `INCR` succeeds does `markCacheInvalidated` clear the marker (`cacheInvalidationPending: false`, `cacheInvalidatedAt`). If Redis is unavailable or the worker crashes before invalidation, completed-event Kafka replays **and** `flushPendingCacheInvalidations()` on worker startup automatically retry the pending invalidation without re-ingesting CSV rows into MongoDB. Redis TTL remains the upper-bound fallback.
- In-flight identical cache misses coalesce via single-flight promises to mitigate cache stampedes.
- Cached envelopes (`{ schemaVersion: 1, scope, cachedAt, data }`) are validated on read; corrupt JSON is evicted immediately.
- Responses with errors (`>= 400`), `Set-Cookie`, or auth payloads are **never** cached. Clients receive safe `X-Cache: HIT | MISS | BYPASS` headers without raw Redis keys.

## 3. Distributed Rate Limiting Policy Tiers

Implemented via an atomic Redis Lua script (`INCR` + conditional `PEXPIRE` + `PTTL`) returning standard `RateLimit-Limit`, `RateLimit-Remaining`, `RateLimit-Reset`, `Retry-After` (on `429`), and `X-RateLimit-Store: redis | memory_fallback`:

| Policy | Endpoints | Default Limit | Env Keys |
|---|---|---|---|
| `auth` | `/api/auth/{register,login,google,refresh,logout}` | `30 / 15m` | `AUTH_RATE_LIMIT_*` |
| `ingestion` | `POST /api/ingestion/requests` | `20 / 15m` | `INGESTION_RATE_LIMIT_*` |
| `analytics_read` | `GET /api/analytics/*` | `200 / 15m` | `ANALYTICS_RATE_LIMIT_*` |
| `api` | General authenticated APIs | `100 / 15m` | `RATE_LIMIT_*` |

- Respects `TRUST_PROXY=false` default so forged `X-Forwarded-For` headers cannot bypass limits.
- If Redis becomes unreachable, traffic falls back automatically to **`BoundedMemoryRateStore`** (capped at `10,000` keys; never evicts un-expired active entries — fails closed with `429` for unseen keys when saturated so rotating keys cannot flush bans). **Note:** During a Redis outage, memory fallback is **per-instance, NOT distributed** (effective limit across `N` instances scales up to `N * max` until Redis recovers).

## 4. Measured Live Performance (Docker Desktop, Synthetic Pilot Dataset: 3,240 Docs/Collection)

Measured against live `nexus-api-gateway` (`:5000`) -> `nexus-intelligence-service` (`:8081`) -> `nexus-mongodb` (`7.0.14`) and `nexus-redis` (`7.4.1-alpine`) starting from a clean isolated namespace version (`1` cold MISS + `5` warm HITs per endpoint; overall hit ratio **`0.8333`** = `40/48`; shared/production tests must use targeted key deletion or `INCR` namespace bumps — **never** `FLUSHDB`/`FLUSHALL`):

| Endpoint | Status | Size (B) | Cold MISS (ms) | Mongo Agg (ms) | Avg Warm HIT (ms) | Redis GET (ms) | Speedup |
|---|---:|---:|---:|---:|---:|---:|---:|
| `GET /api/analytics/overview` | `200` | `4,104` | `52.21` | `10.83` | `4.92` | `0.47` | **10.6x** |
| `GET /api/analytics/geography` | `200` | `1,277` | `12.12` | `5.93` | `3.91` | `0.31` | **3.1x** |
| `GET /api/analytics/geography/PB/districts` | `200` | `2,101` | `13.45` | `6.71` | `2.87` | `0.23` | **4.7x** |
| `GET /api/analytics/districts/PB-LDH` | `200` | `11,486` | `21.39` | `14.18` | `3.59` | `0.35` | **6.0x** |
| `GET /api/analytics/sectors` | `200` | `2,746` | `9.62` | `4.48` | `3.51` | `0.30` | **2.7x** |
| `GET /api/analytics/sectors/SEC-MFG` | `200` | `9,413` | `16.42` | `10.09` | `3.47` | `0.33` | **4.7x** |
| `GET /api/analytics/trades` | `200` | `8,261` | `10.64` | `4.37` | `3.53` | `0.28` | **3.0x** |
| `GET /api/analytics/trades/TRD-CNC` | `200` | `8,084` | `14.74` | `7.71` | `2.80` | `0.27` | **5.3x** |

*Note: Single-host localhost Docker measurements reflect pilot-scale synthetic data (12 districts, 5 sectors, 15 trades, 3,240 records per transactional collection); production multi-host latencies will differ with network RTT and dataset volume.*
