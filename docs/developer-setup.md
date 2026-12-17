# Developer Onboarding & Local Environment Setup — NEXUS LMIS

This guide covers every step required for a new engineer to configure, start, test, troubleshoot, and safely shut down **NEXUS LMIS** locally.

---

## 1. Prerequisites & Required Software Versions

| Tool | Required Version | Purpose |
| :--- | :--- | :--- |
| **Node.js** | `>= 22.0.0` (tested on `v24.13.0` / CI `v22`) | Backend services, ingestion scripts, frontend tooling |
| **npm** | `>= 10.0.0` | Package management and workspace scripts |
| **Docker Desktop** | Docker Engine `24+` with Compose v2 (`docker compose`) | 6-container local stack (MongoDB, Redis, Kafka, services) |
| **Git** | `>= 2.40` | Feature branching and PR workflow |
| **GitHub CLI (`gh`)** | Optional (`>= 2.40`) | Issue, milestone, and PR lifecycle workflows |

Verify local versions:
```powershell
node -v
npm -v
docker --version
docker compose version
git --version
```

---

## 2. Clone the Repository

```powershell
git clone https://github.com/Shivansh4615/NEXUS-LMIS.git
cd "NEXUS LMIS"
git switch develop
git pull --ff-only origin develop
```

---

## 3. Environment Configuration

Copy the root template before starting containers or services:
```powershell
Copy-Item .env.example .env
```

For standalone per-service runs outside Docker Compose, service-specific templates are also available:
- [frontend/.env.example](../frontend/.env.example)
- [backend/api-gateway/.env.example](../backend/api-gateway/.env.example)
- [backend/intelligence-service/.env.example](../backend/intelligence-service/.env.example)
- [backend/ingestion-service/.env.example](../backend/ingestion-service/.env.example)

### Development, Testing & Production Environment Rules
- **`development` / `test`:** Backend services provide non-sensitive localhost defaults only (`localhost:27017`, `localhost:5000`, `localhost:8081`). **No passwords or JWT secrets are hardcoded in source code.**
- **`production` (`NODE_ENV=production`):** Startup Zod validation requires explicit `MONGODB_URI`, `REDIS_URL`, and `JWT_SECRET` (API Gateway) and explicit `MONGODB_URI` (Intelligence & Ingestion Services). Missing or malformed values fail fast at startup without exposing credential strings.
- **`STRICT_PRODUCTION_SECRETS=true`:** Rejects any `change_me_*` placeholder strings at startup. Keep `false` only for local Docker evaluation; always set `true` and rotate secrets for staging/production.
- **Git Safety:** `.env`, `.env.*`, `backend/*/.env*`, and `frontend/.env*` are ignored via [.gitignore](../.gitignore) (except `*.env.example`). Never commit real secrets.

---

## 4. Dependency Installation

Install dependencies for each Node.js package:
```powershell
npm --prefix frontend install
npm --prefix backend/api-gateway install
npm --prefix backend/intelligence-service install
npm --prefix backend/ingestion-service install
```

In CI or reproducible installs, replace `install` with `ci`.

---

## 5. Starting Docker Desktop

1. Launch **Docker Desktop** and wait until the engine status shows **Running**.
2. Verify Docker responsiveness:
```powershell
docker info
npm run compose:validate
```

---

## 6. Starting All Services (6-Container Stack)

Default mode isolates `mongodb`, `redis`, `kafka`, and `intelligence-service` on the internal bridge network (`nexus-internal`), exposing only `frontend` (`:3000`) and `api-gateway` (`:5000`):
```powershell
npm run compose:up
```

If you need direct host access on `127.0.0.1` (`27017` MongoDB, `6379` Redis, `29092` Kafka external listener, `8081` Intelligence) for local scripts, workers, or integration tests:
```powershell
npm run compose:up:dev
```

Verify container status:
```powershell
npm run compose:ps
```

All six containers should show `Up (... ) (healthy)`:
1. `nexus-mongodb` (`mongo:7.0.14`)
2. `nexus-redis` (`redis:7.4.1-alpine`)
3. `nexus-kafka` (`apache/kafka:3.8.1` KRaft)
4. `nexus-intelligence-service` (`:8081` internal)
5. `nexus-api-gateway` (`:5000`)
6. `nexus-frontend` (`:3000`)

---

## 7. Running Individual Services Locally

Start services independently in separate terminals (when infrastructure dependencies are running via `npm run compose:up:dev`):
```powershell
# Terminal 1 — Intelligence Service (:8081)
npm run dev:intelligence

# Terminal 2 — API Gateway (:5000)
npm run dev:gateway

# Terminal 3 — React + Vite Frontend (:3000)
npm run dev:frontend
```

For production-mode local startup inside each service:
```powershell
npm --prefix backend/intelligence-service start
npm --prefix backend/api-gateway start
npm --prefix frontend run start
```

---

## 8. Running Tests & Syntax Checks

Run all four workspace test suites from root:
```powershell
npm test
```

Or run individual suites:
```powershell
npm run test:ingestion
npm run test:intelligence
npm run test:gateway
npm run test:frontend
```

For live service readiness checks against running HTTP processes:
```powershell
npm --prefix backend/api-gateway run health:ready
npm --prefix backend/intelligence-service run health:ready
```

