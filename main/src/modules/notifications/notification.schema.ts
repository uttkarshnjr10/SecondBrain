import { z } from 'zod';

/**
 * Zod schemas for Push Notification endpoints.
 */

export const registerDeviceSchema = z.object({
  fcm_token: z
    .string({ required_error: 'FCM token is required' })
    .min(10, 'Invalid FCM token')
    .max(512, 'FCM token too long')
    .trim(),
  device_name: z
    .string()
    .max(100)
    .optional()
});

export const notificationPrefsSchema = z.object({
  ess_danger_push: z.boolean().optional(),
  daily_report_push: z.boolean().optional(),
  guardian_block_push: z.boolean().optional(),
  daily_report_email: z.boolean().optional()
});

export type RegisterDeviceInput = z.infer<typeof registerDeviceSchema>;
export type NotificationPrefsInput = z.infer<typeof notificationPrefsSchema>;
