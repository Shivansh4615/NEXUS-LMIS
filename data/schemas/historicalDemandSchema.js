import { z } from './zod.js';
import {
  DataQualityStatusSchema,
  ISODateStringSchema,
  ReportingPeriodSchema,
  SourceTypeSchema
} from './common.js';

/**
 * Monthly district-sector-trade historical snapshot linking demand, training capacity,
 * and separated candidate supply metrics for later time-series forecasting.
 */
export const HistoricalDemandSchema = z.object({
  snapshotId: z.string().trim().min(1),
  reportingPeriod: ReportingPeriodSchema,
  state: z.string().trim().min(1),
  districtId: z.string().trim().min(1),
  sectorId: z.string().trim().min(1),
  tradeId: z.string().trim().min(1),
  jobVacanciesCount: z.number().int().nonnegative(),
  trainingSeatsCount: z.number().int().nonnegative(),
  enrolledCandidatesCount: z.number().int().nonnegative(),
  certifiedCandidatesCount: z.number().int().nonnegative(),
  availableJobSeekersCount: z.number().int().nonnegative(),
  employedWorkersCount: z.number().int().nonnegative(),
  source: z.string().trim().min(1),
  sourceType: SourceTypeSchema,
  collectionDate: ISODateStringSchema,
  dataQualityStatus: DataQualityStatusSchema.default('valid'),
  isSynthetic: z.boolean()
});
