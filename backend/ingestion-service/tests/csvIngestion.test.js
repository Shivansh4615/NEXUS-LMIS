import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  COLLECTIONS,
  InMemoryIngestionRepository,
  ingestCsvContent,
  ingestCsvFile,
  loadTaxonomyIndex
} from '../src/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SAMPLE_DIR = path.resolve(__dirname, '../../../data/sample');

const JOB_HEADER =
  'jobRecordId,employerId,jobTitle,sectorId,tradeId,requiredSkills,districtId,state,vacancyCount,experienceRequirement,salaryMinMonthlyInr,salaryMaxMonthlyInr,employmentType,postingDate,expiryDate,source,sourceType,collectionDate,isSynthetic';

const CAP_HEADER =
  'capacityRecordId,trainingCentreId,centreName,districtId,state,sectorId,tradeId,availableSeats,enrolledCandidates,completedCandidates,placementCount,reportingPeriod,source,sourceType,collectionDate,isSynthetic';

const VALID_JOB_ROW =
  'JOB-TEST-01,EMP-PB-01,CNC Operator (Ludhiana),SEC-MFG,TRD-CNC,CNC Machining|Metrology,PB-LDH,Punjab,25,1-3 years,18000,26000,full_time,2026-01-15,,Synthetic Pilot,synthetic_demo,2026-12-06,true';

const VALID_CAP_ROW =
  'CAP-TEST-01,CTR-PB-LDH-01,Pilot Centre Ludhiana,PB-LDH,Punjab,SEC-MFG,TRD-CNC,40,35,30,22,2026-01,Synthetic Pilot,synthetic_demo,2026-12-06,true';

