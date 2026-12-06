import { z } from './zod.js';

export const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2}))?$/;
export const REPORTING_PERIOD_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;

export const ISODateStringSchema = z
  .string()
  .trim()
  .refine((val) => ISO_DATE_REGEX.test(val) && !Number.isNaN(Date.parse(val)), {
    message: 'Must be a valid ISO-8601 date string (YYYY-MM-DD or full timestamp)'
  });

export const ReportingPeriodSchema = z
  .string()
  .trim()
  .regex(REPORTING_PERIOD_REGEX, 'Reporting period must follow YYYY-MM format (e.g., 2025-03)');

export const SourceTypeSchema = z.enum([
  'official_api',
  'official_download',
  'official_report',
  'synthetic_demo'
]);

export const VerificationStatusSchema = z.enum(['verified', 'unverified', 'provisional']);

export const DataQualityStatusSchema = z.enum(['valid', 'warning', 'rejected']);

export const ProvenanceSchema = z.object({
  source: z.string().trim().min(1),
  sourceType: SourceTypeSchema,
  collectionDate: ISODateStringSchema,
  dataQualityStatus: DataQualityStatusSchema.default('valid'),
  isSynthetic: z.boolean()
});
