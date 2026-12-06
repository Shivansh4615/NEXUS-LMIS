const COUNT_FIELDS = new Set([
  'vacancyCount',
  'availableSeats',
  'enrolledCandidates',
  'completedCandidates',
  'placementCount',
  'certifiedCandidatesCount',
  'trainingGraduatesCount',
  'availableJobSeekersCount',
  'activelySeekingCount',
  'employedWorkersCount',
  'jobVacanciesCount',
  'trainingSeatsCount',
  'enrolledCandidatesCount'
]);

const DATE_FIELDS = new Set(['postingDate', 'expiryDate', 'collectionDate']);

function classifyZodIssue(issue) {
  const field = String(issue.path[0] || '');

  if (issue.code === 'invalid_type' && issue.received === 'undefined') {
    return 'MISSING_REQUIRED_FIELD';
  }
  if (issue.code === 'too_small' && issue.type === 'string') {
    return 'MISSING_REQUIRED_FIELD';
  }
  if (issue.code === 'invalid_type' && issue.received === 'nan') {
    return 'INVALID_NUMERIC_VALUE';
  }
  if (issue.code === 'too_small' && issue.type === 'number' && COUNT_FIELDS.has(field)) {
    return 'NEGATIVE_COUNT';
  }
  if (field === 'reportingPeriod') {
    return 'INVALID_REPORTING_PERIOD';
  }
  if (DATE_FIELDS.has(field)) {
    return 'INVALID_DATE';
  }
  if (field === 'isSynthetic' || field === 'sourceType') {
    return 'INVALID_SYNTHETIC_LABEL';
  }
  return 'SCHEMA_VALIDATION_ERROR';
}

/**
 * Validates one mapped record against Zod schema, taxonomy references, and provenance rules.
 */
export function validateRecordQuality({ mappedRecord, schema, taxonomy, rowNumber }) {
  const errors = [];
  const warnings = [];

  const parsed = schema.safeParse(mappedRecord);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      errors.push({
        rowNumber,
        code: classifyZodIssue(issue),
        field: issue.path.join('.'),
        message: issue.message
      });
    }
    return { valid: false, errors, warnings, record: null };
  }

  const record = parsed.data;

  // Enforce synthetic-data provenance consistency
  if (record.sourceType === 'synthetic_demo' && record.isSynthetic !== true) {
    errors.push({
      rowNumber,
      code: 'INVALID_SYNTHETIC_LABEL',
      field: 'isSynthetic',
      message: 'Records with sourceType="synthetic_demo" must have isSynthetic=true'
    });
  }
  if (record.isSynthetic === true && record.sourceType !== 'synthetic_demo') {
    errors.push({
      rowNumber,
      code: 'INVALID_SYNTHETIC_LABEL',
      field: 'sourceType',
      message: 'Records with isSynthetic=true must use sourceType="synthetic_demo"'
    });
  }

  // Referential district & state validation
  const district = taxonomy.districtsById.get(record.districtId);
  if (!district) {
    errors.push({
      rowNumber,
      code: 'INVALID_DISTRICT_ID',
      field: 'districtId',
      message: `Unknown districtId "${record.districtId}"`
    });
  } else {
    if (district.state !== record.state) {
      errors.push({
        rowNumber,
        code: 'DISTRICT_STATE_MISMATCH',
        field: 'state',
        message: `District "${record.districtId}" belongs to "${district.state}", got "${record.state}"`
      });
    }
    if (!district.lgdVerified) {
      warnings.push({
        rowNumber,
        code: 'UNVERIFIED_LGD_DISTRICT',
        field: 'districtId',
        message: `District "${record.districtId}" uses unverified LGD metadata`
      });
    }
  }

  // Referential sector & trade validation
  if (!taxonomy.sectorsById.has(record.sectorId)) {
    errors.push({
      rowNumber,
      code: 'INVALID_SECTOR_ID',
      field: 'sectorId',
      message: `Unknown sectorId "${record.sectorId}"`
    });
  }

  const trade = taxonomy.tradesById.get(record.tradeId);
  if (!trade) {
    errors.push({
      rowNumber,
      code: 'UNKNOWN_TRADE_ID',
      field: 'tradeId',
      message: `Unknown tradeId "${record.tradeId}"`
    });
  } else {
    if (trade.sectorId !== record.sectorId) {
      errors.push({
        rowNumber,
        code: 'TRADE_SECTOR_MISMATCH',
        field: 'tradeId',
        message: `Trade "${record.tradeId}" belongs to sector "${trade.sectorId}", got "${record.sectorId}"`
      });
    }
    if (trade.verificationStatus === 'unverified' || !trade.ncoVerified || !trade.nsqfVerified) {
      warnings.push({
        rowNumber,
        code: 'UNVERIFIED_TRADE_MAPPING',
        field: 'tradeId',
        message: `Trade "${record.tradeId}" has unverified NCO/NSQF classification`
      });
    }
  }

  if (errors.length > 0) {
    return { valid: false, errors, warnings, record: null };
  }

  const qualityStatus = warnings.length > 0 ? 'warning' : 'valid';
  return {
    valid: true,
    errors: [],
    warnings,
    record: {
      ...record,
      dataQualityStatus: qualityStatus
    }
  };
}
