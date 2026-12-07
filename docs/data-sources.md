# Indian Labour-Market & Skilling Data Sources — NEXUS LMIS

> **Accuracy & Provenance Policy:** This document records only verified official portals, documented access mechanisms, and known constraints. No unverified API endpoints, bulk download links, or licence terms are fabricated. Where an official portal restricts public API access, that limitation is stated explicitly.

---

## 1. Detailed Assessment of Official Sources

### 1. National Career Service (NCS)
- **Official URL:** https://www.ncs.gov.in
- **Responsible Organisation:** Ministry of Labour and Employment (MoLE), Government of India
- **Data Available:** Registered job-seeker counts, active employers, mobilised vacancies, career centres, and macro-level employment exchange statistics (via NCS Static Reports).
- **Geographic Granularity:** National, State/UT, and Employment Exchange / District aggregates (in static reports).
- **Time Coverage:** Multi-year historical snapshots and active portal cycles.
- **Update Frequency:** Periodic for static/macro reports; continuous inside authenticated portal workflows.
- **Download Format / API Availability:** Web portal static/dynamic reports; **no open public REST API** for raw job postings or job-seeker databases. Partner API bridges (e.g., NCS Open Network for Employment) require institutional onboarding as a registered Employer, Placement Organisation, or Model Career Centre.
- **Access Restrictions:** Raw vacancy and candidate feeds are restricted due to PII protection and institutional onboarding requirements.
- **Licence / Usage Terms:** Government of India portal terms; partner API usage governed by institutional onboarding agreements.
- **Directly Downloadable?** Aggregated static reports via portal UI only; raw bulk feeds are **not** directly downloadable.
- **Publicly Accessible API?** **No.**
- **Potential Limitations:** Requires formal MoLE/NCS onboarding for live programmatic vacancy feeds; static web tables require manual export.

---

### 2. Periodic Labour Force Survey (PLFS), MoSPI
- **Official URLs:** https://microdata.gov.in (NADA Microdata Catalog), https://api.mospi.gov.in (REST API Portal), https://esankhyiki.mospi.gov.in (e-Sankhyiki)
- **Responsible Organisation:** National Sample Survey Office (NSSO), Ministry of Statistics and Programme Implementation (MoSPI), Government of India
- **Data Available:** Labour Force Participation Rate (LFPR), Worker Population Ratio (WPR), Unemployment Rate (UR), industry/occupation distributions, wage/earnings indicators, quarterly urban and annual national/state indicators.
- **Geographic Granularity:** National and State/UT level (survey sample design limits reliable sub-state/district estimation from PLFS alone).
- **Time Coverage:** Annual rounds (2017–18 onward) and quarterly urban bulletins.
- **Update Frequency:** Quarterly (urban indicators) and Annual (full survey reports and microdata).
- **Download Format / API Availability:** Survey microdata and dictionaries via `microdata.gov.in` (account registration required); macro indicators and Swagger-documented query endpoints (e.g., `/api/plfs/getData` metadata/indicator queries) on `api.mospi.gov.in`; periodic tables on `esankhyiki.mospi.gov.in`.
- **Access Restrictions:** Free user registration required on `microdata.gov.in` for unit-level microdata; `api.mospi.gov.in` serves indicator/aggregated subsets rather than bulk raw household microdata.
- **Licence / Usage Terms:** Official MoSPI/Government of India statistical dissemination terms (attribution required; non-reidentification of survey respondents).
- **Directly Downloadable?** Microdata requires portal login; indicator tables/bulletins are downloadable from e-Sankhyiki.
- **Publicly Accessible API?** **Partially (indicator/metadata API via `api.mospi.gov.in`; bulk microdata is portal-gated).**
- **Potential Limitations:** Not designed for granular district-trade vacancy forecasting; survey lag between reference quarter/year and release.

---

