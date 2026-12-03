# Changelog

All notable changes to **NEXUS LMIS** are documented in this file.

## [0.1.1] - Day 1 Stack Alignment: Node.js Intelligence Service

### Changed
- Replaced the Java/Spring Boot `backend/intelligence-service` implementation with a Node.js + Express + MongoDB Driver service on port `8081`, retaining the modular layer structure (`config`, `controllers`, `middleware`, `models`, `repositories`, `routes`, `services`, `tests`).
- Separated liveness (`GET /api/health`, `GET /internal/health` -> `200`) from readiness (`GET /api/ready`, `GET /internal/ready` -> `200` when MongoDB/downstream ready, `503` when unavailable) across both backend services and Docker healthchecks.
- Documented the `node:worker_threads` strategy for CPU-bound forecasting and batch gap calculations in `docs/architecture.md` and `ADR-005`.
- Updated `docker-compose.yml`, `.github/workflows/ci.yml`, `.env.example`, `.gitignore`, Prometheus/Grafana placeholders, frontend labels, `README.md`, and `docs/*` to reflect the unified Node.js backend stack.

## [0.1.0] - Day 1: Project Initialisation and System Architecture

### Added
- Monorepo directory layout (`frontend/`, `backend/api-gateway/`, `backend/ingestion-service/`, `backend/intelligence-service/`, `data/`, `infrastructure/`, `docs/`, `.github/`).
- Git branching baseline (`develop` and `feature/day-01-project-setup`).
- Frontend React 18 + Vite + Tailwind CSS + React Router + Axios + Recharts + Leaflet application shell (`LoginPage`, `DashboardLayout`, `Sidebar`, `TopNav`, `DashboardOverviewPage`, section placeholders) with Vitest tests.
- Node.js Express API Gateway with Zod validation, structured JSON logging, centralised error handling, `GET /api/health`, and `node:test` + Supertest suite.
- Java Spring Boot Intelligence Service (Spring Web, Actuator, Spring Data MongoDB) with Maven Wrapper (`mvnw` / `mvnw.cmd`), controller/service/repository/model layers, `GET /internal/health`, and JUnit/MockMvc tests.
- Docker Compose configuration (`mongodb`, `redis`, `kafka` KRaft, `intelligence-service`, `api-gateway`, `frontend`), Redis config, optional dev port-expose override, and Prometheus/Grafana/Kafka placeholders.
- GitHub Issue templates, Pull Request template, and GitHub Actions CI workflow.
- Documentation suite (`README.md`, `docs/architecture.md`, `docs/database-design.md`, `docs/api-documentation.md`, `docs/development-roadmap.md`, `docs/decision-log.md`).
