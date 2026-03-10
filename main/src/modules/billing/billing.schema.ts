import { z } from 'zod';

/**
 * Zod schemas for Billing endpoints.
 */

export const createSubscriptionSchema = z.object({
  plan: z.enum(['pro', 'team'], { required_error: 'Plan is required' }),
  provider: z.enum(['razorpay', 'stripe'], { required_error: 'Billing provider is required' })
});

export const cancelSubscriptionSchema = z.object({
  reason: z.string().max(500).optional()
});

export type CreateSubscriptionInput = z.infer<typeof createSubscriptionSchema>;
export type CancelSubscriptionInput = z.infer<typeof cancelSubscriptionSchema>;
