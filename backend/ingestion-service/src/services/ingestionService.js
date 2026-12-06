import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { IngestionJobSchema } from '../../../../data/schemas/index.js';
import { DATASET_REGISTRY } from '../constants/datasetRegistry.js';
import { CsvHeaderError, parseCsvWithHeaders } from '../utils/csvParser.js';
import { buildDedupKey } from '../utils/dedup.js';
import { validateRecordQuality } from '../validators/qualityChecker.js';
import { loadTaxonomyIndex } from '../validators/taxonomyIndex.js';

/**
 * Ingests a CSV string with full header, schema, quality, provenance, and idempotency checks.
 */
export async function ingestCsvContent({
  csvContent,
  datasetType,
  fileName = 'inline.csv',
  provenance = {},
  repository,
  taxonomy
}) {
  const config = DATASET_REGISTRY[datasetType];
  if (!config) {
    throw new Error(`Unsupported datasetType: ${datasetType}`);
  }

  const activeTaxonomy = taxonomy || (await loadTaxonomyIndex());
  const startedTimestamp = new Date().toISOString();
  const ingestionId = `ING-${crypto.randomUUID().slice(0, 12).toUpperCase()}`;

  let parsedCsv;
  try {
    parsedCsv = parseCsvWithHeaders(csvContent, config.requiredHeaders);
  } catch (err) {
    if (err instanceof CsvHeaderError) {
      const failedJob = IngestionJobSchema.parse({
        ingestionId,
        source: provenance.source || 'unknown',
        fileName,
        datasetType,
        startedTimestamp,
        completedTimestamp: new Date().toISOString(),
        recordsProcessed: 0,
        recordsAccepted: 0,
        recordsRejected: 0,
        duplicatesSkipped: 0,
        errorSummary: [{ code: err.code, message: err.message }],
        processingStatus: 'failed'
      });

      if (repository) {
        await repository.saveIngestionJob(failedJob);
      }

      return {
        status: 'failed',
        ingestionJob: failedJob,
        acceptedRecords: [],
        rejectedRecords: [],
        warnings: [],
        headerError: {
          code: err.code,
          message: err.message,
          missingHeaders: err.missingHeaders,
          foundHeaders: err.foundHeaders
        }
      };
    }
    throw err;
  }

  const candidateRecords = [];
  const rejectedRecords = [];
  const warnings = [];
  const seenBatchKeys = new Set();

  for (let idx = 0; idx < parsedCsv.rows.length; idx += 1) {
    const rowNumber = idx + 2; // 1-based line number including header row
    const rawRow = parsedCsv.rows[idx];
    const mappedRecord = config.mapRow(rawRow);

    const validation = validateRecordQuality({
      mappedRecord,
      schema: config.schema,
      taxonomy: activeTaxonomy,
      rowNumber
    });

    if (!validation.valid) {
      rejectedRecords.push({
        rowNumber,
        rawRow,
        errors: validation.errors
      });
      continue;
    }

    if (validation.warnings.length > 0) {
      warnings.push(...validation.warnings);
    }

    const dedupKey = buildDedupKey(config.dedupFields(validation.record));
    if (seenBatchKeys.has(dedupKey)) {
      rejectedRecords.push({
        rowNumber,
        rawRow,
        errors: [
          {
            rowNumber,
            code: 'DUPLICATE_RECORD_IN_FILE',
            field: config.idField,
            message: `Duplicate record detected within CSV batch (dedupKey=${dedupKey.slice(0, 12)})`
          }
        ]
      });
      continue;
    }

    seenBatchKeys.add(dedupKey);

    const retrievalTimestamp = provenance.retrievalTimestamp || startedTimestamp;
    const reportingPeriod =
      validation.record.reportingPeriod ||
      provenance.reportingPeriod ||
      (validation.record.postingDate ? validation.record.postingDate.slice(0, 7) : 'unknown');
    const geographicCoverage =
      provenance.geographicCoverage || `${validation.record.state}:${validation.record.districtId}`;

    candidateRecords.push({
      ...validation.record,
      dedupKey,
      ingestionId,
      provenance: {
        source: provenance.source || validation.record.source,
        sourceType: validation.record.sourceType,
        retrievalTimestamp,
        reportingPeriod,
        geographicCoverage,
        dataQualityStatus: validation.record.dataQualityStatus,
        isSynthetic: validation.record.isSynthetic
      }
    });
  }

  let insertedRecords = candidateRecords;
  let duplicatesSkipped = 0;

  if (repository && candidateRecords.length > 0) {
    const existingKeys = await repository.findExistingDedupKeys(
      config.collection,
      candidateRecords.map((r) => r.dedupKey)
    );

    const freshRecords = candidateRecords.filter((r) => !existingKeys.has(r.dedupKey));
    const skippedBeforeInsert = candidateRecords.length - freshRecords.length;

    const writeResult = await repository.insertIdempotentRecords(config.collection, freshRecords);
    insertedRecords = writeResult.insertedRecords ?? freshRecords.slice(0, writeResult.insertedCount);
    duplicatesSkipped = skippedBeforeInsert + writeResult.duplicatesSkipped;
  }

  const errorSummary = rejectedRecords.flatMap((item) =>
    item.errors.map((e) => ({
      rowNumber: e.rowNumber,
      code: e.code,
      message: e.message
    }))
  );

  const processingStatus =
    rejectedRecords.length === 0
      ? 'completed'
      : insertedRecords.length > 0 || duplicatesSkipped > 0
      ? 'completed_with_errors'
      : 'failed';

  const ingestionJob = IngestionJobSchema.parse({
    ingestionId,
    source: provenance.source || candidateRecords[0]?.source || 'unknown',
    fileName,
    datasetType,
    startedTimestamp,
    completedTimestamp: new Date().toISOString(),
    recordsProcessed: parsedCsv.rows.length,
    recordsAccepted: insertedRecords.length,
    recordsRejected: rejectedRecords.length,
    duplicatesSkipped,
    errorSummary,
    processingStatus
  });

  if (repository) {
    await repository.saveIngestionJob(ingestionJob);
  }

  return {
    status: processingStatus,
    ingestionJob,
    acceptedRecords: insertedRecords,
    rejectedRecords,
    warnings,
    headerError: null
  };
}

export async function ingestCsvFile({
  filePath,
  datasetType,
  provenance = {},
  repository,
  taxonomy
}) {
  const csvContent = await fs.readFile(filePath, 'utf8');
  return ingestCsvContent({
    csvContent,
    datasetType,
    fileName: path.basename(filePath),
    provenance,
    repository,
    taxonomy
  });
}
