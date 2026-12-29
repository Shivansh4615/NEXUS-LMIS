import { z } from './zod.js';
import {
  DataQualityStatusSchema,
  ISODateStringSchema,
  SourceTypeSchema
} from './common.js';

export const SalaryRangeSchema = z
  .object({
    minMonthlyInr: z.number().nonnegative(),
    maxMonthlyInr: z.number().nonnegative(),
    currency: z.string().trim().default('INR')
  })
  .refine((range) => range.maxMonthlyInr >= range.minMonthlyInr, {
    message: 'maxMonthlyInr must be greater than or equal to minMonthlyInr'
  });

export const JobDemandSchema = z
  .object({
    jobRecordId: z.string().trim().min(1),
    employerId: z.string().trim().min(1).nullable().default(null),
    jobTitle: z.string().trim().min(1),
    sectorId: z.string().trim().min(1),
    tradeId: z.string().trim().min(1),
    requiredSkills: z.array(z.string().trim().min(1).max(120)).min(1).max(50),
    districtId: z.string().trim().min(1),
    state: z.string().trim().min(1),
    vacancyCount: z.number().int().nonnegative(),
    experienceRequirement: z.string().trim().min(1),
    salaryRange: SalaryRangeSchema.nullable().default(null),
    employmentType: z.enum(['full_time', 'part_time', 'apprenticeship', 'contract', 'seasonal']),
    postingDate: ISODateStringSchema,
    expiryDate: ISODateStringSchema.nullable().default(null),
    source: z.string().trim().min(1),
    sourceType: SourceTypeSchema,
    collectionDate: ISODateStringSchema,
    dataQualityStatus: DataQualityStatusSchema.default('valid'),
    isSynthetic: z.boolean()
  })
  .refine(
    (doc) => !doc.expiryDate || Date.parse(doc.expiryDate) >= Date.parse(doc.postingDate),
    { message: 'expiryDate must be on or after postingDate', path: ['expiryDate'] }
  );
