import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  COLLECTIONS,
  InMemoryIngestionRepository,
  createDefaultReferenceData,
  detectDuplicateGeographicEntities,
  detectReferenceConflicts,
  normalizeCsvContent,
  normalizeCsvFile,
  normalizeDatasetRows,
  normalizeDateValue,
  normalizeDistrict,
  normalizeExperience,
  normalizeSalary,
  normalizeSector,
  normalizeState,
  normalizeTrade
} from '../src/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SAMPLE_DIR = path.resolve(__dirname, '../../../data/sample');

describe('Day 3 Geographic Normalisation', () => {
  it('handles case differences, repeated whitespace, and controlled state/district aliases', () => {
    const stateRes = normalizeState('  nCt   of   DeLhI ');
    assert.equal(stateRes.normalizedValue, 'Delhi');
    assert.equal(stateRes.stateId, 'DL');
    assert.equal(stateRes.mappingStatus, 'alias_matched');

    const ggn = normalizeDistrict({ state: '  hArYaNa ', district: '  gurgaon  ' });
    assert.equal(ggn.normalizedDistrict, 'Gurugram');
    assert.equal(ggn.districtId, 'HR-GGM');
    assert.equal(ggn.mappingStatus, 'alias_matched');

    const mohali = normalizeDistrict({ state: 'PB', district: 'Mohali' });
    assert.equal(mohali.normalizedDistrict, 'SAS Nagar');
    assert.equal(mohali.districtId, 'PB-SAS');
  });

  it('distinguishes same district name across different states and rejects missing state ambiguity', () => {
    const hp = normalizeDistrict({ state: 'Himachal Pradesh', district: 'Hamirpur' });
    const up = normalizeDistrict({ state: 'Uttar Pradesh', district: 'Hamirpur' });
    assert.equal(hp.districtId, 'HP-HAM');
    assert.equal(up.districtId, 'UP-HAM');
    assert.notEqual(hp.districtId, up.districtId);

    const noState = normalizeDistrict({ state: '', district: 'Hamirpur' });
    assert.equal(noState.mappingStatus, 'ambiguous');
    assert.equal(noState.districtId, null);
    assert.equal(noState.candidates.length, 2);
  });

  it('detects unknown districts and invalid state-district combinations without silent mapping', () => {
    const unknown = normalizeDistrict({ state: 'Punjab', district: 'UnknownDistrictXYZ' });
    assert.equal(unknown.mappingStatus, 'unresolved');
    assert.equal(unknown.originalDistrict, 'UnknownDistrictXYZ');
    assert.equal(unknown.districtId, null);

    const mismatch = normalizeDistrict({ state: 'Haryana', district: 'Ludhiana' });
    assert.equal(mismatch.mappingStatus, 'invalid_state_district_pair');
    assert.equal(mismatch.districtId, null);

    const dupes = detectDuplicateGeographicEntities([
      { districtId: 'PB-LDH', stateId: 'PB', canonicalDistrict: 'Ludhiana' },
      { districtId: 'PB-LDH', stateId: 'PB', canonicalDistrict: 'Ludhiana' }
    ]);
    assert.equal(dupes.length, 2);
  });
});

describe('Day 3 Sector Normalisation', () => {
  it('supports exact matches, case differences, controlled aliases, and rejects unknown sectors', () => {
    assert.equal(normalizeSector('Manufacturing').sectorId, 'SEC-MFG');
    assert.equal(normalizeSector('  it/ites ').sectorId, 'SEC-IT');

    const itAlias = normalizeSector('Information Technology');
    assert.equal(itAlias.normalizedValue, 'IT/ITES');
    assert.equal(itAlias.sectorId, 'SEC-IT');
    assert.equal(itAlias.mappingStatus, 'alias_matched');

    assert.equal(normalizeSector('Health Services').sectorId, 'SEC-HLT');
    assert.equal(normalizeSector('Transport and Warehousing').sectorId, 'SEC-LOG');

    const unknown = normalizeSector('Space Mining');
    assert.equal(unknown.mappingStatus, 'unresolved');
    assert.equal(unknown.sectorId, null);
    assert.equal(unknown.normalizedValue, null);
  });
});

