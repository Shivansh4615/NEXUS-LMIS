# Architectural Decision Log — NEXUS LMIS

| ID | Date | Decision | Rationale |
| :--- | :--- | :--- | :--- |
| **ADR-001** | Day 1 | **Use repository root as monorepo root** | The Git repository (`NEXUS-LMIS`) already initialized at workspace root (`d:\NEXUS LMIS`). Placing `frontend/`, `backend/`, `infrastructure/`, and `docs/` directly at root avoids redundant nested folders (`labour-market-intelligence/`). |
| **ADR-002** | Day 1 | **React 18 + Vite + Tailwind CSS v3** | Ensures rock-solid peer dependency compatibility across `react-leaflet@4.2.1`, `recharts@2.13+`, and `vitest`, with fast HMR and clean Nginx static builds. |
| **ADR-003** | Day 1 | **Apache Kafka 3.8.1 in KRaft mode** | Eliminates ZooKeeper operational overhead in Docker Compose while providing production-standard Kafka broker/controller semantics. |
| **ADR-004** | Day 1 | **Strict Docker network isolation (`nexus-internal`)** | MongoDB, Redis, Kafka, and `intelligence-service` do not publish host ports in `docker-compose.yml`, preventing accidental exposure. An explicit opt-in override (`infrastructure/docker/docker-compose.dev.yml`) binds ports to `127.0.0.1` only when developers need local debugging. |
| **ADR-005** | Day 1 | **Node.js Intelligence Service with Worker Threads (replaces Java/Spring Boot)** | User-approved stack revision after architectural review. Unifies backend runtime on Node.js 22+ for faster builds, shared Zod validation, and simpler container footprints, while preserving the separate `backend/intelligence-service` boundary (`:8081`) and offloading CPU-intensive time-series forecasting to Node Worker Threads. |
| **ADR-006** | Day 1 | **Node.js ESM + Zod + `node:test`** | Leverages native Node ESM and built-in test runner with Zod schema validation across both `api-gateway` and `intelligence-service` to keep services lean, strongly validated, and dependency-minimal. |
