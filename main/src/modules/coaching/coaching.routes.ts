import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { coachingService } from './coaching.service.js';
import {
  acknowledgeSchema,
  sessionQuerySchema,
  triggerSchema,
  type AcknowledgeInput,
  type SessionQuery,
  type TriggerInput
} from './coaching.schema.js';
import { authenticate } from '../../shared/middleware/authenticate.js';
import type { CoachingTriggerType } from '../../shared/types/index.js';

/**
 * Coaching routes.
 * All routes prefixed with /api/v1/coaching
 */
export const coachingRoutes = async (app: FastifyInstance): Promise<void> => {
  /**
   * Trigger a coaching evaluation.
   * POST /api/v1/coaching/trigger
   */
  app.post(
    '/trigger',
    {
      preHandler: authenticate,
      schema: { body: triggerSchema }
    },
    async (request, reply) => {
      const body = request.body as TriggerInput;
      const result = await coachingService.evaluateTrigger(
        request.user.id,
        body.session_id,
        body.trigger as CoachingTriggerType,
        body.context_data
      );

      if (!result) {
        return reply.status(204).send();
      }

      return reply.status(201).send({
        id: result.id,
        trigger_type: result.trigger_type,
        message: result.message,
        shown_at: result.shown_at.toISOString()
      });
    }
  );

  /**
   * Get coaching messages for a session.
   * GET /api/v1/coaching/session/:session_id
   */
  app.get(
    '/session/:session_id',
    {
      preHandler: authenticate,
      schema: { params: sessionQuerySchema }
    },
    async (request, reply) => {
      const { session_id } = request.params as SessionQuery;
      const messages = await coachingService.getSessionMessages(request.user.id, session_id);
      return reply.send(messages);
    }
  );

  /**
   * Acknowledge a coaching message.
   * PATCH /api/v1/coaching/:id/acknowledge
   */
  app.patch(
    '/:id/acknowledge',
    {
      preHandler: authenticate,
      schema: {
        params: z.object({ id: z.string().uuid() }),
        body: acknowledgeSchema
      }
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = request.body as AcknowledgeInput;
      await coachingService.acknowledge(id, request.user.id, body.action_taken);
      return reply.status(204).send();
    }
  );

  /**
   * Get coaching effectiveness summary.
   * GET /api/v1/coaching/effectiveness
   */
  app.get(
    '/effectiveness',
    {
      preHandler: authenticate
    },
    async (request, reply) => {
      const summary = await coachingService.getEffectivenessSummary(request.user.id, 30);
      return reply.send(summary);
    }
  );
};
