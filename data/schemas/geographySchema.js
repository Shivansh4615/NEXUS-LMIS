import { z } from './zod.js';
import { VerificationStatusSchema } from './common.js';

export const GeographySchema = z.object({
  country: z.string().trim().min(1).default('India'),
  countryCode: z.string().trim().min(2).max(3).default('IN'),
  state: z.string().trim().min(1),
  stateId: z.string().trim().min(1),
  district: z.string().trim().min(1),
  districtId: z
    .string()
    .trim()
    .regex(/^[A-Z]{2}-[A-Z0-9-]+$/, 'districtId must follow canonical format e.g. PB-LDH'),
  parentStateCode: z.string().trim().min(1),
  lgdCode: z.string().trim().min(1).nullable().default(null),
  lgdVerified: z.boolean().default(false),
  verificationStatus: VerificationStatusSchema.default('unverified')
});
