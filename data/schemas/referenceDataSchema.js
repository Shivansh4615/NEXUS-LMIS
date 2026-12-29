import { z } from './zod.js';
import { ISODateStringSchema, VerificationStatusSchema } from './common.js';

export const GeographyReferenceSchema = z.object({
  referenceId: z.string().trim().min(1),
  districtId: z.string().trim().min(1),
  stateId: z.string().trim().min(1),
  canonicalCountry: z.string().trim().min(1).default('India'),
  canonicalState: z.string().trim().min(1),
  canonicalDistrict: z.string().trim().min(1),
  aliases: z.array(z.string().trim().min(1).max(120)).max(50).default([]),
  lgdCode: z.string().trim().min(1).nullable().default(null),
  lgdVerified: z.boolean().default(false),
  source: z.string().trim().min(1),
  retrievalDate: ISODateStringSchema,
  version: z.string().trim().min(1),
  verificationStatus: VerificationStatusSchema.default('unverified')
});

export const SectorReferenceSchema = z.object({
  referenceId: z.string().trim().min(1),
  sectorId: z.string().trim().min(1),
  canonicalName: z.string().trim().min(1),
  aliases: z.array(z.string().trim().min(1).max(120)).max(50).default([]),
  parentSectorId: z.string().trim().min(1).nullable().default(null),
  source: z.string().trim().min(1),
  retrievalDate: ISODateStringSchema,
  version: z.string().trim().min(1),
  verificationStatus: VerificationStatusSchema.default('unverified')
});

export const TradeReferenceSchema = z.object({
  referenceId: z.string().trim().min(1),
  tradeId: z.string().trim().min(1),
  sectorId: z.string().trim().min(1),
  canonicalTradeName: z.string().trim().min(1),
  occupationName: z.string().trim().min(1).nullable().default(null),
  aliases: z.array(z.string().trim().min(1).max(120)).max(50).default([]),
  ncoCode: z.string().trim().min(1).nullable().default(null),
  ncoVerified: z.boolean().default(false),
  nsqfLevel: z.number().int().min(1).max(10).nullable().default(null),
  nsqfVerified: z.boolean().default(false),
  source: z.string().trim().min(1),
  retrievalDate: ISODateStringSchema,
  version: z.string().trim().min(1),
  verificationStatus: VerificationStatusSchema.default('unverified')
});
