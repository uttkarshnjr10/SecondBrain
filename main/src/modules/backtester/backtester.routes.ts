import type { FastifyInstance } from 'fastify';
import { backtesterService } from './backtester.service.js';
import {
  backtestSetupSchema,
  backtestFingerprintParamsSchema,
  type BacktestSetupInput,
  type BacktestFingerprintParams
} from './backtester.schema.js';
import { authenticate } from '../../shared/middleware/authenticate.js';

/**
 * Backtester routes.
 * All routes prefixed with /api/v1/backtester
 */
export const backtesterRoutes = async (app: FastifyInstance): Promise<void> => {
  /**
   * Compute fingerprint and return backtest result.
   * POST /api/v1/backtester/setup
   */
  app.post(
    '/setup',
    {
      preHandler: authenticate,
      schema: {
        body: backtestSetupSchema
      }
    },
    async (request, reply) => {
      const body = request.body as BacktestSetupInput;

      const fingerprint = await backtesterService.computeFingerprint(
        body.instrument,
        body.setup_type,
        body.entry_hour,
        body.volume_bucket
      );

      const result = await backtesterService.getBacktestResult(request.user.id, fingerprint);

      if (!result) {
        return reply.status(404).send({
          error: 'No historical data found for this setup.'
        });
      }

      return reply.send(result);
    }
  );

  /**
   * Get backtest result by pre-computed fingerprint.
   * GET /api/v1/backtester/:fingerprint
   */
  app.get(
    '/:fingerprint',
    {
      preHandler: authenticate,
      schema: {
        params: backtestFingerprintParamsSchema
      }
    },
    async (request, reply) => {
      const { fingerprint } = request.params as BacktestFingerprintParams;
      const result = await backtesterService.getBacktestResult(request.user.id, fingerprint);

      if (!result) {
        return reply.status(404).send({
          error: 'No historical data found for this setup.'
        });
      }

      return reply.send(result);
    }
  );
};
