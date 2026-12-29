import { z } from './zod.js';
import { VerificationStatusSchema } from './common.js';

export const TradeSchema = z.object({
  tradeId: z.string().trim().min(1),
  tradeName: z.string().trim().min(1),
  sectorId: z.string().trim().min(1),
  relatedSkills: z.array(z.string().trim().min(1).max(120)).min(1).max(50),
  ncoCode: z.string().trim().min(1).nullable().default(null),
  ncoVerified: z.boolean().default(false),
  nsqfLevel: z.number().int().min(1).max(10).nullable().default(null),
  nsqfVerified: z.boolean().default(false),
  source: z.string().trim().min(1),
  verificationStatus: VerificationStatusSchema.default('unverified')
});
