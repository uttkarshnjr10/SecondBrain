import type { FastifyInstance } from 'fastify';
import { authenticate } from '../../shared/middleware/authenticate.js';
import { createRateLimiter } from '../../shared/middleware/rate-limit.js';
import { env } from '../../config/env.js';
import { angelOneConnectSchema, type AngelOneConnectInput } from './broker.schema.js';
import {
  getZerodhaAuthUrl,
  handleZerodhaCallback,
  getUpstoxAuthUrl,
  handleUpstoxCallback,
  connectAngelOne,
  getBrokerStatus,
  disconnectBroker,
  validateBrokerSession,
  getAvailableBrokers
} from './broker.service.js';

const FRONTEND_URL = () => env.FRONTEND_URL;

/**
 * Angel One rate limiter: 3 attempts per 15 minutes per user.
 * Uses userId (not IP) as the key to prevent brute-force on a single account.
 */
const angelOneRateLimiter = createRateLimiter({
  max: 3,
  windowSeconds: 15 * 60,
  keyPrefix: 'rate_limit:angel_one'
});

/**
 * Broker routes.
 * Prefixed with /api/v1/broker
 */
export const brokerRoutes = async (app: FastifyInstance): Promise<void> => {

  // ─── Availability ────────────────────────────────────────────────────────

  /**
   * GET /api/v1/broker/available
   * Returns which brokers have API keys configured. No auth required —
   * this just reports server capability, not user data.
   */
  app.get('/available', async (_request, reply) => {
    return reply.send(getAvailableBrokers());
  });

  // ─── Zerodha ─────────────────────────────────────────────────────────────

  /**
   * GET /api/v1/broker/zerodha/auth-url
   * Returns the Kite Connect login URL. Requires auth.
   */
  app.get(
    '/zerodha/auth-url',
    { preHandler: authenticate },
    async (request, reply) => {
      const url = await getZerodhaAuthUrl(request.user.id);
      return reply.send({ auth_url: url });
    }
  );

  /**
   * GET /api/v1/broker/zerodha/callback
   * Called by Zerodha after login. No auth (redirect from Zerodha).
   * Validates state param for CSRF protection.
   */
  app.get(
    '/zerodha/callback',
    async (request, reply) => {
      const query = request.query as { request_token?: string; state?: string; status?: string };

      if (query.status === 'cancelled' || !query.request_token || !query.state) {
        return reply.redirect(
          `${FRONTEND_URL()}/settings?broker=error&message=Login+cancelled+or+missing+parameters`
        );
      }

      try {
        const { brokerType } = await handleZerodhaCallback(query.request_token, query.state);
        return reply.redirect(
          `${FRONTEND_URL()}/settings?broker=connected&type=${brokerType}`
        );
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Unknown error';
        request.log.error({ err: error }, 'Zerodha callback failed');
        return reply.redirect(
          `${FRONTEND_URL()}/settings?broker=error&message=${encodeURIComponent(message.slice(0, 100))}`
        );
      }
    }
  );

  // ─── Upstox ──────────────────────────────────────────────────────────────

  /**
   * GET /api/v1/broker/upstox/auth-url
   * Returns the Upstox OAuth dialog URL. Requires auth.
   */
  app.get(
    '/upstox/auth-url',
    { preHandler: authenticate },
    async (request, reply) => {
      const url = await getUpstoxAuthUrl(request.user.id);
      return reply.send({ auth_url: url });
    }
  );

  /**
   * GET /api/v1/broker/upstox/callback
   * Called by Upstox after OAuth. No auth (redirect from Upstox).
   * Validates state param for CSRF protection.
   */
  app.get(
    '/upstox/callback',
    async (request, reply) => {
      const query = request.query as { code?: string; state?: string };

      if (!query.code || !query.state) {
        return reply.redirect(
          `${FRONTEND_URL()}/settings?broker=error&message=Missing+code+or+state+parameter`
        );
      }

      try {
        const { brokerType } = await handleUpstoxCallback(query.code, query.state);
        return reply.redirect(
          `${FRONTEND_URL()}/settings?broker=connected&type=${brokerType}`
        );
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Unknown error';
        request.log.error({ err: error }, 'Upstox callback failed');
        return reply.redirect(
          `${FRONTEND_URL()}/settings?broker=error&message=${encodeURIComponent(message.slice(0, 100))}`
        );
      }
    }
  );

  // ─── Angel One ───────────────────────────────────────────────────────────

  /**
   * POST /api/v1/broker/angel-one/connect
   * Direct login (no OAuth). Requires auth + rate limiting.
   */
  app.post(
    '/angel-one/connect',
    {
      preHandler: [authenticate, angelOneRateLimiter],
      schema: { body: angelOneConnectSchema }
    },
    async (request, reply) => {
      const input = request.body as AngelOneConnectInput;
      const { brokerType } = await connectAngelOne(request.user.id, input);
      return reply.send({
        message: 'Angel One connected successfully',
        broker_type: brokerType
      });
    }
  );

  // ─── Status & Disconnect ─────────────────────────────────────────────────

  /**
   * GET /api/v1/broker/status
   * Returns broker connection status.
   */
  app.get(
    '/status',
    { preHandler: authenticate },
    async (request, reply) => {
      const status = await getBrokerStatus(request.user.id);
      return reply.send(status);
    }
  );

  /**
   * DELETE /api/v1/broker/disconnect
   * Clears broker credentials and disconnects any active session.
   */
  app.delete(
    '/disconnect',
    { preHandler: authenticate },
    async (request, reply) => {
      await disconnectBroker(request.user.id);
      return reply.send({ message: 'Broker disconnected' });
    }
  );

  /**
   * GET /api/v1/broker/validate
   * Validate that the stored broker token is still active.
   */
  app.get(
    '/validate',
    { preHandler: authenticate },
    async (request, reply) => {
      const result = await validateBrokerSession(request.user.id);
      return reply.send(result);
    }
  );
};
