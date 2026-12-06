import { z } from './zod.js';
import {
  ISODateStringSchema,
  SourceTypeSchema,
  VerificationStatusSchema
} from './common.js';

export const DataSourceMetadataSchema = z.object({
  sourceId: z.string().trim().min(1),
  sourceName: z.string().trim().min(1),
  officialUrl: z.string().trim().url().nullable().default(null),
  sourceType: SourceTypeSchema,
  licence: z.string().trim().min(1),
  retrievalTimestamp: ISODateStringSchema,
  reportingPeriod: z.string().trim().min(1),
  geographicCoverage: z.string().trim().min(1),
  dataFormat: z.enum(['csv', 'json', 'xlsx', 'pdf', 'api_json']),
  verificationStatus: VerificationStatusSchema,
  isSynthetic: z.boolean()
});
