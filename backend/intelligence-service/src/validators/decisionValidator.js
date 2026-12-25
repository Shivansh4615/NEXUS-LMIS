import { z } from 'zod';

const PERIOD_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;
const SAFE_ID_REGEX = /^[A-Za-z0-9_-]{2,64}$/;

const baseDecisionQuery = {
  stateId: z.string().trim().regex(SAFE_ID_REGEX, 'Invalid stateId format').optional(),
  districtId: z.string().trim().regex(SAFE_ID_REGEX, 'Invalid districtId format').optional(),
  sectorId: z.string().trim().regex(SAFE_ID_REGEX, 'Invalid sectorId format').optional(),
  tradeId: z.string().trim().regex(SAFE_ID_REGEX, 'Invalid tradeId format').optional(),
  fromPeriod: z.string().trim().regex(PERIOD_REGEX, 'fromPeriod must use YYYY-MM format').optional(),
  toPeriod: z.string().trim().regex(PERIOD_REGEX, 'toPeriod must use YYYY-MM format').optional(),
  horizonMonths: z.coerce
    .number()
    .int()
    .refine((v) => v === 3 || v === 6, { message: 'horizonMonths must be 3 or 6' })
    .default(3),
  includeSynthetic: z
    .enum(['true', 'false'])
    .optional()
    .default('true')
    .transform((v) => v === 'true'),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(180).default(25)
};

function refinePeriodRange(val) {
  return !val.fromPeriod || !val.toPeriod || val.fromPeriod <= val.toPeriod;
}

export const forecastQuerySchema = z
  .object(baseDecisionQuery)
  .refine(refinePeriodRange, {
    message: 'fromPeriod must be less than or equal to toPeriod',
    path: ['toPeriod']
  });

export const gapQuerySchema = z
  .object({
    ...baseDecisionQuery,
    basis: z.enum(['observed', 'forecast']).default('observed'),
    sortBy: z
      .enum(['prioritizationScore', 'absoluteGap', 'relativeGapPct', 'demandGrowthPct'])
      .default('prioritizationScore'),
    classification: z
      .enum([
        'severe_shortage',
        'moderate_shortage',
        'mild_shortage',
        'balanced',
        'mild_oversupply',
        'oversupply',
        'insufficient_data'
      ])
      .optional()
  })
  .refine(refinePeriodRange, {
    message: 'fromPeriod must be less than or equal to toPeriod',
    path: ['toPeriod']
  });

export const alertQuerySchema = z
  .object({
    ...baseDecisionQuery,
    severity: z.enum(['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'INFO']).optional(),
    alertType: z
      .enum([
        'SKILL_SHORTAGE',
        'SKILL_OVERSUPPLY',
        'RAPID_DEMAND_GROWTH',
        'TRAINING_CAPACITY_GAP',
        'STALE_DATA',
        'FORECAST_UNCERTAINTY',
        'INSUFFICIENT_DATA'
      ])
      .optional()
  })
  .refine(refinePeriodRange, {
    message: 'fromPeriod must be less than or equal to toPeriod',
    path: ['toPeriod']
  });

export const recommendationQuerySchema = z
  .object({
    ...baseDecisionQuery,
    priority: z.enum(['CRITICAL', 'HIGH', 'MEDIUM', 'LOW']).optional(),
    proposedAction: z
      .enum([
        'EXPAND_TRAINING_CAPACITY',
        'REVIEW_CAPACITY_UTILIZATION',
        'REVIEW_POTENTIAL_OVERSUPPLY',
        'PRIORITIZE_EMERGING_TRADE',
        'MONITOR_EMERGING_DEMAND',
        'IMPROVE_DATA_COLLECTION'
      ])
      .optional()
  })
  .refine(refinePeriodRange, {
    message: 'fromPeriod must be less than or equal to toPeriod',
    path: ['toPeriod']
  });
