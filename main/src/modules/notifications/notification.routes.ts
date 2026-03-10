import type { FastifyInstance } from 'fastify';
import { notificationService } from './notification.service.js';
import {
  registerDeviceSchema,
  notificationPrefsSchema,
  type RegisterDeviceInput,
  type NotificationPrefsInput
} from './notification.schema.js';
import { authenticate } from '../../shared/middleware/authenticate.js';

/**
 * Notification routes.
 * Prefixed with /api/v1/notifications
 */
export const notificationRoutes = async (app: FastifyInstance): Promise<void> => {
  /**
   * Register an FCM device token.
   * POST /api/v1/notifications/devices
   */
  app.post(
    '/devices',
    {
      preHandler: authenticate,
      schema: { body: registerDeviceSchema }
    },
    async (request, reply) => {
      const body = request.body as RegisterDeviceInput;
      await notificationService.registerDevice(request.user.id, body);
      return reply.status(201).send({ message: 'Device registered' });
    }
  );

  /**
   * Unregister an FCM device token.
   * DELETE /api/v1/notifications/devices
   */
  app.delete(
    '/devices',
    {
      preHandler: authenticate,
      schema: { body: registerDeviceSchema }
    },
    async (request, reply) => {
      const body = request.body as RegisterDeviceInput;
      await notificationService.unregisterDevice(request.user.id, body.fcm_token);
      return reply.send({ message: 'Device unregistered' });
    }
  );

  /**
   * Get notification preferences.
   * GET /api/v1/notifications/preferences
   */
  app.get(
    '/preferences',
    { preHandler: authenticate },
    async (request, reply) => {
      const prefs = await notificationService.getPreferences(request.user.id);
      return reply.send(prefs);
    }
  );

  /**
   * Update notification preferences.
   * PATCH /api/v1/notifications/preferences
   */
  app.patch(
    '/preferences',
    {
      preHandler: authenticate,
      schema: { body: notificationPrefsSchema }
    },
    async (request, reply) => {
      const body = request.body as NotificationPrefsInput;
      await notificationService.updatePreferences(request.user.id, body);
      return reply.send({ message: 'Preferences updated' });
    }
  );
};