Run lightweight Node.js ESM syntax verification (`node --check`) across all packages:
```powershell
npm run lint
```

---

## 9. Running Frontend Production Build

```powershell
npm run build
```

Output bundle artifacts are emitted under `frontend/dist/` (Git-ignored).

---

## 10. Running Database Migrations & Audits

Database initialization, `$jsonSchema` validation enforcement, compound/partial index setup, and audits run via `backend/ingestion-service`. When using the isolated Docker network (`nexus-internal`), run against `mongodb:27017`; with `compose:up:dev`, run directly against `localhost:27017`:

```powershell
# Inspect live collections, validators, custom/total indexes, and document compliance
npm run db:audit

# Validate existing records, apply Day 4 $jsonSchema validators & 51 custom indexes idempotently
npm run db:migrate

# Reversibly clear validators and drop Day 4 compound index additions (if needed)
npm run --prefix backend/ingestion-service db:migrate:rollback

# Apply/audit Day 7 event_processing_records migration & Kafka DLQ tooling
npm run db:migrate:events
npm run db:audit:events
npm run kafka:consumer            # Start local Kafka ingestion worker (requires compose:up:dev)
npm run test:integration:ingestion # Run live Kafka + MongoDB integration suite
```

If running against internal `nexus-mongodb` without host port `27017` exposed:
```powershell
docker run --rm --network nexuslmis_nexus-internal -v "${PWD}:/workspace" -w /workspace/backend/ingestion-service `
  -e MONGODB_URI="mongodb://nexus_admin:change_me_mongo_password@mongodb:27017/nexus_lmis?authSource=admin" `
  -e MONGO_DB_NAME="nexus_lmis" node:22-alpine npm run db:audit
```

---

## 11. Checking Service & Infrastructure Health

Run the automated end-to-end environment check from root:
```powershell
npm run health:check
```

Or probe endpoints manually:
- **API Gateway Liveness:** `GET http://localhost:5000/api/health?deep=true` (`200 OK`, includes `intelligenceService` and `kafka`)
- **API Gateway Kafka Health:** `GET http://localhost:5000/api/ingestion/health` (`200 OK` when Kafka broker reachable; `503` otherwise)
- **API Gateway Readiness:** `GET http://localhost:5000/api/ready` (`200 OK` when `intelligence-service` + `mongodb` are up; `503` otherwise)
- **Frontend:** `http://localhost:3000/` (`200 OK`)
- **MongoDB Ping:**
  ```powershell
  docker exec nexus-mongodb sh -c 'mongosh --quiet --username "$MONGO_INITDB_ROOT_USERNAME" --password "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin --eval "db.adminCommand({ ping: 1 })"'
  ```
- **Redis Ping (`PONG`):**
  ```powershell
  docker exec nexus-redis sh -c 'REDISCLI_AUTH="$REDIS_PASSWORD" redis-cli ping'
  ```
- **Kafka Topics:**
  ```powershell
  docker exec nexus-kafka /opt/kafka/bin/kafka-topics.sh --bootstrap-server localhost:9092 --list
  ```

---

## 12. Viewing Container Logs

```powershell
# All services (tail last 100 lines and follow)
npm run compose:logs

# Single service logs
docker compose logs -f --tail=100 api-gateway
docker compose logs -f --tail=100 intelligence-service
docker compose logs -f --tail=100 mongodb
```

---

## 13. Troubleshooting Common Errors

| Symptom | Likely Cause | Resolution |
| :--- | :--- | :--- |
| `Invalid ... environment configuration` on startup | Missing/empty required production env var or invalid URI scheme | Verify `.env` exists (`Copy-Item .env.example .env`); check `MONGODB_URI` starts with `mongodb://` and `JWT_SECRET` >= 16 chars in production |
| `503 Service Unavailable` from `/api/ready` | `intelligence-service` or `mongodb` still booting or unreachable | Check `docker compose ps` and `docker compose logs intelligence-service mongodb` |
| `ECONNREFUSED 127.0.0.1:27017` when running local ingestion script | Host ports aren't exposed under default `docker-compose.yml` | Use `npm run compose:up:dev` (exposes internal ports on `127.0.0.1`) or run the script on `nexuslmis_nexus-internal` via Docker |
| MongoDB error code `121` (`Document failed validation`) | Document violates strict `$jsonSchema` (negative integer, missing provenance, bad `YYYY-MM` period) | Run Zod validation first or inspect schema rules in [collectionValidators.js](../backend/ingestion-service/src/constants/collectionValidators.js) |
| Port `3000` or `5000` already in use | Previous local server or another app bound the port | Override `FRONTEND_PORT` / `API_GATEWAY_PORT` in `.env` or stop the conflicting process |
| `docker compose up --build` fails offline | npm/Docker Hub DNS unavailable during image layer pull/install | Verify host internet/DNS, or start cached images without `--build` via `npm run compose:up` |

---

## 14. Safely Shutting Down the Environment

Stop containers while **preserving all persistent MongoDB, Redis, and Kafka volumes**:
```powershell
npm run compose:down
```

> [!CAUTION]
> **NEVER execute `docker compose down -v`.** Passing `-v` permanently deletes `nexus_mongo_data`, `nexus_redis_data`, and `nexus_kafka_data`, wiping ingested labour-market collections and schema migration state.
