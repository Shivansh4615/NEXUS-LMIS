import { z } from './zod.js';
import { ISODateStringSchema } from './common.js';

export const NormalizationJobSchema = z.object({
  normalizationId: z.string().trim().min(1),
  datasetType: z.enum([
    'job_demand',
    'training_capacity',
    'candidate_supply',
    'historical_demand'
  ]),
  sourceFile: z.string().trim().min(1),
  outputFile: z.string().trim().min(1).nullable().default(null),
  startedTimestamp: ISODateStringSchema,
  completedTimestamp: ISODateStringSchema,
  totalRecords: z.number().int().nonnegative(),
  normalizedRecords: z.number().int().nonnegative(),
  partiallyNormalizedRecords: z.number().int().nonnegative(),
  rejectedRecords: z.number().int().nonnegative(),
  unresolvedGeographyCount: z.number().int().nonnegative(),
  unresolvedSectorCount: z.number().int().nonnegative(),
  unresolvedTradeCount: z.number().int().nonnegative(),
  ambiguousSalaryCount: z.number().int().nonnegative(),
  invalidExperienceCount: z.number().int().nonnegative(),
  duplicateRecordsCount: z.number().int().nonnegative(),
  referentialFailuresCount: z.number().int().nonnegative(),
  warningCount: z.number().int().nonnegative(),
  errorCount: z.number().int().nonnegative(),
  referenceVersion: z.string().trim().min(1),
  isSynthetic: z.boolean(),
  status: z.enum(['completed', 'completed_with_warnings', 'failed'])
});
