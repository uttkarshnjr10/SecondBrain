import { z } from 'zod';

/**
 * Zod schemas for Team / Desk Mode endpoints.
 */

export const createTeamSchema = z.object({
  name: z
    .string({ required_error: 'Team name is required' })
    .min(2, 'Team name must be at least 2 characters')
    .max(100, 'Team name too long')
    .trim()
});

export const joinTeamSchema = z.object({
  invite_code: z
    .string({ required_error: 'Invite code is required' })
    .min(1, 'Invite code cannot be empty')
    .max(32, 'Invite code too long')
    .trim()
});

export const updateMemberSchema = z.object({
  can_view_trades: z.boolean().optional(),
  can_view_ess: z.boolean().optional()
});

export type CreateTeamInput = z.infer<typeof createTeamSchema>;
export type JoinTeamInput = z.infer<typeof joinTeamSchema>;
export type UpdateMemberInput = z.infer<typeof updateMemberSchema>;
