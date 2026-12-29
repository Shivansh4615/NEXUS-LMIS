# NEXUS LMIS — Observability & Operational Runbook

> **Scope note:** Operational alerts described here monitor **application/service health** (Prometheus + Grafana). They are completely separate from the deterministic **synthetic labour-market indicator alerts** displayed inside the `/alerts` UI. No email, SMS, or PagerDuty delivery channels are configured.

## Stack Startup Modes (Docker Compose)

| Mode | Command | Containers |
|---|---|---|
| Default application stack | `docker compose up -d --wait` | **6** (`mongodb`, `redis`, `kafka`, `intelligence-service`, `api-gateway`, `frontend`) |
| Development overlay (localhost DB/broker debug ports) | `docker compose -f docker-compose.yml -f infrastructure/docker/docker-compose.dev.yml up -d --wait` | **6** |
| Worker-enabled stack | `docker compose --profile worker up -d --wait` | **7** (+ `ingestion-worker`) |
| Monitoring-enabled stack | `docker compose --profile monitoring up -d --wait` | **8** (+ `prometheus`, `grafana`) |
| Full stack (worker + monitoring) | `docker compose --profile worker --profile monitoring up -d --wait` | **9** |

Localhost-only monitoring endpoints (when `--profile monitoring` is active):
- **Prometheus:** `http://127.0.0.1:9090` (retention: `7d`)
- **Grafana:** `http://127.0.0.1:3001` (dashboard: **NEXUS LMIS — System Operations**, anonymous admin disabled)
- Internal `/metrics` endpoints (`api-gateway:5000/metrics`, `intelligence-service:8081/metrics`, `ingestion-worker:9100/metrics`) are **blocked with HTTP `404`** on public Nginx.

## Operational Procedures

### 1. Check Service Health *(Tested)*
```powershell
docker compose ps
node infrastructure/scripts/checkEnvironment.mjs
```

### 2. Inspect Logs *(Tested)*
```powershell
docker compose logs -f --tail=100 api-gateway intelligence-service
docker compose --profile worker logs -f --tail=100 ingestion-worker
```

### 3. Validate Prometheus Config & Alert Rules *(Tested)*
```powershell
docker run --rm --entrypoint promtool -v "${PWD}\infrastructure\prometheus:/etc/prometheus:ro" prom/prometheus:v2.55.1 check config /etc/prometheus/prometheus.yml
docker run --rm --entrypoint promtool -v "${PWD}\infrastructure\prometheus:/etc/prometheus:ro" prom/prometheus:v2.55.1 check rules /etc/prometheus/alerts.yml
```

### 4. Inspect Dead-Letter Events & Replay *(Implemented; CLI tested against dev overlay)*
```powershell
npm --prefix backend/ingestion-service run kafka:dlq:list
npm --prefix backend/ingestion-service run kafka:dlq:replay -- <eventId>
```

### 5. Recover Pending Cache Invalidations & Completion Publications *(Tested)*
The persistent `ingestion-worker` runs a bounded, non-overlapping recovery sweep every `15s` (`WORKER_RECOVERY_INTERVAL_MS`), draining:
- `event_processing_records` where `status="completed"` and `cacheInvalidationPending=true`
- `event_processing_records` where `status="completed"` and `completionPublishPending=true`

Check live gauges in Prometheus:
- `nexus_ingestion_pending_cache_invalidations`
- `nexus_ingestion_pending_completion_publications`

### 6. Diagnose Redis Outages *(Tested)*
- Analytics routes emit `X-Cache: BYPASS` and remain functional against MongoDB.
- Rate limiters fall back to a bounded per-instance in-memory store (`X-RateLimit-Store: memory_fallback`). **Never** execute `FLUSHDB` or `FLUSHALL` against shared Redis.

### 7. Diagnose Kafka Outages *(Tested)*
- `POST /api/ingestion/requests` returns `503 KAFKA_PUBLISH_FAILED` rather than falsely acknowledging ingestion.
- Once Kafka recovers, previously persisted `completionPublishPending` events drain automatically via the worker recovery sweep.

### 8. Diagnose Google OAuth Origin Errors *(Tested)*
If Chrome logs `[GSI_LOGGER]: The given origin is not allowed for the given client ID`:
1. Confirm `GOOGLE_CLIENT_ID` and `VITE_GOOGLE_CLIENT_ID` match identically in `.env` (rebuild `frontend` after changing `VITE_*`).
2. Confirm `http://localhost:3000` (exact scheme + port, no trailing slash) is saved under **Authorized JavaScript origins** in Google Cloud Console.
3. Verify `Referrer-Policy: strict-origin-when-cross-origin` is present on `/login`.

### 9. Troubleshoot Chrome Remote Debugging *(Documented)*
If browser automation reports `Could not find DevToolsActivePort`:
- Ensure Chrome is running and enable debugging at `chrome://inspect/#remote-debugging`.

### 10. Safe MongoDB Backup & Restore *(Documented — not executed destructively against active DB)*
```powershell
# Backup to timestamped archive (read-only against active DB)
docker exec nexus-mongodb sh -c 'mongodump --username "$MONGO_INITDB_ROOT_USERNAME" --password "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin --db nexus_lmis --archive=/tmp/nexus_backup.archive --gzip'
docker cp nexus-mongodb:/tmp/nexus_backup.archive .\backup_nexus_lmis.archive.gz

# Restore into an ISOLATED staging database (never overwrite active nexus_lmis without backup)
# mongorestore --nsFrom="nexus_lmis.*" --nsTo="nexus_lmis_restore_test.*" --archive=backup_nexus_lmis.archive.gz --gzip
```

## Security & Infrastructure Limitations
- Single-broker Kafka KRaft, single MongoDB, and single Redis instance are **not highly available**.
- Dependency advisories reported by `npm audit --omit=dev` (e.g., `mongodb` SRV/OIDC, `zod` oversized collections, `csv-parse` columns prototype path, `react-router` SSR/backslash) should be scheduled for major/minor upgrades post-v1.0.0; see Day 12 audit report for applicability notes.
- Production deployment requires HTTPS termination, strong externally injected secrets (see `.env.production.example`), and `AUTH_COOKIE_SECURE=true`.