### 3. e-Shram Portal
- **Official URL:** https://eshram.gov.in
- **Responsible Organisation:** Ministry of Labour and Employment (MoLE), Government of India
- **Data Available:** Unorganised worker registrations, NCO-aligned occupation categories, age/gender/state/district registration counts (aggregated dashboards).
- **Geographic Granularity:** National, State/UT, and District aggregates (public dashboard summaries).
- **Time Coverage:** August 2021 onward (cumulative registrations).
- **Update Frequency:** Continuous registration; periodic aggregate dashboard updates.
- **Download Format / API Availability:** Public aggregate dashboard views; **no open public bulk download or public REST API** for worker records. Data-sharing APIs exist strictly for authenticated central/state government ministries under formal MoUs and NIC/MeitY security compliance.
- **Access Restrictions:** Strict PII, Aadhaar, and Digital Personal Data Protection (DPDP) Act safeguards.
- **Licence / Usage Terms:** Government of India data-sharing guidelines (MoU-governed for ministry interoperability).
- **Directly Downloadable?** Raw/micro datasets are **not** directly downloadable.
- **Publicly Accessible API?** **No.**
- **Potential Limitations:** Represents unorganised worker registrations rather than formal employer demand or certified ITI supply; requires formal government MoU for API feeds.

---

### 4. National Skill Development Corporation (NSDC)
- **Official URL:** https://www.nsdcindia.org
- **Responsible Organisation:** National Skill Development Corporation (under MSDE), Government of India
- **Data Available:** State-wise and sector-wise skill gap studies, human resource requirement reports, PMKVY impact assessments, annual reports, and Sector Skill Council (SSC) insights.
- **Geographic Granularity:** National, State/UT, and selected cluster/sector reports.
- **Time Coverage:** Multi-year published studies and scheme evaluation periods.
- **Update Frequency:** Periodic / report-driven (not real-time).
- **Download Format / API Availability:** PDF reports and published summary compendiums; **no open public transactional API** exposed on `nsdcindia.org`.
- **Access Restrictions:** Publicly readable reports; underlying scheme MIS records are internal or routed through Skill India Digital Hub.
- **Licence / Usage Terms:** Official NSDC/MSDE publication terms (attribution required; research/policy reference).
- **Directly Downloadable?** Yes, for published PDF reports; structured CSV/JSON feeds are generally **not** published directly.
- **Publicly Accessible API?** **No.**
- **Potential Limitations:** PDF report tables require extraction; periodic skill-gap studies become dated relative to fast-moving local hiring demand.

---

### 5. Skill India Digital Hub (SIDH)
- **Official URL:** https://www.skillindiadigital.gov.in
- **Responsible Organisation:** Ministry of Skill Development and Entrepreneurship (MSDE) & NSDC
- **Data Available:** NSQF-aligned courses, Sector Skill Councils, training centre listings, scheme enrollment/certification metrics (aggregated public portal views).
- **Geographic Granularity:** National, State/UT, District, and Training Centre listings (portal search).
- **Time Coverage:** Active skilling ecosystem programmes.
- **Update Frequency:** Continuous within authenticated workflows.
- **Download Format / API Availability:** Public web/mobile discovery interfaces; **no open public bulk download API** for candidate or centre-level training capacity datasets. Cross-platform APIs (with NCS and e-Shram) are restricted to authorised DPI partners.
- **Access Restrictions:** Authenticated partner/ministry onboarding and WAF protections; scraping or automated harvesting is prohibited.
- **Licence / Usage Terms:** MSDE / SIDH platform terms and DPDP Act compliance.
- **Directly Downloadable?** **No** (no open bulk CSV/JSON dataset dump).
- **Publicly Accessible API?** **No.**
- **Potential Limitations:** Without official MSDE/SIDH partner credentials, programmatic ingestion of live centre seat capacity is not available.

---

