import type { FastifyInstance } from 'fastify';
import { patternDetectorService } from './pattern-detector.service.js';
import { authenticate } from '../../shared/middleware/authenticate.js';

/**
 * Pattern detector routes.
 * All routes prefixed with /api/v1/patterns
 */
export const patternRoutes = async (app: FastifyInstance): Promise<void> => {
  /**
   * Get detected loss patterns for the authenticated user.
   * GET /api/v1/patterns
   */
  app.get(
    '/',
    {
      preHandler: authenticate
    },
    async (request, reply) => {
      const patterns = await patternDetectorService.getPatterns(request.user.id);
      return reply.send(patterns);
    }
  );

  /**
   * Force re-run pattern detection (manual trigger).
   * POST /api/v1/patterns/detect
   */
  app.post(
    '/detect',
    {
      preHandler: authenticate
    },
    async (request, reply) => {
      const patterns = await patternDetectorService.detectAndStore(request.user.id);
      return reply.send(patterns);
    }
  );
};
