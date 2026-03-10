import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { strategyService } from './strategy.service.js';
import {
  createStrategySchema,
  updateStrategySchema,
  parseStrategySchema,
  listStrategiesQuerySchema,
  type CreateStrategyInput,
  type UpdateStrategyInput,
  type ParseStrategyInput,
  type ListStrategiesQuery
} from './strategy.schema.js';
import { authenticate } from '../../shared/middleware/authenticate.js';

/**
 * Strategy routes.
 * All routes are prefixed with /api/v1/strategies
 */
export const strategyRoutes = async (app: FastifyInstance): Promise<void> => {
  /**
   * Create a new strategy
   * POST /api/v1/strategies
   */
  app.post(
    '/',
    {
      preHandler: authenticate,
      schema: {
        body: createStrategySchema
      }
    },
    async (request, reply) => {
      const body = request.body as CreateStrategyInput;
      const strategy = await strategyService.createStrategy(request.user.id, body);
      return reply.status(201).send(strategy);
    }
  );

  /**
   * Get all strategies for the authenticated user
   * GET /api/v1/strategies
   */
  app.get(
    '/',
    {
      preHandler: authenticate,
      schema: {
        querystring: listStrategiesQuerySchema
      }
    },
    async (
      request,
      reply
    ) => {
      const { include_all } = request.query as ListStrategiesQuery;
      const strategies = await strategyService.getStrategies(
        request.user.id,
        !include_all // activeOnly = !include_all
      );
      return reply.send(strategies);
    }
  );

  /**
   * Get active strategy
   * GET /api/v1/strategies/active
   */
  app.get(
    '/active',
    {
      preHandler: authenticate
    },
    async (request, reply) => {
      const strategy = await strategyService.getActiveStrategy(request.user.id);
      
      if (!strategy) {
        return reply.status(404).send({
          error: 'No active strategy found. Create one to get started.'
        });
      }

      return reply.send(strategy);
    }
  );

  /**
   * Parse strategy text (dry run, no save)
   * POST /api/v1/strategies/parse
   */
  app.post(
    '/parse',
    {
      preHandler: authenticate,
      schema: {
        body: parseStrategySchema
      }
    },
    async (request, reply) => {
      const body = request.body as ParseStrategyInput;
      const result = await strategyService.parseStrategyDryRun(body, request.user.id);
      return reply.send(result);
    }
  );

  /**
   * Update an existing strategy
   * PATCH /api/v1/strategies/:id
   */
  app.patch(
    '/:id',
    {
      preHandler: authenticate,
      schema: {
        params: z.object({ id: z.string().uuid() }),
        body: updateStrategySchema
      }
    },
    async (
      request,
      reply
    ) => {
      const params = request.params as { id: string };
      const body = request.body as UpdateStrategyInput;
      const strategy = await strategyService.updateStrategy(
        params.id,
        request.user.id,
        body
      );
      return reply.send(strategy);
    }
  );

  /**
   * Activate a strategy
   * POST /api/v1/strategies/:id/activate
   */
  app.post(
    '/:id/activate',
    {
      preHandler: authenticate,
      schema: {
        params: z.object({ id: z.string().uuid() })
      }
    },
    async (
      request,
      reply
    ) => {
      const params = request.params as { id: string };
      const strategy = await strategyService.activateStrategy(
        params.id,
        request.user.id
      );
      return reply.send(strategy);
    }
  );
};
