# Ingestion Service (`backend/ingestion-service`)

Status: **Day 2 Ingestion, Day 3 Normalisation & Day 4 MongoDB Hardening Implemented**

## Capabilities (Days 2–4)
- **CSV Parsing & Canonical Validation (Day 2):** Safe RFC-4180 CSV parsing with required header verification (`src/utils/csvParser.js`) and modular Zod schema validation from `data/schemas/`.
- **Data Quality & Provenance (Day 2):** Missing/non-numeric/negative value checks, ISO date & `YYYY-MM` period checks, referential district/sector/trade validation, and strict synthetic-data provenance enforcement (`isSynthetic: true` ↔ `sourceType: "synthetic_demo"`).
- **Modular Normalisation Layer (Day 3, `src/normalization/`):**
  - State & state-scoped district normalisation (`stateNormalizer.js`, `districtNormalizer.js`)
  - Controlled pilot sector & trade alias mapping with ambiguity guards (`sectorNormalizer.js`, `tradeNormalizer.js`) — pilot alias resolution is dictionary-based and does **not** constitute official LGD/NCO/NSQF verification (`lgdCode`, `ncoCode`, `nsqfLevel` remain `null` and `unverified`)
  - Annual INR salary & month-based experience parsers (`salaryNormalizer.js`, `experienceNormalizer.js`)
  - Calendar-validated ISO date & `YYYY-MM` period normalisation (`dateNormalizer.js`)
  - End-to-end pipeline & quality reporting (`normalizationPipeline.js`, `normalizationReport.js`) and reference registries (`src/reference/referenceRegistry.js`)
- **Database Hardening, `$jsonSchema` Validators, Optimized Indexes & Pooled Lifecycle (Day 4):**
  - Strict MongoDB `$jsonSchema` document validators (`validationLevel: 'strict'`, `validationAction: 'error'`) across all **14 canonical collections** (`src/constants/collectionValidators.js`)
  - **51 custom indexes (65 total with `_id_`)** combining Day 2/3 unique & compound indexes, `$type: 'string'` partial indexes for nullable `lgdCode`/`ncoCode` fields (`partialFilterExpression`), and explain-verified state/sector/period & status/timestamp compound indexes (`src/constants/collections.js`)
  - Pooled singleton `MongoClient` lifecycle, credential-redacted error reporting (`sanitizeMongoUri`), `SIGINT`/`SIGTERM` shutdown hooks (`src/config/mongo.js`), structured repository error wrapping (`DatabaseOperationError`), and idempotent/reversible migrations (`src/services/migrationService.js`)

## Commands
```bash
npm test                     # Run 34 automated ingestion, normalisation & DB hardening tests
npm run generate:sample      # Regenerate deterministic Punjab/Haryana/Delhi pilot CSVs
npm run ingest:sample        # Validate pilot CSVs in memory (pass -- --persist for MongoDB)
npm run normalize:sample     # Generate data/processed/*_normalized.csv and quality report
npm run db:init              # Ensure all 14 collections, $jsonSchema validators & 51 custom indexes
npm run db:migrate           # Validate existing documents, apply Day 4 hardening & record metadata
npm run db:migrate:rollback  # Reversibly clear validators and drop Day 4 added compound indexes
npm run db:audit             # Inspect live collection validators, counts, invalid docs & indexes
```

> **Note:** Full Apache Kafka producer/consumer streaming, retries, and dead-letter topics remain scheduled for the Kafka streaming phase.