describe('Day 3 Trade Normalisation & Reference Hooks', () => {
  it('supports exact matches, aliases, ambiguous aliases, unknown trades, and unverified NCO/NSQF', () => {
    const exact = normalizeTrade('CNC Operator');
    assert.equal(exact.tradeId, 'TRD-CNC');
    assert.equal(exact.ncoCode, null);
    assert.equal(exact.ncoVerified, false);
    assert.equal(exact.nsqfLevel, null);
    assert.equal(exact.nsqfVerified, false);

    const alias = normalizeTrade('  solar  pv   technician ');
    assert.equal(alias.tradeId, 'TRD-SLR');
    assert.equal(alias.normalizedValue, 'Solar Technician');
    assert.equal(alias.mappingStatus, 'alias_matched');

    const ambiguous = normalizeTrade('Technician');
    assert.equal(ambiguous.mappingStatus, 'ambiguous');
    assert.equal(ambiguous.tradeId, null);
    assert.ok(ambiguous.candidates.includes('TRD-SLR'));

    const unknown = normalizeTrade('Quantum Loom Operator');
    assert.equal(unknown.mappingStatus, 'unresolved');
    assert.equal(unknown.tradeId, null);
  });

  it('detects outdated or conflicting official reference updates and rejects unverified claims', () => {
    const refs = createDefaultReferenceData();
    const conflicts = detectReferenceConflicts(
      refs.geographyReference,
      [
        {
          ...refs.geographyReference[0],
          retrievalDate: '2025-01-01',
          verificationStatus: 'verified'
        }
      ],
      'districtId',
      'geography'
    );
    assert.ok(conflicts.some((c) => c.code === 'UNVERIFIED_OFFICIAL_CODE_CLAIM'));
    assert.ok(conflicts.some((c) => c.code === 'OUTDATED_REFERENCE_UPDATE'));
  });
});

