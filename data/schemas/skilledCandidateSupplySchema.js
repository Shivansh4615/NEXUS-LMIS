import { z } from './zod.js';
import {
  DataQualityStatusSchema,
  ISODateStringSchema,
  ReportingPeriodSchema,
  SourceTypeSchema
} from './common.js';

export const CertificationStatusSchema = z.enum([
  'certified',
  'in_training',
  'assessment_pending',
  'uncertified'
]);

export const AvailabilityStatusSchema = z.enum([
  'actively_seeking',
  'available_for_placement',
  'employed',
  'inactive'
]);

/**
 * Aggregated skilled-candidate supply record.
 * Strictly separates certified candidates, training graduates, available job seekers,
 * actively seeking candidates, and employed workers (no PII stored).
 */
export const SkilledCandidateSupplySchema = z.object({
  recordId: z.string().trim().min(1),
  districtId: z.string().trim().min(1),
  state: z.string().trim().min(1),
  sectorId: z.string().trim().min(1),
  tradeId: z.string().trim().min(1),
  qualification: z.string().trim().min(1),
  certificationStatus: CertificationStatusSchema,
  availabilityStatus: AvailabilityStatusSchema,
  certifiedCandidatesCount: z.number().int().nonnegative(),
  trainingGraduatesCount: z.number().int().nonnegative(),
  availableJobSeekersCount: z.number().int().nonnegative(),
  activelySeekingCount: z.number().int().nonnegative(),
  employedWorkersCount: z.number().int().nonnegative(),
  reportingPeriod: ReportingPeriodSchema,
  source: z.string().trim().min(1),
  sourceType: SourceTypeSchema,
  collectionDate: ISODateStringSchema,
  dataQualityStatus: DataQualityStatusSchema.default('valid'),
  isSynthetic: z.boolean()
});
