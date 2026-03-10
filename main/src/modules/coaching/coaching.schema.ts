import { z } from 'zod';

/**
 * Zod schemas for coaching endpoints.
 */

export const acknowledgeSchema = z.object({
  action_taken: z.enum(['ignored', 'heeded', 'overridden'])
});

export type AcknowledgeInput = z.infer<typeof acknowledgeSchema>;

export const sessionQuerySchema = z.object({
  session_id: z.string().uuid()
});

export type SessionQuery = z.infer<typeof sessionQuerySchema>;

export const triggerSchema = z.object({
  session_id: z.string().uuid(),
  trigger: z.enum([
    'EARLY_EXIT_WARNING',
    'LATE_ENTRY_WARNING',
    'STOP_LOSS_MODIFICATION_WARNING',
    'FREQUENCY_SPIKE_WARNING',
    'POST_LOSS_RUSH_WARNING',
    'ESS_DROP_WARNING',
    'PERSONAL_BEST_ACHIEVED'
  ]),
  context_data: z.record(z.union([z.string(), z.number()]))
});

export type TriggerInput = z.infer<typeof triggerSchema>;
