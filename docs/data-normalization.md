# Data Cleaning, Normalisation & Taxonomy Mapping — NEXUS LMIS

## 1. Normalisation Architecture

Day 3 adds a modular, deterministic normalisation layer inside `backend/ingestion-service/src/normalization/` that runs prior to downstream storage and future analytics:

```text
Raw / Sample CSV Rows
   │
   ├─► State & District Normalizer (controlled state-scoped aliases, disambiguation)
   ├─► Sector Normalizer (controlled 5-sector taxonomy + aliases)
   ├─► Trade Normalizer (aliases, ambiguous-alias guard, non-fabricated NCO/NSQF)
   ├─► Salary Normalizer (INR monthly / annual / LPA -> annual INR; ambiguous guard)
   ├─► Experience Normalizer (Fresher / months / years / ranges / minimum -> months)
   ├─► Date & Period Normalizer (ISO YYYY-MM-DD / YYYY-MM calendar validation)
   │
   ▼
Referential & Provenance Checks + SHA-256 Deduplication
   │
   ├──► data/processed/*_normalized.csv (non-destructive; never edits raw/sample)
   └──► data/reports/normalization_quality_report.json (+ MongoDB normalization_jobs)
```

## 2. State & District Matching Strategy

Implemented in [stateNormalizer.js](file:///d:/NEXUS%20LMIS/backend/ingestion-service/src/normalization/stateNormalizer.js) and [districtNormalizer.js](file:///d:/NEXUS%20LMIS/backend/ingestion-service/src/normalization/districtNormalizer.js):
- **Text Sanitisation:** Collapses repeated whitespace, trims boundaries, and normalises punctuation/case via [textUtils.js](file:///d:/NEXUS%20LMIS/backend/ingestion-service/src/normalization/textUtils.js).
- **Controlled Aliases:** Supports controlled pilot state/district aliases (e.g., `NCT of Delhi` → `Delhi`, `Gurgaon` → `Gurugram` (`HR-GGM`), `Mohali` / `Sahibzada Ajit Singh Nagar` → `SAS Nagar` (`PB-SAS`), `Jullundur` → `Jalandhar` (`PB-JAL`)). Resolving a pilot alias maps text to the internal pilot taxonomy and does **not** verify official LGD identifiers.
- **State-Scoped Resolution:** Districts are always indexed by `(stateId, districtKey)`. Identically named districts across different states (e.g., `Hamirpur` in `HP-HAM` vs. `UP-HAM`) are never merged; missing state with a multi-state district name resolves to `mappingStatus: "ambiguous"`.
- **Invalid Pairs & Unknowns:** Mismatched pairs (e.g., `Ludhiana` in `Haryana`) resolve to `invalid_state_district_pair` and fail referential checks; unknown districts stay `unresolved` with the original value preserved.
- **Duplicate Entity Detection:** `detectDuplicateGeographicEntities()` detects duplicate `districtId` or `(stateId, canonicalDistrict)` entries in taxonomy dictionaries.

## 3. Sector & Trade Taxonomy

- **Sectors ([sectorNormalizer.js](file:///d:/NEXUS%20LMIS/backend/ingestion-service/src/normalization/sectorNormalizer.js)):** Restricted strictly to the 5 pilot sectors (`SEC-MFG` Manufacturing, `SEC-HLT` Healthcare, `SEC-IT` IT/ITES, `SEC-CON` Construction, `SEC-LOG` Logistics) plus unambiguous aliases (`Information Technology`, `Health Services`, `Transport and Warehousing`, etc.). Every output retains `originalValue`, `normalizedValue`, `mappingStatus`, `mappingMethod`, `confidence`, and `mappingVersion`. Arbitrary new sectors are never created.
- **Trades ([tradeNormalizer.js](file:///d:/NEXUS%20LMIS/backend/ingestion-service/src/normalization/tradeNormalizer.js)):** Normalises all 15 pilot trades with punctuation/whitespace tolerance and known unambiguous aliases (`Solar PV Technician` → `Solar Technician`). Generic terms (`Technician`, `Operator`, `Assistant`, `Engineer`) are flagged explicitly as `ambiguous` with candidate IDs rather than guessed. `tradeName`, `occupationName`, `ncoCode`, and `nsqfLevel` remain distinct fields, and unverified codes stay `null` (`ncoVerified: false`, `nsqfVerified: false`).

## 4. Salary Conversion Rules

Implemented in [salaryNormalizer.js](file:///d:/NEXUS%20LMIS/backend/ingestion-service/src/normalization/salaryNormalizer.js), normalizing to `salaryMinAnnual`, `salaryMaxAnnual`, `salaryCurrency`, `salaryPeriodOriginal`, `salaryOriginal`, and `salaryStatus`:
- **Monthly (`per month`, `pm`, `monthly`, `/month`, or explicit `salaryMinMonthlyInr` schema column):** Multiplied by `12`.
- **LPA (`LPA`, `lakhs per annum`):** Multiplied by `100,000`.
- **Annual (`per annum`, `pa`, `p.a.`, `yearly`, `annual`):** Preserved as annual INR.
- **Suffixes & Symbols:** Supports `₹`, `Rs.`, `INR`, Indian comma grouping (`₹3,60,000`), and `k`/`lakh` suffixes (`25k` → `25,000`).
- **Ambiguity & Missing Safety:** Freeform numbers without an explicit period (`"25000"`, `"₹25,000"`, `"25k"`) are marked `salaryStatus: "ambiguous"` with `null` annual values—never guessed. Missing salaries stay `salaryStatus: "missing"` with `null` values (never converted to `0`). Negative or reversed ranges (`max < min`) are rejected as `invalid`.

## 5. Experience Conversion Rules

Implemented in [experienceNormalizer.js](file:///d:/NEXUS%20LMIS/backend/ingestion-service/src/normalization/experienceNormalizer.js), normalizing to `experienceMinMonths`, `experienceMaxMonths`, `isFresher`, `experienceOriginal`, and `experienceStatus`:
- `Fresher` / `Entry Level` → `0` to `0` months, `isFresher: true`.
- Exact durations (`0 years`, `6 months`, `1 year`) → equal min/max months.
- Ranges (`2-3 years`, `6-12 months`) → inclusive month bounds.
- Open-ended minimums (`3+ years`, `5 years minimum`, `at least 2 years`) → `experienceMinMonths` set, `experienceMaxMonths: null`.
- Missing values → `experienceStatus: "missing"`, `experienceMinMonths: null`, `isFresher: null` (never confused with `0` / fresher).

## 6. Reference-Data Integration Hooks

Implemented in [referenceRegistry.js](file:///d:/NEXUS%20LMIS/backend/ingestion-service/src/reference/referenceRegistry.js) using [referenceDataSchema.js](file:///d:/NEXUS%20LMIS/data/schemas/referenceDataSchema.js):
- Maintains separate reference tables (`geography_reference`, `sector_reference`, `trade_reference`) with `source`, `retrievalDate`, `version`, and `verificationStatus`.
- `detectReferenceConflicts()` guards future LGD, NCO, and NSQF updates against outdated `retrievalDate` payloads, conflicting official codes, duplicate LGD assignments, trade-sector mismatches, and false `verificationStatus: "verified"` claims when official codes are `null`.
- **Pilot Alias Resolution vs. Official Registry Verification:** Successful resolution of a synthetic pilot alias (`mappingStatus: "exact" | "alias_matched"`) only indicates deterministic matching against NEXUS LMIS's internal pilot dictionary; it is strictly distinct from independent official LGD/NCO/NSQF verification (`lgdVerified`, `ncoVerified`, `nsqfVerified` remain `false`, and official codes remain `null` until imported from authoritative government registries).

## 7. Quality-Report Structure

[normalizationReport.js](file:///d:/NEXUS%20LMIS/backend/ingestion-service/src/normalization/normalizationReport.js) emits structured summary metrics (`totalRecords`, `normalizedRecords`, `partiallyNormalizedRecords`, `rejectedRecords`, `unresolvedGeographyCount`, `unresolvedSectorCount`, `unresolvedTradeCount`, `ambiguousSalaryCount`, `invalidExperienceCount`, `duplicateRecordsCount`, `referentialFailuresCount`, `warningCount`, `errorCount`, `warnings`, `errors`) persisted to `data/reports/normalization_quality_report.json` and MongoDB `normalization_jobs`.

## 8. Synthetic Data Handling

Every processed pilot record preserves `isSynthetic: true`, `sourceType: "synthetic_demo"`, `source`, and `collectionDate`. Processed outputs live strictly in `data/processed/*_normalized.csv`; Day 2 files in `data/sample/` and `data/raw/` are never modified.

## 9. Known Limitations, Assumptions & Unresolved Mappings

1. **Unverified LGD / NCO / NSQF Codes:** All 12 pilot districts (`lgdCode: null`) and 15 pilot trades (`ncoCode: null`, `nsqfLevel: null`) remain marked `partially_normalized` with explicit `UNVERIFIED_LGD_CODE` / `UNVERIFIED_TRADE_CODES` warnings until official verified exports are imported.
2. **Controlled Dictionary Scope:** State/district normalizers currently cover pilot regions (Punjab, Haryana, Delhi) plus explicit cross-state disambiguation pairs (`Hamirpur` in HP/UP). National expansion requires importing full LGD state/district tables into `geography_reference`.
3. **Slash-Delimited Dates:** `YYYY-MM-DD`, `YYYY/MM/DD`, `DD-MM-YYYY`, `YYYY-MM`, and `MMM YYYY` are supported; ambiguous `MM/DD/YYYY` vs `DD/MM/YYYY` slash dates are rejected rather than guessed.
