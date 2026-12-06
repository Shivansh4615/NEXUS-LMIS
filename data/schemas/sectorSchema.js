import { z } from './zod.js';
import { VerificationStatusSchema } from './common.js';

export const SectorSchema = z.object({
  sectorId: z.string().trim().min(1),
  name: z.string().trim().min(1),
  description: z.string().trim().min(1),
  parentSectorId: z.string().trim().min(1).nullable().default(null),
  source: z.string().trim().min(1),
  verificationStatus: VerificationStatusSchema.default('unverified')
});
