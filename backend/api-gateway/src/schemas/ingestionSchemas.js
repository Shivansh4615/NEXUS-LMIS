import { z } from 'zod';

const SAFE_FILE_REF_REGEX = /^(?!.*(?:^|[\\/])\.\.(?:[\\/]|$))(?!\/)(?!\\)(?![A-Za-z]:)(?!.*\0)[A-Za-z0-9_./:-]+$/;

export const APPROVED_DATASET_TYPES = Object.freeze([
  'job_demand',
  'training_capacity',
  'candidate_supply',
  'historical_demand'
]);

export const ingestionRequestBodySchema = z
  .object({
    datasetType: z.enum(APPROVED_DATASET_TYPES),
    fileReference: z
      .string({ required_error: 'fileReference is required' })
      .trim()
      .min(3, 'fileReference must be non-empty')
      .max(255, 'fileReference must not exceed 255 characters')
      .refine((val) => SAFE_FILE_REF_REGEX.test(val) && !val.includes('\\'), {
        message: 'fileReference contains unsafe path characters or traversal segments'
      })
      .refine(
        (val) =>
          val.startsWith('pilot:') ||
          ((val.startsWith('sample/') || val.startsWith('processed/') || val.startsWith('raw/')) &&
            val.endsWith('.csv')),
        {
          message:
            'fileReference must use pilot:<dataset> alias or relative .csv path inside sample/, processed/, or raw/'
        }
      ),
    sourceId: z.string().trim().min(1).max(128).default('manual-api-trigger'),
    isSynthetic: z.boolean().default(true),
    correlationId: z.string().trim().min(4).max(128).optional(),
    provenance: z
      .object({
        source: z.string().trim().min(1).max(200).optional(),
        sourceType: z
          .enum(['official_api', 'official_download', 'official_report', 'synthetic_demo'])
          .optional(),
        reportingPeriod: z.string().trim().min(1).max(64).optional(),
        geographicCoverage: z.string().trim().min(1).max(200).optional()
      })
      .strict()
      .optional()
  })
  .strict();

export const eventIdParamsSchema = z.object({
  eventId: z.string().trim().min(8).max(128)
});