### 6. Directorate General of Training (DGT)
- **Official URL:** https://dgt.gov.in
- **Responsible Organisation:** Directorate General of Training, Ministry of Skill Development and Entrepreneurship (MSDE)
- **Data Available:** Craftsmen Training Scheme (CTS) and Crafts Instructor Training Scheme (CITS) statistics, Apprenticeship Training Scheme (ATS) metrics, ITI graduate tracer studies, STRIVE evaluation reports.
- **Geographic Granularity:** National, State/UT, and institutional/scheme summaries in published reports.
- **Time Coverage:** Annual training cycles and periodic tracer/evaluation rounds.
- **Update Frequency:** Annual / periodic report publication.
- **Download Format / API Availability:** PDF statistical reports and evaluation documents on `dgt.gov.in`; **no public REST API** on `dgt.gov.in`.
- **Access Restrictions:** Publicly viewable reports; raw trainee-level records are governed by NCVT MIS / SIDH access controls.
- **Licence / Usage Terms:** MSDE / DGT official publication terms.
- **Directly Downloadable?** Yes, for published PDF reports.
- **Publicly Accessible API?** **No.**
- **Potential Limitations:** Primarily PDF reports rather than machine-readable time-series CSVs.

---

### 7. ITI & Vocational Training Datasets (NCVT MIS & Data.gov.in OGD)
- **Official URLs:** https://www.ncvtmis.gov.in (NCVT MIS), https://www.data.gov.in (Open Government Data Platform India)
- **Responsible Organisation:** DGT / MSDE (data publisher) & National Informatics Centre / MeitY (OGD platform)
- **Data Available:** ITI institute directories, state/district ITI counts, trade-wise seating capacity, CTS/PMKVY enrollment and pass-out datasets catalogued under MSDE on `data.gov.in`.
- **Geographic Granularity:** State/UT and District (depending on the specific OGD catalog resource).
- **Time Coverage:** Multi-year historical annual snapshots (varies by dataset resource).
- **Update Frequency:** Periodic / annual ministry uploads.
- **Download Format / API Availability:**
  - `data.gov.in`: Direct CSV/JSON/XML file downloads and **APIs-as-a-Service** (requires free registered user API key).
  - `ncvtmis.gov.in`: Web portal reports; certificate verification integrations exist via API Setu for authorised entities, not open bulk analytics APIs.
- **Access Restrictions:** Free registration required on `data.gov.in` to generate an API key; NCVT MIS raw bulk exports are portal-bound.
- **Licence / Usage Terms:** **Government Open Data License – India (GODL)** for `data.gov.in` datasets (permits commercial and non-commercial reuse with mandatory attribution).
- **Directly Downloadable?** **Yes** on `data.gov.in` (CSV/JSON); NCVT MIS requires portal report navigation.
- **Publicly Accessible API?** **Yes, on `data.gov.in` (with free registered API key).** No open bulk analytics API on `ncvtmis.gov.in`.
- **Potential Limitations:** Update lag across `data.gov.in` resources; inconsistent column naming and unstandardised district/trade strings requiring Day 3 normalisation.

---

### 8. Ministry of Labour and Employment & Labour Bureau
- **Official URLs:** https://www.labour.gov.in, https://labourbureau.gov.in
- **Responsible Organisation:** Ministry of Labour and Employment (MoLE) & Labour Bureau, Government of India
- **Data Available:** Indian Labour Statistics, Occupational Wage Surveys, employment exchange statistics, industrial employment and socio-economic survey compendiums.
- **Geographic Granularity:** National, State/UT, and industry/sector aggregates.
- **Time Coverage:** Annual historical compendiums and periodic survey rounds.
- **Update Frequency:** Annual / periodic survey release.
- **Download Format / API Availability:** PDF / Excel statistical tables on portal pages and selected summaries mirrored on `data.gov.in`; **no dedicated public REST API** on `labourbureau.gov.in`.
- **Access Restrictions:** Openly readable publications; non-standard table layouts across annual PDFs.
- **Licence / Usage Terms:** Government of India / GODL (where published on `data.gov.in`).
- **Directly Downloadable?** Yes, PDF/spreadsheet tables from official publications sections.
- **Publicly Accessible API?** **No** (except datasets mirrored on `data.gov.in`).
- **Potential Limitations:** Coarse geographic resolution (mainly state/national) and multi-year publication lag.

