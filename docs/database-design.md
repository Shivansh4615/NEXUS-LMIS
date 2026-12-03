# Database & Caching Design — NEXUS LMIS

## 1. Storage Engine Overview

NEXUS LMIS uses **MongoDB 7.0** as its primary operational and analytical document store, paired with **Redis 7.4** for low-latency caching and distributed API rate limiting.

## 2. Implemented Schema (Day 1)

### `system_metadata` (Node.js MongoDB Driver + Zod — Implemented in `backend/intelligence-service`)
Tracks dataset ingestion timestamps, model version metadata, and system execution markers.

| Field | Type | Notes |
| :--- | :--- | :--- |
| `_id` | `ObjectId / String` | Primary key |
| `key` | `String` | Unique metadata identifier |
| `value` | `String` | Metadata payload/version |
| `updatedAt` | `Instant` | Last update UTC timestamp |

## 3. Planned MongoDB Collections (Upcoming Phases)

The following collections are part of the target domain model and will be implemented with indexes during the Data Modelling & Ingestion phases:

- `users`: Planner accounts, hashed credentials, roles (`MSDE_ADMIN`, `NCVET_ANALYST`, `STATE_PLANNER`, `DISTRICT_PLANNER`), state/district scope.
- `districts`: Census/LGD district codes, state mapping, GeoJSON centroids/boundaries, industrial profile tags.
- `sectors`: Sector Skill Council (SSC) identifiers and industry classifications.
- `trades`: NCVET NSQF-aligned trade codes, duration, qualification level, sector reference.
- `job_postings`: Normalised demand events (trade, district, sector, vacancies, source, posted date, deduplication hash).
- `training_capacity`: ITI/centre sanctioned seats, enrolled count, certified candidates per district-trade-year.
- `skilled_candidates`: Certified/placed candidate aggregates by district, trade, and quarter.
- `historical_demand`: Aggregated time-series demand-supply snapshots for forecasting input.
- `forecasts`: Generated future demand projections, confidence intervals, model metadata.
- `recommendations`: Ranked seat expansion/reduction recommendations with severity scores and rationale.
- `data_source_metadata`: Ingestion run logs, source checksums, dead-letter counts.

## 4. Redis Keyspace Plan (Upcoming Phases)

Configured with `maxmemory 256mb` and `allkeys-lru` eviction in `infrastructure/redis/redis.conf`:
- `lmis:dash:{scope}:{hash}` — Cached national/state/district dashboard summaries (configurable TTL).
- `lmis:forecast:{district}:{trade}` — Cached forecast responses invalidated on new model runs.
- `lmis:ratelimit:{ip_or_user}` — Sliding-window/token-bucket distributed rate-limit counters.
