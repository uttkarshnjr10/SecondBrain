import { z } from 'zod';

/**
 * Angel One connect request schema.
 * Password and TOTP are validated but NEVER logged.
 */
export const angelOneConnectSchema = z.object({
  client_code: z
    .string({ required_error: 'Client code is required' })
    .min(1, 'Client code is required')
    .max(20, 'Client code too long')
    .trim(),
  password: z
    .string({ required_error: 'Password is required' })
    .min(1, 'Password is required')
    .max(128, 'Password too long'),
  totp: z
    .string({ required_error: 'TOTP is required' })
    .length(6, 'TOTP must be exactly 6 digits')
    .regex(/^\d{6}$/, 'TOTP must be 6 digits')
});

export type AngelOneConnectInput = z.infer<typeof angelOneConnectSchema>;