---

### 9. Official State Government Employment Portals (Pilot States: Punjab, Haryana, Delhi)
- **Official URLs:**
  - Punjab PGRKAM (*Punjab Ghar Ghar Rozgar and Karobar Mission*): https://www.pgrkam.com
  - Haryana Directorate of Employment (`hrex.gov.in`) & Saksham Yuva (`hreyahs.gov.in`): https://www.hrex.gov.in, https://hreyahs.gov.in
  - Delhi Directorate of Economics & Statistics (Statistical Hand Book — Labour & Employment chapter): https://delhi.gov.in
- **Responsible Organisation:** Department of Employment Generation, Skill Development & Training (Punjab); Directorate of Employment (Haryana); Directorate of Economics and Statistics, GNCTD (Delhi)
- **Data Available:** State job-seeker registers, placement drive metrics, Saksham Yuva qualification-tier allowances/deployments (Haryana), live register occupational breakdowns and placement counts (Delhi Statistical Hand Book).
- **Geographic Granularity:** State and District / Employment Exchange level (in annual handbooks/state summaries).
- **Time Coverage:** Annual statistical editions and active state portal cycles.
- **Update Frequency:** Annual (Delhi Statistical Hand Book) and periodic/portal-driven (Punjab/Haryana).
- **Download Format / API Availability:** Web portals and PDF statistical handbooks; **no open public REST APIs** for live job-seeker or vacancy feeds.
- **Access Restrictions:** Candidate/employer feeds require portal login; statistical handbooks are publicly downloadable PDFs.
- **Licence / Usage Terms:** Respective State Government publication terms.
- **Directly Downloadable?** Statistical Hand Book PDFs (Delhi) yes; live Punjab/Haryana portal databases **no**.
- **Publicly Accessible API?** **No.**
- **Potential Limitations:** Heterogeneous state schemas, PDF-only statistical handbooks, and restricted programmatic access.

---

### 10. Official District-Level Statistical Publications & Local Government Directory (LGD)
- **Official URLs:** https://lgdirectory.gov.in (LGD, Ministry of Panchayati Raj), plus State Directorate District Statistical Handbooks & `data.gov.in` LGD resources
- **Responsible Organisation:** Ministry of Panchayati Raj (LGD) & State Directorates of Economics and Statistics
- **Data Available:** Official hierarchical State/UT, District, Sub-district, and Local Body codes (LGD codes mapped alongside Census 2001/2011 codes), plus district-level workforce/enterprise indicators in District Statistical Handbooks.
- **Geographic Granularity:** State/UT, District, Sub-district.
- **Time Coverage:** Continuous master taxonomy (LGD) and annual District Statistical Handbooks.
- **Update Frequency:** Monthly/ongoing updates for LGD administrative boundary changes; annual for district handbooks.
- **Download Format / API Availability:** Official LGD portal exports via `lgdirectory.gov.in/downloadDirectory.do` (Excel/Spreadsheet) and monthly synced LGD State/District datasets on `data.gov.in` (CSV/JSON/API with free API key).
- **Access Restrictions:** LGD web export uses interactive UI forms; `data.gov.in` LGD resources require free OGD API key.
- **Licence / Usage Terms:** GODL – India (for `data.gov.in` LGD mirrors) and Government of India public administrative taxonomy terms.
- **Directly Downloadable?** Yes (LGD spreadsheet exports and `data.gov.in` CSV/JSON).
- **Publicly Accessible API?** **Yes, via `data.gov.in` LGD resources (free API key).**
- **Potential Limitations:** Newly carved districts cause historical time-series discontinuities unless tracked via LGD versioning.

---

