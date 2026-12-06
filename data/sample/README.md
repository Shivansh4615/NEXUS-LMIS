# Pilot Synthetic Datasets (`data/sample/`)

> **IMPORTANT DISCLAIMER — SYNTHETIC DEMONSTRATION DATA ONLY**
>
> All CSV and JSON records in this directory are **100% synthetic demonstration fixtures** generated strictly for software engineering, schema validation, ingestion testing, and upcoming analytics/forecasting development.
>
> - Every record is explicitly flagged with `isSynthetic: true` and `sourceType: "synthetic_demo"`.
> - **Do NOT interpret these numbers as official Indian labour-market, NCVET, DGT, MoSPI, or state employment statistics.**
> - Official LGD district codes (`lgdCode`), NCO occupation codes (`ncoCode`), and NSQF levels (`nsqfLevel`) are intentionally left as `null` (`*Verified: false`) until verified directly against official LGD/NCVET/NCS master tables.

## Contents

| File | Description | Coverage |
| :--- | :--- | :--- |
| `districts.json` | 12 pilot districts across Punjab (4), Haryana (4), Delhi (4) | `PB-*`, `HR-*`, `DL-*` |
| `sectors.json` | 5 core sectors (Manufacturing, Healthcare, IT/ITES, Construction, Logistics) | `SEC-*` |
| `trades.json` | 15 trades (3 per sector) with related skills | `TRD-*` |
| `data_sources.json` | Provenance metadata for the synthetic pilot generator | `SRC-SYNTH-PILOT-01` |
| `job_demand_pilot.csv` | Monthly synthetic employer job-demand records (18 months: `2025-01` to `2026-06`) | 12 districts × 15 trades |
| `training_capacity_pilot.csv` | Monthly synthetic training centre seat capacity, enrollment, completion & placement counts | 12 districts × 15 trades |
| `candidate_supply_pilot.csv` | Monthly synthetic candidate supply keeping certified, graduates, available seekers, actively seeking, and employed counts separate | 12 districts × 15 trades |
| `historical_demand_pilot.csv` | Monthly 18-month historical demand-supply snapshots (`2025-01` to `2026-06`) | 12 districts × 15 trades |

## Known Limitations

1. **Synthetic Values:** Vacancy counts, training seat counts, and supply counts follow deterministic synthetic seasonal/growth curves designed to demonstrate shortage and oversupply patterns (e.g., high demand growth for CNC Operators, Data Analysts, Solar Technicians, and Nursing Assistants vs. slower absorption in traditional Fitter/IT Support trades).
2. **Unverified Codes:** `lgdCode`, `ncoCode`, and `nsqfLevel` remain `null` until integrated with verified official master exports on Day 3+.
3. **Zero PII:** All candidate supply and training figures are aggregated; no personal names, Aadhaar numbers, phone numbers, or emails exist.
