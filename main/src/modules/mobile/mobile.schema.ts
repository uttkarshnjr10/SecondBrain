import { z } from 'zod';

/**
 * Zod schemas for Mobile API endpoints.
 * Mobile endpoints are read-only — no mutations.
 */

export const mobileReportQuerySchema = z.object({
  days: z.coerce.number().int().min(1).max(90).optional().default(7)
});

export const mobilePatternQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).optional().default(10)
});

export type MobileReportQuery = z.infer<typeof mobileReportQuerySchema>;
export type MobilePatternQuery = z.infer<typeof mobilePatternQuerySchema>;