## 2. Comparison Matrix

| Source | Domain | Granularity | Direct Bulk Download | Public API | Licence / Terms | MVP Feasibility |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Data.gov.in (OGD / DGT / MSDE)** | ITI capacity, skilling, LGD codes | State & District | Yes (CSV/JSON/XML) | Yes (Free API Key) | GODL – India | **High (Primary)** |
| **MoSPI PLFS (`api.mospi.gov.in` / `e-Sankhyiki`)** | Workforce, UR, LFPR, industry share | National & State | Portal login (microdata); Open (tables) | Partial (Indicator API) | MoSPI Terms | **High (Macro Baseline)** |
| **LGD (`lgdirectory.gov.in` + OGD)** | Canonical State/District IDs | State & District | Yes (XLS/CSV) | Via `data.gov.in` | GODL – India | **High (Master Taxonomy)** |
| **DGT / NCVT MIS** | CTS/ATS training, tracer studies | State & ITI | PDF reports | No | MSDE Terms | **Medium (Reference)** |
| **NSDC** | Skill gap & sector reports | National & State | PDF reports | No | NSDC Terms | **Medium (Reference)** |
| **MoLE / Labour Bureau** | Wage surveys, Indian Labour Stats | National & State | PDF / XLS tables | No (except OGD mirrors) | GoI Terms | **Medium (Reference)** |
| **State Portals (PGRKAM, HREX, Delhi DES)** | State employment & handbooks | State & District | PDF handbooks only | No | State GoI Terms | **Low–Medium (Pilot Ref)** |
| **NCS (`ncs.gov.in`)** | Vacancies & job seekers | State & Exchange | Static UI tables only | No (Partner MoU) | GoI / Partner Terms | **Low (Requires MoU)** |
| **Skill India Digital Hub (SIDH)** | Courses, centres, certified supply | District & Centre | No | No (DPI Partner MoU) | MSDE / DPDP Act | **Low (Requires MoU)** |
| **e-Shram (`eshram.gov.in`)** | Unorganised worker registry | State & District | No | No (Ministry MoU) | MoLE / DPDP Act | **Low (Requires MoU)** |

---

## 3. Recommended Sources for the 20-Day MVP

1. **Master Geographic Taxonomy — `data.gov.in` LGD States & Districts:** Provides canonical, GODL-licensed state and district identifiers to keep geospatial joins consistent.
2. **Training Capacity & Vocational Supply Baseline — `data.gov.in` MSDE / DGT / ITI CSV & JSON Resources:** Directly ingestible under GODL without scraping or MoU delays.
3. **Macro Labour Indicators — MoSPI PLFS (`e-Sankhyiki` & `api.mospi.gov.in`):** Provides authoritative state-level LFPR, unemployment, and sector employment trends for macro calibration.
4. **Pilot Synthetic Demonstration Datasets (`sourceType: "synthetic_demo"`, `isSynthetic: true`):** Because NCS, SIDH, and e-Shram do **not** expose open district-trade vacancy/supply APIs without institutional MoUs, the 20-day MVP uses explicitly tagged synthetic pilot datasets for Punjab, Haryana, and Delhi to develop and verify the ingestion, validation, gap-analysis, forecasting, and geospatial dashboard pipelines cleanly without misrepresenting synthetic values as official statistics.

---

## 4. Reference-Data Integration Status (Day 3)

- **LGD Geography, NCO Occupations & NSQF Levels:** Modular reference hooks and separate MongoDB collections (`geography_reference`, `sector_reference`, `trade_reference`) are implemented in `backend/ingestion-service/src/reference/referenceRegistry.js` with conflict and outdated-version detection.
- **Current Verification Status:** Official bulk LGD, NCO-2015, and NSQF master tables have **not yet been imported** into `data/raw/`; therefore, all pilot district `lgdCode` and trade `ncoCode`/`nsqfLevel` fields intentionally remain `null` (`verificationStatus: "unverified"`).
