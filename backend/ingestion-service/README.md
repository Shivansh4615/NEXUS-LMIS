# Ingestion Service (`backend/ingestion-service`)

Status: **Day 2 Ingestion & Day 3 Normalisation Foundation Implemented**

## Capabilities (Day 2 & Day 3)
- **CSV Parsing & Canonical Validation (Day 2):** Safe RFC-4180 CSV parsing with required header verification (`src/utils/csvParser.js`) and modular Zod schema validation from `data/schemas/`.
- **Data Quality & Provenance (Day 2):** Missing/non-numeric/negative value checks, ISO date & `YYYY-MM` period checks, referential district/sector/trade validation, and strict synthetic-data provenance enforcement (`isSynthetic: true` ↔ `sourceType: "synthetic_demo"`).
- **Idempotency & MongoDB Indexing (Day 2 + Day 3):** Deterministic SHA-256 deduplication (`src/utils/dedup.js`) and `$setOnInsert` bulk upserts with concurrent `E11000` race handling (`src/repositories/ingestionRepository.js`), across **14 MongoDB collections and 46 custom indexes** (10 core ingestion/taxonomy collections / 35 indexes from Day 2 + 4 reference/audit collections / 11 indexes from Day 3).
- **Modular Normalisation Layer (Day 3, `src/normalization/`):**
  - State & state-scoped district normalisation (`stateNormalizer.js`, `districtNormalizer.js`)
  - Controlled pilot sector & trade alias mapping with ambiguity guards (`sectorNormalizer.js`, `tradeNormalizer.js`) — note that pilot alias resolution is dictionary-based and does **not** constitute official LGD/NCO/NSQF verification (`lgdCode`, `ncoCode`, `nsqfLevel` remain `null` and `unverified`)
  - Annual INR salary & month-based experience parsers (`salaryNormalizer.js`, `experienceNormalizer.js`)
  - Calendar-validated ISO date & `YYYY-MM` period normalisation (`dateNormalizer.js`)
  - End-to-end pipeline & quality reporting (`normalizationPipeline.js`, `normalizationReport.js`)
- **Reference-Data Integration Hooks (Day 3):** Separate `geography_reference`, `sector_reference`, and `trade_reference` registries with conflict and outdated-version checks (`src/reference/referenceRegistry.js`).

## Commands
```bash
npm test                    # Run 28 automated ingestion, index & normalisation tests
npm run generate:sample     # Regenerate deterministic Punjab/Haryana/Delhi pilot CSVs
npm run ingest:sample       # Validate pilot CSVs in memory (pass -- --persist for MongoDB)
npm run normalize:sample    # Generate data/processed/*_normalized.csv and quality report
npm run db:init             # Apply all 14 MongoDB collections and 46 custom indexes
```

> **Note:** Full Apache Kafka producer/consumer streaming, retries, and dead-letter topics remain scheduled for the Kafka streaming phase.
