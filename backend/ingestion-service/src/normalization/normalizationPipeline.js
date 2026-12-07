import fs from 'node:fs/promises';
import path from 'node:path';
import { parse } from 'csv-parse/sync';
import { normalizeDateValue } from './dateNormalizer.js';
import { normalizeDistrict } from './districtNormalizer.js';
import { normalizeExperience } from './experienceNormalizer.js';
import { createNormalizationReportBuilder } from './normalizationReport.js';
import { normalizeSalary } from './salaryNormalizer.js';
import { normalizeSector } from './sectorNormalizer.js';
import { normalizeTrade } from './tradeNormalizer.js';
import { normalizeWhitespace } from './textUtils.js';
import { buildDedupKey } from '../utils/dedup.js';

function parseStrictNonNegInt(raw) {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return { valid: false, reason: 'MISSING_NUMERIC_VALUE', value: null };
  }
  const str = String(raw).trim();
  if (!/^-?\d+$/.test(str)) {
    return { valid: false, reason: 'INVALID_NUMERIC_VALUE', value: null };
  }
  const value = Number.parseInt(str, 10);
  if (value < 0) {
    return { valid: false, reason: 'NEGATIVE_COUNT', value: null };
  }
  return { valid: true, value };
}

function parseSyntheticMeta(row) {
  const source = normalizeWhitespace(row.source);
  const sourceType = normalizeWhitespace(row.sourceType);
  const rawSynth = normalizeWhitespace(row.isSynthetic).toLowerCase();
  if (rawSynth !== 'true' && rawSynth !== 'false') {
    return { valid: false, code: 'INVALID_SYNTHETIC_LABEL', message: 'isSynthetic must be true or false' };
  }
  const isSynthetic = rawSynth === 'true';
  if ((sourceType === 'synthetic_demo') !== isSynthetic) {
    return {
      valid: false,
      code: 'INVALID_SYNTHETIC_LABEL',
      message: 'isSynthetic must match sourceType="synthetic_demo"'
    };
  }
  if (!source) {
    return { valid: false, code: 'MISSING_PROVENANCE_SOURCE', message: 'source is required' };
  }
  return { valid: true, source, sourceType, isSynthetic };
}

function resolveSalaryForJobRow(row) {
  if (row.salary !== undefined && normalizeWhitespace(row.salary) !== '') {
    return normalizeSalary(row.salary);
  }
  const minRaw = normalizeWhitespace(row.salaryMinMonthlyInr);
  const maxRaw = normalizeWhitespace(row.salaryMaxMonthlyInr);
  if (!minRaw && !maxRaw) {
    return normalizeSalary(null);
  }
  const minNum = Number(minRaw);
  const maxNum = maxRaw ? Number(maxRaw) : minNum;
  if (Number.isNaN(minNum) || Number.isNaN(maxNum)) {
    return {
      salaryMinAnnual: null,
      salaryMaxAnnual: null,
      salaryCurrency: null,
      salaryPeriodOriginal: 'invalid',
      salaryOriginal: `${minRaw}-${maxRaw}`,
      salaryStatus: 'invalid'
    };
  }
  return normalizeSalary({ minMonthlyInr: minNum, maxMonthlyInr: maxNum, period: 'monthly' });
}

function validateAndNormalizeCounts(datasetType, row) {
  const fieldsByType = {
    job_demand: ['vacancyCount'],
    training_capacity: ['availableSeats', 'enrolledCandidates', 'completedCandidates', 'placementCount'],
    candidate_supply: [
      'certifiedCandidatesCount',
      'trainingGraduatesCount',
      'availableJobSeekersCount',
      'activelySeekingCount',
      'employedWorkersCount'
    ],
    historical_demand: [
      'jobVacanciesCount',
      'trainingSeatsCount',
      'enrolledCandidatesCount',
      'certifiedCandidatesCount',
      'availableJobSeekersCount',
      'employedWorkersCount'
    ]
  };

  const counts = {};
  for (const field of fieldsByType[datasetType] || []) {
    const parsed = parseStrictNonNegInt(row[field]);
    if (!parsed.valid) {
      return { valid: false, code: parsed.reason, field, message: `${field}: ${parsed.reason}` };
    }
    counts[field] = parsed.value;
  }
  return { valid: true, counts };
}

