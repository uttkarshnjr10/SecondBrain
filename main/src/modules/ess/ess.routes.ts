import type { FastifyInstance } from 'fastify';
import { EssService } from './ess.service.js';
import { essV2Service } from './ess-v2.service.js';
import { getEssSchema, essHistoryQuerySchema, type GetEssInput, type EssHistoryQuery } from './ess.schema.js';
import { authenticate } from '../../shared/middleware/authenticate.js';

const essService = new EssService();

/**
 * ESS routes.
 * All routes are prefixed with /api/v1/ess
 */
export const essRoutes = async (app: FastifyInstance): Promise<void> => {
  /**
   * Get current ESS for a session (cached, no recompute).
   * GET /api/v1/ess/:session_id
   */
  app.get<{ Params: GetEssInput }>(
    '/:session_id',
    {
      preHandler: authenticate,
      schema: {
        params: getEssSchema
      }
    },
    async (request, reply) => {
      const ess = await essService.getCurrentEss(request.user.id, request.params.session_id);
      if (!ess) {
        return reply.code(404).send({ error: 'No ESS data for this session' });
      }
      return reply.send(ess);
    }
  );

  /**
   * Trigger an ESS recompute for the active session.
   * POST /api/v1/ess/:session_id/compute
   */
  app.post<{ Params: GetEssInput }>(
    '/:session_id/compute',
    {
      preHandler: authenticate,
      schema: {
        params: getEssSchema
      }
    },
    async (request, reply) => {
      const ess = await essService.computeEss(request.user.id, request.params.session_id);
      if (!ess) {
        return reply.code(404).send({ error: 'No active session found' });
      }
      return reply.send(ess);
    }
  );

  /**
   * Get ESS history timeline for a session.
   * GET /api/v1/ess/:session_id/history
   */
  app.get<{ Params: GetEssInput; Querystring: EssHistoryQuery }>(
    '/:session_id/history',
    {
      preHandler: authenticate,
      schema: {
        params: getEssSchema,
        querystring: essHistoryQuerySchema
      }
    },
    async (request, reply) => {
      const history = await essService.getEssHistory(request.user.id, request.params.session_id);
      return reply.send({ history });
    }
  );

  // ─── ESS v2 (Personalized XGBoost Model) ─────────────────────────────

  /**
   * Check if user qualifies for ESS v2 personalized model.
   * GET /api/v1/ess/v2/eligibility
   */
  app.get(
    '/v2/eligibility',
    { preHandler: authenticate },
    async (request, reply) => {
      const result = await essV2Service.checkEligibility(request.user.id);
      return reply.send(result);
    }
  );

  /**
   * Trigger training of a personalized ESS model.
   * POST /api/v1/ess/v2/train
   */
  app.post(
    '/v2/train',
    { preHandler: authenticate },
    async (request, reply) => {
      const result = await essV2Service.triggerTraining(request.user.id);
      return reply.status(202).send(result);
    }
  );

  /**
   * Get ESS v2 model info.
   * GET /api/v1/ess/v2/model
   */
  app.get(
    '/v2/model',
    { preHandler: authenticate },
    async (request, reply) => {
      const model = await essV2Service.getModelInfo(request.user.id);
      if (!model) {
        return reply.status(404).send({ error: 'No trained model found' });
      }
      return reply.send(model);
    }
  );

  /**
   * Webhook callback from Python AI service when training completes.
   * POST /api/v1/ess/v2/training-complete
   */
  app.post(
    '/v2/training-complete',
    async (request, reply) => {
      const body = request.body as {
        model_id: string;
        accuracy: number;
        feature_importance: Record<string, number>;
      };
      await essV2Service.onTrainingComplete(
        body.model_id,
        body.accuracy,
        body.feature_importance
      );
      return reply.send({ received: true });
    }
  );
};
