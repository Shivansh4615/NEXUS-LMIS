import { z } from './zod.js';
import { ISODateStringSchema } from './common.js';

export const IngestionJobStatusSchema = z.enum([
  'running',
  'completed',
  'completed_with_errors',
  'failed'
]);

export const IngestionJobSchema = z.object({
  ingestionId: z.string().trim().min(1),
  source: z.string().trim().min(1),
  fileName: z.string().trim().min(1),
  datasetType: z.enum([
    'job_demand',
    'training_capacity',
    'candidate_supply',
    'historical_demand',
    'districts',
    'sectors',
    'trades'
  ]),
  startedTimestamp: ISODateStringSchema,
  completedTimestamp: ISODateStringSchema.nullable().default(null),
  recordsProcessed: z.number().int().nonnegative(),
  recordsAccepted: z.number().int().nonnegative(),
  recordsRejected: z.number().int().nonnegative(),
  duplicatesSkipped: z.number().int().nonnegative().default(0),
  errorSummary: z.array(
    z.object({
      rowNumber: z.number().int().positive().optional(),
      code: z.string().trim().min(1),
      message: z.string().trim().min(1)
    })
  ).max(500),
  processingStatus: IngestionJobStatusSchema
});
