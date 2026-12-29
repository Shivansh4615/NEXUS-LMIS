# NEXUS LMIS — Academic Evaluation & Demonstration Guide

> **Framing note:** Present NEXUS LMIS accurately as an **integrated MVP demonstrable labour-market intelligence system** built on a synthetic 12-district pilot dataset (`Punjab`, `Haryana`, `Delhi`, `3,240` records per dataset = `12,960` total). Do **not** present it as an officially deployed government portal or claim official MSDE/NCS/PLFS integration.

## 17-Step Demonstration Sequence (~10–12 minutes)

1. **Problem Statement (1 min):** District skill planners need separate, comparable views of job demand flows, candidate supply stocks, and training capacity — not conflated headline totals.
2. **System Architecture (1 min):** React 18 SPA → Nginx same-origin `/api` proxy → Express API Gateway (JWT/OAuth/RBAC/Redis cache/rate limiting) → Intelligence Service (`:8081`) → MongoDB 7; async ingestion via Apache Kafka KRaft → persistent `ingestion-worker` (`:9100`) → MongoDB + Redis versioned cache invalidation; Prometheus + Grafana (`:9090` / `:3001`).
3. **Google Sign-In / Auth Security (1 min):** Open `/login`, show official Google Identity Services button (and email/password option), explain server-side ID-token verification, in-memory access tokens (zero tokens in `localStorage`/`sessionStorage`), `HttpOnly; SameSite=Strict` rotating refresh cookies, and family revocation on logout.
4. **Overview Dashboard (30s):** Show live KPIs, synthetic pilot disclosure banner, reporting cutoff, and separate demand vs supply vs training seat metrics.
5. **Global & Geographical Filters (30s):** Filter by State (`Punjab`) → dependent District (`Ludhiana`); show URL parameter persistence and hard-refresh stability.
6. **Labour Demand & Skill Supply (45s):** Compare monthly vacancy flows against point-in-time candidate stocks and training seats/enrollments/completions/placements.
7. **Forecasting & Model Evaluation (1 min):** Switch 3-month vs 6-month horizon; explain 5 statistical models, chronological rolling-origin validation, MAE/RMSE/WAPE, retrospective cutoff, and uncalibrated exploratory intervals.
8. **Potential Skill Gaps (45s):** Highlight `prior-period-constant-supply-assumption` labeling and heuristic potential mismatch framing.
9. **Interactive Geography Map (1 min):** Open `/geography`, toggle metric layers (`vacancies` → `training seats`), click Ludhiana marker, demonstrate Reset India View & cross-workspace links, note approximate HQ centroids (`© OpenStreetMap contributors`, not official boundaries).
10. **Alerts Console (30s):** Filter `High` severity, inspect detail panel (`isVerifiedRealWorldEmergency: false`, `synthetic_pilot_indicator`, `supplyScenario`/`supplySource`).
11. **Training Recommendations (45s):** Open detail panel showing observed completion & placement yield denominators, `conditional_gross_seat_equivalent`, `netsOutInFlightCohorts: false`, and formula-injection-safe CSV export.
12. **Data Sources & Transparency (30s):** Show live MongoDB counts (`3,240` each), unverified LGD/NCO/NSQF status (`0/12`, `0/15`, `0/15`), `Quality Score: Unavailable`, and 6 unconnected official Indian portals.
13. **Kafka Event-Driven Pipeline (45s):** Explain at-least-once delivery, atomic MongoDB lease claims with attempt-count fencing, retry/DLQ topics, and durable `completionPublishPending` recovery.
14. **Redis Caching & Rate Limiting (30s):** Show `X-Cache: MISS → HIT → MISS` via atomic namespace version `INCR` (zero `KEYS *`, zero `FLUSHDB`), bounded in-memory rate-limit fallback.
15. **Prometheus & Grafana (1 min):** Open `http://127.0.0.1:9090/targets` (healthy internal targets, `/metrics` blocked with `404` on Nginx) and `http://127.0.0.1:3001` (**NEXUS LMIS — System Operations** dashboard).
16. **Security & Reliability Controls (30s):** Non-root containers (`USER node`), fail-fast production env validation (`.env.production.example`), `Cache-Control: no-store` + `pageshow` bfcache guard, `authTokenEpoch` late-refresh guard, refresh token family revocation on logout.
17. **Honest Limitations & Future Scope (45s):** Synthetic data, 12-district coverage, single-broker Kafka (not HA), uncalibrated intervals, planned official portal integrations once authorized APIs exist, and post-v1.0.0 dependency upgrades.