describe('Day 3 Salary, Experience & Date Normalisation', () => {
  it('normalizes explicit monthly, annual, and LPA salaries and flags ambiguous/missing/invalid', () => {
    const monthly = normalizeSalary('₹25,000 per month');
    assert.equal(monthly.salaryStatus, 'normalized');
    assert.equal(monthly.salaryMinAnnual, 300000);
    assert.equal(monthly.salaryMaxAnnual, 300000);
    assert.equal(monthly.salaryPeriodOriginal, 'monthly');

    const monthlyK = normalizeSalary('25k pm');
    assert.equal(monthlyK.salaryMinAnnual, 300000);

    const lpa = normalizeSalary('3.6 LPA');
    assert.equal(lpa.salaryStatus, 'normalized');
    assert.equal(lpa.salaryMinAnnual, 360000);
    assert.equal(lpa.salaryPeriodOriginal, 'lpa');

    const annual = normalizeSalary('₹3,60,000 per annum');
    assert.equal(annual.salaryStatus, 'normalized');
    assert.equal(annual.salaryMinAnnual, 360000);
    assert.equal(annual.salaryPeriodOriginal, 'annual');

    const ambiguous1 = normalizeSalary('25000');
    const ambiguous2 = normalizeSalary('₹25,000');
    const ambiguous3 = normalizeSalary('25k');
    for (const amb of [ambiguous1, ambiguous2, ambiguous3]) {
      assert.equal(amb.salaryStatus, 'ambiguous');
      assert.equal(amb.salaryMinAnnual, null);
      assert.equal(amb.salaryPeriodOriginal, 'ambiguous');
    }

    const missing = normalizeSalary('');
    assert.equal(missing.salaryStatus, 'missing');
    assert.equal(missing.salaryMinAnnual, null);

    const invalid = normalizeSalary('negotiable');
    assert.equal(invalid.salaryStatus, 'invalid');
    assert.equal(invalid.salaryMinAnnual, null);
  });

  it('normalizes fresher, months, years, ranges, minimum experience, and distinguishes missing from 0', () => {
    const fresher = normalizeExperience('Fresher');
    assert.equal(fresher.experienceStatus, 'normalized');
    assert.equal(fresher.experienceMinMonths, 0);
    assert.equal(fresher.experienceMaxMonths, 0);
    assert.equal(fresher.isFresher, true);

    assert.equal(normalizeExperience('0 years').experienceMinMonths, 0);
    assert.equal(normalizeExperience('6 months').experienceMinMonths, 6);
    assert.equal(normalizeExperience('1 year').experienceMinMonths, 12);

    const range = normalizeExperience('2-3 years');
    assert.equal(range.experienceMinMonths, 24);
    assert.equal(range.experienceMaxMonths, 36);

    const plus = normalizeExperience('3+ years');
    assert.equal(plus.experienceMinMonths, 36);
    assert.equal(plus.experienceMaxMonths, null);

    const minExp = normalizeExperience('5 years minimum');
    assert.equal(minExp.experienceMinMonths, 60);
    assert.equal(minExp.experienceMaxMonths, null);

    const missing = normalizeExperience('');
    assert.equal(missing.experienceStatus, 'missing');
    assert.equal(missing.experienceMinMonths, null);
    assert.equal(missing.isFresher, null);

    const invalid = normalizeExperience('experienced');
    assert.equal(invalid.experienceStatus, 'invalid');
  });

  it('normalizes valid dates/periods and rejects invalid calendar dates', () => {
    assert.equal(normalizeDateValue('15-01-2026').isoDate, '2026-01-15');
    assert.equal(normalizeDateValue('Jan 2026', { mode: 'period' }).reportingPeriod, '2026-01');
    assert.equal(normalizeDateValue('2025-02-30').dateStatus, 'invalid');
  });
});

