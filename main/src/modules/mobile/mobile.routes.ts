import type { FastifyInstance } from 'fastify';
import { mobileService } from './mobile.service.js';
import {
  mobileReportQuerySchema,
  mobilePatternQuerySchema,
  type MobileReportQuery,
  type MobilePatternQuery
} from './mobile.schema.js';
import { authenticate } from '../../shared/middleware/authenticate.js';

/**
 * Mobile companion API routes — all read-only.
 * Prefixed with /api/v1/mobile
 */
export const mobileRoutes = async (app: FastifyInstance): Promise<void> => {
  /**
   * Get recent daily reports.
   * GET /api/v1/mobile/reports?days=7
   */
  app.get(
    '/reports',
    {
      preHandler: authenticate,
      schema: { querystring: mobileReportQuerySchema }
    },
    async (request, reply) => {
      const { days } = request.query as MobileReportQuery;
      const reports = await mobileService.getReports(request.user.id, days);
      return reply.send(reports);
    }
  );

  /**
   * Get detected loss patterns.
   * GET /api/v1/mobile/patterns?limit=10
   */
  app.get(
    '/patterns',
    {
      preHandler: authenticate,
      schema: { querystring: mobilePatternQuerySchema }
    },
    async (request, reply) => {
      const { limit } = request.query as MobilePatternQuery;
      const patterns = await mobileService.getPatterns(request.user.id, limit);
      return reply.send(patterns);
    }
  );

  /**
   * Get discipline streak.
   * GET /api/v1/mobile/streak
   */
  app.get(
    '/streak',
    { preHandler: authenticate },
    async (request, reply) => {
      const streak = await mobileService.getStreak(request.user.id);
      return reply.send(streak);
    }
  );

  /**
   * Get live session summary (from Redis).
   * GET /api/v1/mobile/session
   */
  app.get(
    '/session',
    { preHandler: authenticate },
    async (request, reply) => {
      const session = await mobileService.getSessionSummary(request.user.id);
      if (!session) {
        return reply.status(404).send({ error: 'No active session' });
      }
      return reply.send(session);
    }
  );
};
