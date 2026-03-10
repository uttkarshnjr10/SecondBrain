import type { FastifyInstance } from 'fastify';
import { guardianService } from './guardian.service.js';
import { evaluateTradeSchema, type EvaluateTradeInput } from './guardian.schema.js';
import { authenticate } from '../../shared/middleware/authenticate.js';

/**
 * Guardian routes.
 * All routes are prefixed with /api/v1/guardian
 */
export const guardianRoutes = async (app: FastifyInstance): Promise<void> => {
  /**
   * Evaluate a trade request — the core endpoint.
   * Must respond in < 50ms.
   * POST /api/v1/guardian/evaluate
   */
  app.post(
    '/evaluate',
    {
      preHandler: authenticate,
      schema: {
        body: evaluateTradeSchema
      }
    },
    async (request, reply) => {
      const body = request.body as EvaluateTradeInput;
      const decision = await guardianService.evaluate(request.user.id, body);
      return reply.send(decision);
    }
  );

  /**
   * Get current session state + today's stats.
   * GET /api/v1/guardian/session
   */
  app.get(
    '/session',
    {
      preHandler: authenticate
    },
    async (request, reply) => {
      const session = await guardianService.getSession(request.user.id);

      if (!session) {
        return reply.status(404).send({
          error: 'No active trading session.'
        });
      }

      return reply.send(session);
    }
  );

  /**
   * Start a new trading session.
   * Caches strategy in Redis and locks it.
   * POST /api/v1/guardian/session/start
   */
  app.post(
    '/session/start',
    {
      preHandler: authenticate
    },
    async (request, reply) => {
      const result = await guardianService.startSession(request.user.id);
      return reply.status(201).send(result);
    }
  );

  /**
   * End the current trading session.
   * Clears Redis session data and unlocks strategy.
   * POST /api/v1/guardian/session/end
   */
  app.post(
    '/session/end',
    {
      preHandler: authenticate
    },
    async (request, reply) => {
      const result = await guardianService.endSession(request.user.id);
      return reply.send(result);
    }
  );
};