describe('Day 3 End-to-End Normalisation Pipeline', () => {
  it('normalizes raw heterogeneous rows, preserves provenance/synthetic flags, and reports errors & warnings', async () => {
    const repo = new InMemoryIngestionRepository();
    const result = await normalizeDatasetRows({
      datasetType: 'job_demand',
      sourceFile: 'heterogeneous_test.csv',
      repository: repo,
      rows: [
        {
          jobRecordId: 'JOB-RAW-1',
          jobTitle: 'CNC Machinist',
          state: '  punjab ',
          district: 'Mohali',
          sector: 'Industrial Manufacturing',
          trade: 'Computer Numerical Control Operator',
          vacancyCount: '15',
          experienceRequirement: '2-3 years',
          salary: '3.6 LPA',
          employmentType: 'full_time',
          postingDate: '15-01-2026',
          collectionDate: '2026-12-07',
          source: 'Pilot Normalisation Test',
          sourceType: 'synthetic_demo',
          isSynthetic: 'true'
        },
        {
          jobRecordId: 'JOB-RAW-2',
          jobTitle: 'IT Analyst',
          state: 'Haryana',
          district: 'Gurgaon',
          sector: 'Information Technology',
          trade: 'Data Analyst',
          vacancyCount: '10',
          experienceRequirement: 'Fresher',
          salary: '25000',
          employmentType: 'full_time',
          postingDate: '2026-02-15',
          collectionDate: '2026-12-07',
          source: 'Pilot Normalisation Test',
          sourceType: 'synthetic_demo',
          isSynthetic: 'true'
        },
        {
          jobRecordId: 'JOB-RAW-BAD',
          jobTitle: 'Broken Mapping',
          state: 'Haryana',
          district: 'Ludhiana',
          sector: 'Manufacturing',
          trade: 'Data Analyst',
          vacancyCount: '5',
          experienceRequirement: 'bad-exp',
          salary: 'negotiable',
          employmentType: 'full_time',
          postingDate: '2026-02-15',
          collectionDate: '2026-12-07',
          source: 'Pilot Normalisation Test',
          sourceType: 'synthetic_demo',
          isSynthetic: 'true'
        }
      ]
    });

    assert.equal(result.report.totalRecords, 3);
    assert.equal(result.report.partiallyNormalizedRecords, 2);
    assert.equal(result.report.rejectedRecords, 1);
    assert.equal(result.report.ambiguousSalaryCount, 1);
    assert.equal(result.report.unresolvedGeographyCount, 1);
    assert.equal(result.report.referentialFailuresCount, 2);
    assert.equal(result.report.invalidExperienceCount, 1);

    const r1 = result.normalizedRecords[0];
    assert.equal(r1.districtId, 'PB-SAS');
    assert.equal(r1.district, 'SAS Nagar');
    assert.equal(r1.sectorId, 'SEC-MFG');
    assert.equal(r1.tradeId, 'TRD-CNC');
    assert.equal(r1.salaryMinAnnual, 360000);
    assert.equal(r1.experienceMinMonths, 24);
    assert.equal(r1.experienceMaxMonths, 36);
    assert.equal(r1.postingDate, '2026-01-15');
    assert.equal(r1.isSynthetic, true);
    assert.equal(r1.sourceType, 'synthetic_demo');

    const r2 = result.normalizedRecords[1];
    assert.equal(r2.districtId, 'HR-GGM');
    assert.equal(r2.sectorId, 'SEC-IT');
    assert.equal(r2.salaryStatus, 'ambiguous');
    assert.equal(r2.salaryMinAnnual, null);
    assert.equal(r2.isFresher, true);

    assert.equal(repo.getCollection(COLLECTIONS.NORMALIZATION_JOBS).length, 1);
  });

  it('produces deterministic repeatable output and never modifies Day 2 sample CSVs', async () => {
    const sampleFile = path.join(SAMPLE_DIR, 'job_demand_pilot.csv');
    const beforeHash = crypto.createHash('sha256').update(await fs.readFile(sampleFile)).digest('hex');

    const run1 = await normalizeCsvFile({ inputPath: sampleFile, datasetType: 'job_demand' });
    const run2 = await normalizeCsvFile({ inputPath: sampleFile, datasetType: 'job_demand' });

    const afterHash = crypto.createHash('sha256').update(await fs.readFile(sampleFile)).digest('hex');
    assert.equal(beforeHash, afterHash);
    assert.equal(run1.report.totalRecords, 3240);
    assert.equal(run1.report.rejectedRecords, 0);
    assert.equal(run1.normalizedRecords[0].dedupKey, run2.normalizedRecords[0].dedupKey);
    assert.equal(run1.normalizedRecords[0].salaryMinAnnual, 216000);
    assert.equal(run1.normalizedRecords[0].salaryMaxAnnual, 336000);

    // Also test duplicate detection within normalizeCsvContent
    const csvHeader =
      'jobRecordId,employerId,jobTitle,sectorId,tradeId,requiredSkills,districtId,state,vacancyCount,experienceRequirement,salaryMinMonthlyInr,salaryMaxMonthlyInr,employmentType,postingDate,expiryDate,source,sourceType,collectionDate,isSynthetic';
    const row =
      'JOB-DUP-1,EMP-1,Welder,SEC-MFG,TRD-WLD,Welding,PB-LDH,Punjab,10,1-2 years,16000,25000,full_time,2026-01-15,,Test,synthetic_demo,2026-12-07,true';
    const dupRes = await normalizeCsvContent({
      csvContent: `${csvHeader}\n${row}\n${row}\n`,
      datasetType: 'job_demand'
    });
    assert.equal(dupRes.report.duplicateRecordsCount, 1);
    assert.equal(dupRes.report.rejectedRecords, 1);
  });
});
