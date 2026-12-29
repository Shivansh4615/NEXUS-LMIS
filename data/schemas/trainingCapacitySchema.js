import { z } from './zod.js';
import {
  DataQualityStatusSchema,
  ISODateStringSchema,
  ReportingPeriodSchema,
  SourceTypeSchema
} from './common.js';

export const TrainingCentreSchema = z.object({
  trainingCentreId: z.string().trim().min(1),
  centreName: z.string().trim().min(1),
  centreType: z.enum(['govt_iti', 'private_iti', 'pmkvy_centre', 'ssc_partner', 'demo_centre']),
  districtId: z.string().trim().min(1),
  state: z.string().trim().min(1),
  sectorIds: z.array(z.string().trim().min(1).max(60)).min(1).max(30),
  source: z.string().trim().min(1),
  sourceType: SourceTypeSchema,
  isSynthetic: z.boolean()
});

export const TrainingCapacitySchema = z.object({
  capacityRecordId: z.string().trim().min(1),
  trainingCentreId: z.string().trim().min(1),
  centreName: z.string().trim().min(1),
  districtId: z.string().trim().min(1),
  state: z.string().trim().min(1),
  sectorId: z.string().trim().min(1),
  tradeId: z.string().trim().min(1),
  availableSeats: z.number().int().nonnegative(),
  enrolledCandidates: z.number().int().nonnegative(),
  completedCandidates: z.number().int().nonnegative(),
  placementCount: z.number().int().nonnegative(),
  reportingPeriod: ReportingPeriodSchema,
  source: z.string().trim().min(1),
  sourceType: SourceTypeSchema,
  collectionDate: ISODateStringSchema,
  dataQualityStatus: DataQualityStatusSchema.default('valid'),
  isSynthetic: z.boolean()
});
