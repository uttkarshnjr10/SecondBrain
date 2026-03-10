import { redis } from '../../config/redis.js';
import { env } from '../../config/env.js';
import type { NotificationType } from '../../shared/types/index.js';
import type { RegisterDeviceInput, NotificationPrefsInput } from './notification.schema.js';
import { logger } from '../../shared/utils/logger.js';

const REDIS_PREFIX = 'notifications:';
const FCM_TOKENS_KEY = (userId: string) => `${REDIS_PREFIX}fcm:${userId}`;
const PREFS_KEY = (userId: string) => `${REDIS_PREFIX}prefs:${userId}`;

interface NotificationPayload {
  title: string;
  body: string;
  data?: Record<string, string>;
}

/**
 * Notification templates keyed by notification type.
 */
const TEMPLATES: Record<NotificationType, (data: Record<string, unknown>) => NotificationPayload> = {
  ESS_DANGER: (data) => ({
    title: '⚠️ ESS Alert',
    body: `Your emotional state score dropped to ${data.ess_score}. Consider taking a break.`,
    data: { type: 'ESS_DANGER', score: String(data.ess_score) }
  }),
  DAILY_REPORT_READY: (data) => ({
    title: '📊 Daily Report Ready',
    body: `Your discipline score today: ${data.discipline_score}/100. Tap to review.`,
    data: { type: 'DAILY_REPORT_READY', report_id: String(data.report_id ?? '') }
  }),
  GUARDIAN_BLOCK: (data) => ({
    title: '🛑 Trade Blocked',
    body: `Guardian blocked your trade: ${data.reason}`,
    data: { type: 'GUARDIAN_BLOCK', check: String(data.blocking_check ?? '') }
  }),
  PATTERN_DETECTED: (data) => ({
    title: '🔍 Pattern Detected',
    body: `New loss pattern found: ${data.description}`,
    data: { type: 'PATTERN_DETECTED' }
  }),
  BILLING_PAYMENT_SUCCESS: () => ({
    title: '✅ Payment Confirmed',
    body: 'Your subscription payment was successful.',
    data: { type: 'BILLING_PAYMENT_SUCCESS' }
  }),
  BILLING_PAYMENT_FAILED: () => ({
    title: '❌ Payment Failed',
    body: 'Your subscription payment failed. Please update your payment method.',
    data: { type: 'BILLING_PAYMENT_FAILED' }
  })
};

class NotificationService {
  /**
   * Register a device FCM token for a user.
   */
  async registerDevice(userId: string, input: RegisterDeviceInput): Promise<void> {
    await redis.sadd(FCM_TOKENS_KEY(userId), input.fcm_token);
  }

  /**
   * Remove a device FCM token.
   */
  async unregisterDevice(userId: string, fcmToken: string): Promise<void> {
    await redis.srem(FCM_TOKENS_KEY(userId), fcmToken);
  }

  /**
   * Get notification preferences for a user.
   */
  async getPreferences(userId: string): Promise<Record<string, boolean>> {
    const raw = await redis.get(PREFS_KEY(userId));
    if (!raw) {
      // Default preferences
      return {
        ess_danger_push: true,
        daily_report_push: true,
        guardian_block_push: true,
        daily_report_email: true
      };
    }
    return JSON.parse(raw) as Record<string, boolean>;
  }

  /**
   * Update notification preferences.
   */
  async updatePreferences(userId: string, prefs: NotificationPrefsInput): Promise<void> {
    const current = await this.getPreferences(userId);
    const updated = { ...current, ...prefs };
    await redis.set(PREFS_KEY(userId), JSON.stringify(updated));
  }

  /**
   * Send a push notification to a user via FCM.
   */
  async sendPush(userId: string, type: NotificationType, data: Record<string, unknown> = {}): Promise<void> {
    const prefs = await this.getPreferences(userId);

    // Check if the user has this notification type enabled
    const prefKey = this.getPrefKey(type, 'push');
    if (prefKey && !prefs[prefKey]) return;

    const tokens = await redis.smembers(FCM_TOKENS_KEY(userId));
    if (tokens.length === 0) return;

    const payload = TEMPLATES[type](data);

    // Graceful degradation: skip if FCM not configured
    if (!env.FCM_PROJECT_ID || !env.FCM_SERVICE_KEY) {
      logger.warn({ userId, type }, 'FCM not configured — skipping push notification');
      return;
    }

    const fcmUrl = `https://fcm.googleapis.com/v1/projects/${env.FCM_PROJECT_ID}/messages:send`;
    const staleTokens: string[] = [];

    for (const token of tokens) {
      try {
        const response = await fetch(fcmUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${env.FCM_SERVICE_KEY ?? ''}`
          },
          body: JSON.stringify({
            message: {
              token,
              notification: { title: payload.title, body: payload.body },
              data: payload.data
            }
          })
        });

        if (!response.ok) {
          const body = await response.text();
          // Token expired or invalid — remove it
          if (response.status === 404 || body.includes('UNREGISTERED')) {
            staleTokens.push(token);
          }
          logger.error({ userId, status: response.status, body }, 'FCM send failed');
        }
      } catch (err) {
        logger.error({ userId, err }, 'FCM network error');
      }
    }

    // Clean up stale tokens
    if (staleTokens.length > 0) {
      await redis.srem(FCM_TOKENS_KEY(userId), ...staleTokens);
    }
  }

  /**
   * Send a transactional email via Resend.
   */
  async sendEmail(
    userId: string,
    email: string,
    type: NotificationType,
    data: Record<string, unknown> = {}
  ): Promise<void> {
    const prefs = await this.getPreferences(userId);
    const prefKey = this.getPrefKey(type, 'email');
    if (prefKey && !prefs[prefKey]) return;

    const payload = TEMPLATES[type](data);
    const resendApiKey = env.RESEND_API_KEY;
    if (!resendApiKey) {
      logger.warn('RESEND_API_KEY not configured — skipping email');
      return;
    }

    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${resendApiKey}`
        },
        body: JSON.stringify({
          from: 'Second Brain <notifications@secondbrain.app>',
          to: [email],
          subject: payload.title,
          text: payload.body
        })
      });

      if (!response.ok) {
        const body = await response.text();
        logger.error({ userId, status: response.status, body }, 'Resend email failed');
      }
    } catch (err) {
      logger.error({ userId, err }, 'Resend network error');
    }
  }

  /**
   * Map a notification type to the preference key for a given channel.
   */
  private getPrefKey(type: NotificationType, channel: 'push' | 'email'): string | null {
    const map: Record<string, string> = {
      ESS_DANGER_push: 'ess_danger_push',
      DAILY_REPORT_READY_push: 'daily_report_push',
      GUARDIAN_BLOCK_push: 'guardian_block_push',
      DAILY_REPORT_READY_email: 'daily_report_email'
    };
    return map[`${type}_${channel}`] ?? null;
  }
}

export const notificationService = new NotificationService();