/**
 * Normalizes an array of raw or Day-2 CSV objects through the full Day 3 pipeline:
 * Raw records -> validation -> normalization -> taxonomy mapping -> referential checks -> quality report.
 */
export async function normalizeDatasetRows({
  rows,
  datasetType,
  sourceFile = 'inline.csv',
  outputFile = null,
  repository = null
}) {
  const builder = createNormalizationReportBuilder({ datasetType, sourceFile, outputFile });
  const normalizedRecords = [];
  const rejectedRecords = [];
  const seenDedupKeys = new Set();
  let observedSynthetic = true;

  for (let i = 0; i < rows.length; i += 1) {
    const rowNumber = i + 2;
    const rawRow = rows[i];
    builder.metrics.totalRecords += 1;

    const rowErrors = [];
    const rowWarnings = [];
    let isPartial = false;

    // 1. Provenance & synthetic classification check
    const prov = parseSyntheticMeta(rawRow);
    if (!prov.valid) {
      rowErrors.push({ rowNumber, code: prov.code, field: 'isSynthetic', message: prov.message });
    } else {
      observedSynthetic = prov.isSynthetic;
    }

    // 2. Geography normalization & state-district validation
    const geoRes = normalizeDistrict({
      district: rawRow.district,
      state: rawRow.state,
      districtId: rawRow.districtId
    });
    if (geoRes.mappingStatus === 'invalid_state_district_pair') {
      builder.metrics.unresolvedGeographyCount += 1;
      builder.metrics.referentialFailuresCount += 1;
      rowErrors.push({
        rowNumber,
        code: 'INVALID_STATE_DISTRICT_PAIR',
        field: 'districtId',
        message: `State/district mismatch: state="${rawRow.state}", district="${rawRow.district || rawRow.districtId}"`
      });
    } else if (geoRes.mappingStatus === 'unresolved' || geoRes.mappingStatus === 'ambiguous') {
      builder.metrics.unresolvedGeographyCount += 1;
      rowErrors.push({
        rowNumber,
        code: geoRes.mappingStatus === 'ambiguous' ? 'AMBIGUOUS_GEOGRAPHY' : 'UNRESOLVED_GEOGRAPHY',
        field: 'district',
        message: `Could not confidently resolve district="${rawRow.district || rawRow.districtId}" in state="${rawRow.state}"`
      });
    } else if (!geoRes.lgdVerified) {
      isPartial = true;
      rowWarnings.push({
        rowNumber,
        code: 'UNVERIFIED_LGD_CODE',
        field: 'lgdCode',
        message: `District "${geoRes.districtId}" LGD code remains unverified (null)`
      });
    }

    // 3. Sector normalization
    const sectorRes = normalizeSector(rawRow.sectorId || rawRow.sector);
    if (sectorRes.mappingStatus === 'unresolved') {
      builder.metrics.unresolvedSectorCount += 1;
      rowErrors.push({
        rowNumber,
        code: 'UNRESOLVED_SECTOR',
        field: 'sector',
        message: `Unknown sector "${rawRow.sectorId || rawRow.sector}"`
      });
    }

    // 4. Trade normalization & sector referential check
    const tradeRes = normalizeTrade(rawRow.tradeId || rawRow.trade);
    if (tradeRes.mappingStatus === 'unresolved' || tradeRes.mappingStatus === 'ambiguous') {
      builder.metrics.unresolvedTradeCount += 1;
      rowErrors.push({
        rowNumber,
        code: tradeRes.mappingStatus === 'ambiguous' ? 'AMBIGUOUS_TRADE_ALIAS' : 'UNRESOLVED_TRADE',
        field: 'trade',
        message: `Trade "${rawRow.tradeId || rawRow.trade}" status=${tradeRes.mappingStatus}`
      });
    } else {
      if (sectorRes.sectorId && tradeRes.sectorId !== sectorRes.sectorId) {
        builder.metrics.referentialFailuresCount += 1;
        rowErrors.push({
          rowNumber,
          code: 'TRADE_SECTOR_MISMATCH',
          field: 'tradeId',
          message: `Trade "${tradeRes.tradeId}" belongs to "${tradeRes.sectorId}", got "${sectorRes.sectorId}"`
        });
      }
      if (!tradeRes.ncoVerified || !tradeRes.nsqfVerified) {
        isPartial = true;
        rowWarnings.push({
          rowNumber,
          code: 'UNVERIFIED_TRADE_CODES',
          field: 'tradeId',
          message: `Trade "${tradeRes.tradeId}" has unverified NCO/NSQF metadata (null)`
        });
      }
    }

    // 5. Numeric counts check
    const countRes = validateAndNormalizeCounts(datasetType, rawRow);
    if (!countRes.valid) {
      rowErrors.push({ rowNumber, code: countRes.code, field: countRes.field, message: countRes.message });
    }

    // 6. Date & reporting period normalization
    const collDateRes = normalizeDateValue(rawRow.collectionDate, { mode: 'date' });
    if (collDateRes.dateStatus !== 'normalized') {
      rowErrors.push({
        rowNumber,
        code: 'INVALID_COLLECTION_DATE',
        field: 'collectionDate',
        message: `Invalid collectionDate "${rawRow.collectionDate}"`
      });
    }

    let postingDateRes = null;
    let expiryDateRes = null;
    let periodRes = null;

    if (datasetType === 'job_demand') {
      postingDateRes = normalizeDateValue(rawRow.postingDate, { mode: 'date' });
      if (postingDateRes.dateStatus !== 'normalized') {
        rowErrors.push({
          rowNumber,
          code: 'INVALID_POSTING_DATE',
          field: 'postingDate',
          message: `Invalid postingDate "${rawRow.postingDate}"`
        });
      }
      if (normalizeWhitespace(rawRow.expiryDate)) {
        expiryDateRes = normalizeDateValue(rawRow.expiryDate, { mode: 'date' });
        if (expiryDateRes.dateStatus !== 'normalized') {
          rowErrors.push({
            rowNumber,
            code: 'INVALID_EXPIRY_DATE',
            field: 'expiryDate',
            message: `Invalid expiryDate "${rawRow.expiryDate}"`
          });
        }
      }
    } else {
      periodRes = normalizeDateValue(rawRow.reportingPeriod, { mode: 'period' });
      if (periodRes.dateStatus !== 'normalized' || !periodRes.reportingPeriod) {
        rowErrors.push({
          rowNumber,
          code: 'INVALID_REPORTING_PERIOD',
          field: 'reportingPeriod',
          message: `Invalid reportingPeriod "${rawRow.reportingPeriod}"`
        });
      }
    }

    // 7. Job-specific salary & experience normalization
    let salaryRes = null;
    let expRes = null;
    if (datasetType === 'job_demand') {
      salaryRes = resolveSalaryForJobRow(rawRow);
      if (salaryRes.salaryStatus === 'invalid') {
        rowErrors.push({
          rowNumber,
          code: 'INVALID_SALARY_VALUE',
          field: 'salary',
          message: `Invalid salary "${salaryRes.salaryOriginal}"`
        });
      } else if (salaryRes.salaryStatus === 'ambiguous') {
        builder.metrics.ambiguousSalaryCount += 1;
        isPartial = true;
        rowWarnings.push({
          rowNumber,
          code: 'AMBIGUOUS_SALARY_PERIOD',
          field: 'salary',
          message: `Ambiguous salary period for "${salaryRes.salaryOriginal}"; left annual values null`
        });
      }

      expRes = normalizeExperience(rawRow.experienceRequirement);
      if (expRes.experienceStatus === 'invalid') {
        builder.metrics.invalidExperienceCount += 1;
        rowErrors.push({
          rowNumber,
          code: 'INVALID_EXPERIENCE_VALUE',
          field: 'experienceRequirement',
          message: `Invalid experience "${rawRow.experienceRequirement}"`
        });
      } else if (expRes.experienceStatus === 'missing') {
        builder.metrics.invalidExperienceCount += 1;
        isPartial = true;
        rowWarnings.push({
          rowNumber,
          code: 'MISSING_EXPERIENCE_VALUE',
          field: 'experienceRequirement',
          message: 'Missing experienceRequirement preserved as null (not zero)'
        });
      }
    }

    if (rowErrors.length > 0) {
      builder.metrics.rejectedRecords += 1;
      for (const err of rowErrors) builder.addError(err);
      for (const warn of rowWarnings) builder.addWarning(warn);
      rejectedRecords.push({ rowNumber, rawRow, errors: rowErrors, warnings: rowWarnings });
      continue;
    }

    const reportingPeriod =
      datasetType === 'job_demand' ? postingDateRes.reportingPeriod : periodRes.reportingPeriod;

    const dedupKey = buildDedupKey({
      datasetType,
      id:
        rawRow.jobRecordId ||
        rawRow.capacityRecordId ||
        rawRow.recordId ||
        rawRow.snapshotId ||
        `${geoRes.districtId}-${tradeRes.tradeId}-${reportingPeriod}`,
      districtId: geoRes.districtId,
      tradeId: tradeRes.tradeId,
      reportingPeriod,
      source: prov.source
    });

    if (seenDedupKeys.has(dedupKey)) {
      builder.metrics.duplicateRecordsCount += 1;
      builder.metrics.rejectedRecords += 1;
      const dupErr = {
        rowNumber,
        code: 'DUPLICATE_RECORD_IN_FILE',
        field: 'dedupKey',
        message: `Duplicate record skipped (dedupKey=${dedupKey.slice(0, 12)})`
      };
      builder.addError(dupErr);
      rejectedRecords.push({ rowNumber, rawRow, errors: [dupErr], warnings: rowWarnings });
      continue;
    }
    seenDedupKeys.add(dedupKey);

    for (const warn of rowWarnings) builder.addWarning(warn);
    if (isPartial) {
      builder.metrics.partiallyNormalizedRecords += 1;
    } else {
      builder.metrics.normalizedRecords += 1;
    }

    const baseNormalized = {
      ...(rawRow.jobRecordId ? { jobRecordId: normalizeWhitespace(rawRow.jobRecordId) } : {}),
      ...(rawRow.capacityRecordId ? { capacityRecordId: normalizeWhitespace(rawRow.capacityRecordId) } : {}),
      ...(rawRow.recordId ? { recordId: normalizeWhitespace(rawRow.recordId) } : {}),
      ...(rawRow.snapshotId ? { snapshotId: normalizeWhitespace(rawRow.snapshotId) } : {}),
      ...(rawRow.trainingCentreId ? { trainingCentreId: normalizeWhitespace(rawRow.trainingCentreId) } : {}),
      ...(rawRow.centreName ? { centreName: normalizeWhitespace(rawRow.centreName) } : {}),
      ...(rawRow.employerId !== undefined ? { employerId: normalizeWhitespace(rawRow.employerId) || null } : {}),
      ...(rawRow.jobTitle ? { jobTitle: normalizeWhitespace(rawRow.jobTitle) } : {}),
      ...(rawRow.employmentType ? { employmentType: normalizeWhitespace(rawRow.employmentType) } : {}),
      ...(rawRow.qualification ? { qualification: normalizeWhitespace(rawRow.qualification) } : {}),
      ...(rawRow.certificationStatus ? { certificationStatus: normalizeWhitespace(rawRow.certificationStatus) } : {}),
      ...(rawRow.availabilityStatus ? { availabilityStatus: normalizeWhitespace(rawRow.availabilityStatus) } : {}),
      ...(rawRow.requiredSkills ? { requiredSkills: normalizeWhitespace(rawRow.requiredSkills) } : {}),

      stateOriginal: rawRow.state ?? '',
      state: geoRes.normalizedState,
      stateId: geoRes.stateId,
      districtOriginal: rawRow.district || rawRow.districtId || '',
      district: geoRes.normalizedDistrict,
      districtId: geoRes.districtId,
      lgdCode: geoRes.lgdCode,
      lgdVerified: geoRes.lgdVerified,

      sectorOriginal: rawRow.sector || rawRow.sectorId || '',
      sectorId: sectorRes.sectorId,
      sectorName: sectorRes.normalizedValue,
      sectorMappingStatus: sectorRes.mappingStatus,

      tradeOriginal: rawRow.trade || rawRow.tradeId || '',
      tradeId: tradeRes.tradeId,
      tradeName: tradeRes.normalizedValue,
      occupationName: tradeRes.occupationName,
      ncoCode: tradeRes.ncoCode,
      ncoVerified: tradeRes.ncoVerified,
      nsqfLevel: tradeRes.nsqfLevel,
      nsqfVerified: tradeRes.nsqfVerified,
      tradeMappingStatus: tradeRes.mappingStatus,

      ...countRes.counts,

      ...(datasetType === 'job_demand'
        ? {
            postingDate: postingDateRes.isoDate,
            expiryDate: expiryDateRes ? expiryDateRes.isoDate : null,
            reportingPeriod,
            salaryMinAnnual: salaryRes.salaryMinAnnual,
            salaryMaxAnnual: salaryRes.salaryMaxAnnual,
            salaryCurrency: salaryRes.salaryCurrency,
            salaryPeriodOriginal: salaryRes.salaryPeriodOriginal,
            salaryStatus: salaryRes.salaryStatus,
            experienceMinMonths: expRes.experienceMinMonths,
            experienceMaxMonths: expRes.experienceMaxMonths,
            isFresher: expRes.isFresher,
            experienceOriginal: expRes.experienceOriginal,
            experienceStatus: expRes.experienceStatus
          }
        : {
            reportingPeriod
          }),

      collectionDate: collDateRes.isoDate,
      source: prov.source,
      sourceType: prov.sourceType,
      isSynthetic: prov.isSynthetic,
      dataQualityStatus: rowWarnings.length > 0 ? 'warning' : 'valid',
      normalizationStatus: isPartial ? 'partially_normalized' : 'normalized',
      dedupKey
    };

    normalizedRecords.push(baseNormalized);
  }

  const report = builder.finalize({ isSynthetic: observedSynthetic });
  if (repository && typeof repository.saveNormalizationJob === 'function') {
    const { warnings: _w, errors: _e, ...jobDoc } = report;
    await repository.saveNormalizationJob(jobDoc);
  }

  return {
    normalizedRecords,
    rejectedRecords,
    report
  };
}

