import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { tradeService } from './trade.service.js';
import {
  logTradeSchema,
  listTradesQuerySchema,
  type LogTradeInput,
  type ListTradesQuery
} from './trade.schema.js';
import { authenticate } from '../../shared/middleware/authenticate.js';

/**
 * Trade routes.
 * All routes are prefixed with /api/v1/trades
 */
export const tradeRoutes = async (app: FastifyInstance): Promise<void> => {
  /**
   * Log a completed trade.
   * POST /api/v1/trades
   */
  app.post(
    '/',
    {
      preHandler: authenticate,
      schema: { body: logTradeSchema }
    },
    async (request, reply) => {
      const body = request.body as LogTradeInput;
      const trade = await tradeService.logTrade(request.user.id, body);
      return reply.status(201).send(trade);
    }
  );

  /**
   * Get paginated trade history.
   * GET /api/v1/trades
   */
  app.get(
    '/',
    {
      preHandler: authenticate,
      schema: { querystring: listTradesQuerySchema }
    },
    async (request, reply) => {
      const query = request.query as ListTradesQuery;
      const result = await tradeService.getTrades(request.user.id, query);
      return reply.send(result);
    }
  );

  /**
   * Get a single trade with rule_checks joined.
   * GET /api/v1/trades/:id
   */
  app.get(
    '/:id',
    {
      preHandler: authenticate,
      schema: {
        params: z.object({ id: z.string().uuid() })
      }
    },
    async (request, reply) => {
      const params = request.params as { id: string };
      const result = await tradeService.getTradeById(params.id, request.user.id);
      return reply.send(result);
    }
  );

  /**
   * Get all trades for a session.
   * GET /api/v1/trades/session/:id
   */
  app.get(
    '/session/:id',
    {
      preHandler: authenticate,
      schema: {
        params: z.object({ id: z.string().uuid() })
      }
    },
    async (request, reply) => {
      const params = request.params as { id: string };
      const trades = await tradeService.getTradesBySession(params.id, request.user.id);
      return reply.send(trades);
    }
  );
};
