# Ingestion Service (`backend/ingestion-service`)

Status: **Day 2 Foundation Implemented (CSV Ingestion, Zod Validation, Provenance, Idempotency & MongoDB Indexes)**

## Capabilities (Day 2)
- Safe RFC-4180 CSV parsing with required header verification (`src/utils/csvParser.js`)
- Canonical Zod schema validation imported from `data/schemas/`
- Data quality & referential taxonomy validation (`src/validators/qualityChecker.js`, `src/validators/taxonomyIndex.js`):
  - Missing fields, non-integer/negative counts, invalid ISO dates & `YYYY-MM` reporting periods
  - District/sector/trade referential checks & unverified LGD/NCO/NSQF warnings
  - Synthetic provenance consistency (`isSynthetic: true` ↔ `sourceType: "synthetic_demo"`)
- Deterministic SHA-256 deduplication (`src/utils/dedup.js`) and `$setOnInsert` MongoDB bulk upserts for strict idempotency
- Idempotent creation of all 10 domain MongoDB collections & indexes (`src/services/mongoSetupService.js`)

## Commands
```bash
npm test                  # Run 16 automated ingestion & index tests (isolated, no live DB required)
npm run generate:sample   # Regenerate deterministic Punjab/Haryana/Delhi pilot CSVs
npm run ingest:sample     # Validate pilot CSVs in memory
npm run db:init           # Apply all 10 MongoDB collections and indexes (requires MongoDB)
```

> **Note:** Full Apache Kafka producer/consumer streaming, retries, and dead-letter topics remain scheduled for the Kafka streaming phase.
