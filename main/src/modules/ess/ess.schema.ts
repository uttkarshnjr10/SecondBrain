import { z } from 'zod';

/**
 * Zod schemas for ESS endpoints.
 */

export const getEssSchema = z.object({
  session_id: z.string().uuid()
});

export const essHistoryQuerySchema = z.object({
  session_id: z.string().uuid(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional()
});

export type GetEssInput = z.infer<typeof getEssSchema>;
export type EssHistoryQuery = z.infer<typeof essHistoryQuerySchema>;