export async function normalizeCsvContent({
  csvContent,
  datasetType,
  sourceFile = 'inline.csv',
  outputFile = null,
  repository = null
}) {
  const rows = parse(csvContent, {
    bom: true,
    columns: true,
    trim: true,
    skip_empty_lines: true
  });
  return normalizeDatasetRows({ rows, datasetType, sourceFile, outputFile, repository });
}

export async function normalizeCsvFile({
  inputPath,
  datasetType,
  outputPath = null,
  repository = null
}) {
  const csvContent = await fs.readFile(inputPath, 'utf8');
  const result = await normalizeCsvContent({
    csvContent,
    datasetType,
    sourceFile: path.basename(inputPath),
    outputFile: outputPath ? path.basename(outputPath) : null,
    repository
  });

  if (outputPath && result.normalizedRecords.length > 0) {
    await fs.mkdir(path.dirname(outputPath), { recursive: true });
    const headers = Object.keys(result.normalizedRecords[0]);
    const escape = (v) => {
      const s = v === null || v === undefined ? '' : String(v);
      return s.includes(',') || s.includes('"') || s.includes('\n')
        ? `"${s.replace(/"/g, '""')}"`
        : s;
    };
    const lines = [
      headers.join(','),
      ...result.normalizedRecords.map((rec) => headers.map((h) => escape(rec[h])).join(','))
    ];
    await fs.writeFile(outputPath, `${lines.join('\n')}\n`, 'utf8');
  }

  return result;
}