describe('CSV Ingestion, Quality Validation, Provenance & Idempotency', async () => {
  const taxonomy = await loadTaxonomyIndex(SAMPLE_DIR);

  it('1. ingests valid job demand CSV and preserves provenance', async () => {
    const repo = new InMemoryIngestionRepository();
    const csvContent = `${JOB_HEADER}\n${VALID_JOB_ROW}\n`;

    const result = await ingestCsvContent({
      csvContent,
      datasetType: 'job_demand',
      fileName: 'valid_jobs.csv',
      provenance: {
        source: 'NEXUS Pilot Test Source',
        reportingPeriod: '2026-01',
        geographicCoverage: 'Punjab:PB-LDH'
      },
      repository: repo,
      taxonomy
    });

    assert.equal(result.status, 'completed');
    assert.equal(result.ingestionJob.recordsProcessed, 1);
    assert.equal(result.ingestionJob.recordsAccepted, 1);
    assert.equal(result.ingestionJob.recordsRejected, 0);

    const saved = repo.getCollection(COLLECTIONS.JOB_POSTINGS);
    assert.equal(saved.length, 1);
    assert.equal(saved[0].isSynthetic, true);
    assert.equal(saved[0].sourceType, 'synthetic_demo');
    assert.equal(saved[0].provenance.source, 'NEXUS Pilot Test Source');
    assert.equal(saved[0].provenance.reportingPeriod, '2026-01');
    assert.equal(saved[0].provenance.geographicCoverage, 'Punjab:PB-LDH');
    assert.ok(saved[0].provenance.retrievalTimestamp);
    assert.ok(saved[0].dedupKey);
  });

  it('2. rejects CSV with missing required headers', async () => {
    const repo = new InMemoryIngestionRepository();
    const csvContent = 'jobRecordId,jobTitle\nJOB-1,Welder\n';

    const result = await ingestCsvContent({
      csvContent,
      datasetType: 'job_demand',
      fileName: 'bad_headers.csv',
      repository: repo,
      taxonomy
    });

    assert.equal(result.status, 'failed');
    assert.equal(result.headerError.code, 'INVALID_CSV_HEADERS');
    assert.ok(result.headerError.missingHeaders.includes('vacancyCount'));
  });

  it('3. rejects row with missing required fields', async () => {
    const repo = new InMemoryIngestionRepository();
    const rowMissingTitle =
      'JOB-TEST-02,EMP-PB-01,,SEC-MFG,TRD-CNC,CNC Machining,PB-LDH,Punjab,10,1-2 years,18000,24000,full_time,2026-01-15,,Synthetic Pilot,synthetic_demo,2026-12-06,true';

    const result = await ingestCsvContent({
      csvContent: `${JOB_HEADER}\n${rowMissingTitle}\n`,
      datasetType: 'job_demand',
      repository: repo,
      taxonomy
    });

    assert.equal(result.ingestionJob.recordsRejected, 1);
    assert.equal(result.rejectedRecords[0].errors[0].code, 'MISSING_REQUIRED_FIELD');
  });

  it('4. rejects row with invalid numeric values', async () => {
    const repo = new InMemoryIngestionRepository();
    const invalidNumRow =
      'JOB-TEST-03,EMP-PB-01,CNC Operator,SEC-MFG,TRD-CNC,CNC Machining,PB-LDH,Punjab,twenty,1-2 years,18000,24000,full_time,2026-01-15,,Synthetic Pilot,synthetic_demo,2026-12-06,true';

    const result = await ingestCsvContent({
      csvContent: `${JOB_HEADER}\n${invalidNumRow}\n`,
      datasetType: 'job_demand',
      repository: repo,
      taxonomy
    });

    assert.equal(result.ingestionJob.recordsRejected, 1);
    assert.equal(result.rejectedRecords[0].errors[0].code, 'INVALID_NUMERIC_VALUE');
  });

  it('5. rejects row with invalid postingDate or reportingPeriod', async () => {
    const repo = new InMemoryIngestionRepository();
    const invalidDateRow =
      'JOB-TEST-04,EMP-PB-01,CNC Operator,SEC-MFG,TRD-CNC,CNC Machining,PB-LDH,Punjab,12,1-2 years,18000,24000,full_time,15-01-2026,,Synthetic Pilot,synthetic_demo,2026-12-06,true';

    const result = await ingestCsvContent({
      csvContent: `${JOB_HEADER}\n${invalidDateRow}\n`,
      datasetType: 'job_demand',
      repository: repo,
      taxonomy
    });

    assert.equal(result.ingestionJob.recordsRejected, 1);
    assert.equal(result.rejectedRecords[0].errors[0].code, 'INVALID_DATE');
  });

  it('6. detects duplicate records within the same CSV file', async () => {
    const repo = new InMemoryIngestionRepository();
    const csvContent = `${JOB_HEADER}\n${VALID_JOB_ROW}\n${VALID_JOB_ROW}\n`;

    const result = await ingestCsvContent({
      csvContent,
      datasetType: 'job_demand',
      repository: repo,
      taxonomy
    });

    assert.equal(result.status, 'completed_with_errors');
    assert.equal(result.ingestionJob.recordsAccepted, 1);
    assert.equal(result.ingestionJob.recordsRejected, 1);
    assert.equal(result.rejectedRecords[0].errors[0].code, 'DUPLICATE_RECORD_IN_FILE');
  });

  it('7. rejects invalid district identifiers not found in canonical taxonomy', async () => {
    const repo = new InMemoryIngestionRepository();
    const badDistrictRow =
      'JOB-TEST-05,EMP-PB-01,CNC Operator,SEC-MFG,TRD-CNC,CNC Machining,XX-UNKNOWN,Punjab,10,1-2 years,18000,24000,full_time,2026-01-15,,Synthetic Pilot,synthetic_demo,2026-12-06,true';

    const result = await ingestCsvContent({
      csvContent: `${JOB_HEADER}\n${badDistrictRow}\n`,
      datasetType: 'job_demand',
      repository: repo,
      taxonomy
    });

    assert.equal(result.ingestionJob.recordsRejected, 1);
    assert.ok(result.rejectedRecords[0].errors.some((e) => e.code === 'INVALID_DISTRICT_ID'));
  });

  it('8. flags unverified trade mappings with warnings and rejects unknown tradeIds', async () => {
    const repo = new InMemoryIngestionRepository();
    const unknownTradeRow =
      'JOB-TEST-06,EMP-PB-01,Unknown Role,SEC-MFG,TRD-NOPE,Machining,PB-LDH,Punjab,10,1-2 years,18000,24000,full_time,2026-01-15,,Synthetic Pilot,synthetic_demo,2026-12-06,true';

    const result = await ingestCsvContent({
      csvContent: `${JOB_HEADER}\n${VALID_JOB_ROW}\n${unknownTradeRow}\n`,
      datasetType: 'job_demand',
      repository: repo,
      taxonomy
    });

    assert.equal(result.ingestionJob.recordsAccepted, 1);
    assert.equal(result.ingestionJob.recordsRejected, 1);
    assert.ok(result.rejectedRecords[0].errors.some((e) => e.code === 'UNKNOWN_TRADE_ID'));
    assert.ok(result.warnings.some((w) => w.code === 'UNVERIFIED_TRADE_MAPPING'));
    assert.equal(result.acceptedRecords[0].dataQualityStatus, 'warning');
  });

  it('9. rejects negative vacancy counts', async () => {
    const repo = new InMemoryIngestionRepository();
    const negVacancyRow =
      'JOB-TEST-07,EMP-PB-01,CNC Operator,SEC-MFG,TRD-CNC,CNC Machining,PB-LDH,Punjab,-5,1-2 years,18000,24000,full_time,2026-01-15,,Synthetic Pilot,synthetic_demo,2026-12-06,true';

    const result = await ingestCsvContent({
      csvContent: `${JOB_HEADER}\n${negVacancyRow}\n`,
      datasetType: 'job_demand',
      repository: repo,
      taxonomy
    });

    assert.equal(result.ingestionJob.recordsRejected, 1);
    assert.equal(result.rejectedRecords[0].errors[0].code, 'NEGATIVE_COUNT');
  });

  it('10. rejects negative training capacity metrics', async () => {
    const repo = new InMemoryIngestionRepository();
    const negCapRow =
      'CAP-TEST-NEG,CTR-PB-LDH-01,Pilot Centre,PB-LDH,Punjab,SEC-MFG,TRD-CNC,-10,20,15,10,2026-01,Synthetic Pilot,synthetic_demo,2026-12-06,true';

    const result = await ingestCsvContent({
      csvContent: `${CAP_HEADER}\n${negCapRow}\n`,
      datasetType: 'training_capacity',
      repository: repo,
      taxonomy
    });

    assert.equal(result.ingestionJob.recordsRejected, 1);
    assert.equal(result.rejectedRecords[0].errors[0].code, 'NEGATIVE_COUNT');
  });

  it('11. enforces synthetic-data labelling consistency', async () => {
    const repo = new InMemoryIngestionRepository();
    const badSyntheticRow =
      'JOB-TEST-08,EMP-PB-01,CNC Operator,SEC-MFG,TRD-CNC,CNC Machining,PB-LDH,Punjab,10,1-2 years,18000,24000,full_time,2026-01-15,,Synthetic Pilot,synthetic_demo,2026-12-06,false';

    const result = await ingestCsvContent({
      csvContent: `${JOB_HEADER}\n${badSyntheticRow}\n`,
      datasetType: 'job_demand',
      repository: repo,
      taxonomy
    });

    assert.equal(result.ingestionJob.recordsRejected, 1);
    assert.equal(result.rejectedRecords[0].errors[0].code, 'INVALID_SYNTHETIC_LABEL');
  });

  it('12. guarantees repeated ingestion idempotency across runs', async () => {
    const repo = new InMemoryIngestionRepository();
    const csvContent = `${CAP_HEADER}\n${VALID_CAP_ROW}\n`;

    const firstRun = await ingestCsvContent({
      csvContent,
      datasetType: 'training_capacity',
      fileName: 'cap.csv',
      repository: repo,
      taxonomy
    });
    const secondRun = await ingestCsvContent({
      csvContent,
      datasetType: 'training_capacity',
      fileName: 'cap.csv',
      repository: repo,
      taxonomy
    });

    assert.equal(firstRun.ingestionJob.recordsAccepted, 1);
    assert.equal(firstRun.ingestionJob.duplicatesSkipped, 0);
    assert.equal(secondRun.ingestionJob.recordsAccepted, 0);
    assert.equal(secondRun.ingestionJob.duplicatesSkipped, 1);
    assert.equal(repo.getCollection(COLLECTIONS.TRAINING_CAPACITY).length, 1);
  });

  it('13. validates all four generated pilot CSV datasets cleanly', async () => {
    const repo = new InMemoryIngestionRepository();
    const files = [
      ['job_demand', 'job_demand_pilot.csv'],
      ['training_capacity', 'training_capacity_pilot.csv'],
      ['candidate_supply', 'candidate_supply_pilot.csv'],
      ['historical_demand', 'historical_demand_pilot.csv']
    ];

    for (const [datasetType, fileName] of files) {
      const result = await ingestCsvFile({
        filePath: path.join(SAMPLE_DIR, fileName),
        datasetType,
        repository: repo,
        taxonomy
      });
      assert.equal(result.status, 'completed', `${fileName} should ingest with 0 rejections`);
      assert.equal(result.ingestionJob.recordsProcessed, 3240);
      assert.equal(result.ingestionJob.recordsAccepted, 3240);
      assert.equal(result.ingestionJob.recordsRejected, 0);
      assert.ok(result.acceptedRecords.every((r) => r.isSynthetic === true && r.sourceType === 'synthetic_demo'));
    }
  });
});
