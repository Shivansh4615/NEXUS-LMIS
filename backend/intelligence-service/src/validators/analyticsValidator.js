import { z } from 'zod';

const PERIOD_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;
const SAFE_ID_REGEX = /^[A-Za-z0-9_-]{2,64}$/;

export const analyticsFilterQuerySchema = z
  .object({
    stateId: z.string().trim().regex(SAFE_ID_REGEX, 'Invalid stateId format').optional(),
    districtId: z.string().trim().regex(SAFE_ID_REGEX, 'Invalid districtId format').optional(),
    sectorId: z.string().trim().regex(SAFE_ID_REGEX, 'Invalid sectorId format').optional(),
    tradeId: z.string().trim().regex(SAFE_ID_REGEX, 'Invalid tradeId format').optional(),
    fromPeriod: z
      .string()
      .trim()
      .regex(PERIOD_REGEX, 'fromPeriod must use YYYY-MM format')
      .optional(),
    toPeriod: z
      .string()
      .trim()
      .regex(PERIOD_REGEX, 'toPeriod must use YYYY-MM format')
      .optional(),
    includeSynthetic: z
      .enum(['true', 'false'])
      .optional()
      .default('true')
      .transform((v) => v === 'true'),
    page: z.coerce.number().int().min(1).max(1000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(25)
  })
  .refine(
    (val) => !val.fromPeriod || !val.toPeriod || val.fromPeriod <= val.toPeriod,
    { message: 'fromPeriod must be less than or equal to toPeriod', path: ['toPeriod'] }
  );

export const stateIdParamSchema = z.object({
  stateId: z.string().trim().regex(SAFE_ID_REGEX, 'Invalid stateId format')
});

export const districtIdParamSchema = z.object({
  districtId: z.string().trim().regex(SAFE_ID_REGEX, 'Invalid districtId format')
});

export const sectorIdParamSchema = z.object({
  sectorId: z.string().trim().regex(SAFE_ID_REGEX, 'Invalid sectorId format')
});

export const tradeIdParamSchema = z.object({
  tradeId: z.string().trim().regex(SAFE_ID_REGEX, 'Invalid tradeId format')
});
