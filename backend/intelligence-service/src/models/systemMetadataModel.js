import { z } from 'zod';

/**
 * Schema for system_metadata MongoDB documents used by forecasting/gap runs.
 */
export const SystemMetadataSchema = z.object({
  key: z.string().min(1),
  value: z.string(),
  updatedAt: z.date().default(() => new Date())
});
