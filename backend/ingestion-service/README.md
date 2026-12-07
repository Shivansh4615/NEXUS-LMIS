# Ingestion Service (`backend/ingestion-service`)

Status: **Day 3 Normalisation & Day 2 Ingestion Foundation Implemented**

## Capabilities (Day 2 & Day 3)
- Safe RFC-4180 CSV parsing with required header verification (`src/utils/csvParser.js`)
- Canonical Zod schema validation imported from `data/schemas/`
- Modular Day 3 normalisation layer (`src/normalization/`):
  - State & state-scoped district normalisation (`stateNormalizer.js`, `districtNormalizer.js`)
  - Controlled sector & trade alias mapping with ambiguity guards (`sectorNormalizer.js`, `tradeNormalizer.js`)
  - Annual INR salary & month-based experience parsers (`salaryNormalizer.js`, `experienceNormalizer.js`)
  - ISO date & `YYYY-MM` reporting period normalisation (`dateNormalizer.js`)
  - End-to-end pipeline & quality reporting (`normalizationPipeline.js`, `normalizationReport.js`)
- Official LGD/NCO/NSQF reference hooks & conflict checks (`src/reference/referenceRegistry.js`)
- Data quality & referential taxonomy validation (`src/validators/qualityChecker.js`, `src/validators/taxonomyIndex.js`)
- Deterministic SHA-256 deduplication (`src/utils/dedup.js`) and `$setOnInsert` MongoDB bulk upserts with concurrent `E11000` race handling
- Idempotent creation of all 14 domain/reference/audit MongoDB collections & 46 custom indexes (`src/services/mongoSetupService.js`)

## Commands
```bash
npm test                    # Run 28 automated ingestion, index & normalisation tests
npm run generate:sample     # Regenerate deterministic Punjab/Haryana/Delhi pilot CSVs
npm run ingest:sample       # Validate pilot CSVs in memory (pass -- --persist for MongoDB)
npm run normalize:sample    # Generate data/processed/*_normalized.csv and quality report
npm run db:init             # Apply all 14 MongoDB collections and 46 custom indexes
```

> **Note:** Full Apache Kafka producer/consumer streaming, retries, and dead-letter topics remain scheduled for the Kafka streaming phase.
