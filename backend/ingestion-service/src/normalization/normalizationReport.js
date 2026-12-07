import crypto from 'node:crypto';
import { NormalizationJobSchema } from '../../../../data/schemas/index.js';
import { DISTRICT_MAPPING_VERSION } from './districtNormalizer.js';

export function createNormalizationReportBuilder({ datasetType, sourceFile, outputFile = null }) {
  const startedTimestamp = new Date().toISOString();
  const normalizationId = `NORM-${crypto.randomUUID().slice(0, 12).toUpperCase()}`;

  const metrics = {
    totalRecords: 0,
    normalizedRecords: 0,
    partiallyNormalizedRecords: 0,
    rejectedRecords: 0,
    unresolvedGeographyCount: 0,
    unresolvedSectorCount: 0,
    unresolvedTradeCount: 0,
    ambiguousSalaryCount: 0,
    invalidExperienceCount: 0,
    duplicateRecordsCount: 0,
    referentialFailuresCount: 0
  };

  const warnings = [];
  const errors = [];

  return {
    normalizationId,
    startedTimestamp,
    metrics,
    warnings,
    errors,
    addWarning(warning) {
      warnings.push(warning);
    },
    addError(error) {
      errors.push(error);
    },
    finalize({ isSynthetic = true } = {}) {
      const completedTimestamp = new Date().toISOString();
      const status =
        metrics.totalRecords > 0 && metrics.rejectedRecords === metrics.totalRecords
          ? 'failed'
          : warnings.length > 0 || errors.length > 0
          ? 'completed_with_warnings'
          : 'completed';

      const job = NormalizationJobSchema.parse({
        normalizationId,
        datasetType,
        sourceFile,
        outputFile,
        startedTimestamp,
        completedTimestamp,
        ...metrics,
        warningCount: warnings.length,
        errorCount: errors.length,
        referenceVersion: DISTRICT_MAPPING_VERSION,
        isSynthetic,
        status
      });

      return {
        ...job,
        warnings,
        errors
      };
    }
  };
}
