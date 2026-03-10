import type { FastifyInstance } from 'fastify';
import { billingService } from './billing.service.js';
import {
  createSubscriptionSchema,
  cancelSubscriptionSchema,
  type CreateSubscriptionInput,
  type CancelSubscriptionInput
} from './billing.schema.js';
import { authenticate } from '../../shared/middleware/authenticate.js';

/**
 * Billing routes.
 * Prefixed with /api/v1/billing
 */
export const billingRoutes = async (app: FastifyInstance): Promise<void> => {
  /**
   * Get current subscription status.
   * GET /api/v1/billing/subscription
   */
  app.get(
    '/subscription',
    { preHandler: authenticate },
    async (request, reply) => {
      const sub = await billingService.getSubscription(request.user.id);
      if (!sub) {
        return reply.send({ plan: 'free', subscription: null });
      }
      return reply.send(sub);
    }
  );

  /**
   * Create a new subscription.
   * POST /api/v1/billing/subscribe
   */
  app.post(
    '/subscribe',
    {
      preHandler: authenticate,
      schema: { body: createSubscriptionSchema }
    },
    async (request, reply) => {
      const body = request.body as CreateSubscriptionInput;
      const result = await billingService.createSubscription(
        request.user.id,
        request.user.email,
        body
      );
      return reply.status(201).send(result);
    }
  );

  /**
   * Cancel subscription.
   * POST /api/v1/billing/cancel
   */
  app.post(
    '/cancel',
    {
      preHandler: authenticate,
      schema: { body: cancelSubscriptionSchema }
    },
    async (request, reply) => {
      const body = request.body as CancelSubscriptionInput;
      await billingService.cancelSubscription(request.user.id, body.reason);
      return reply.send({ message: 'Subscription cancelled' });
    }
  );

  /**
   * Razorpay webhook endpoint.
   * POST /api/v1/billing/webhooks/razorpay
   */
  app.post(
    '/webhooks/razorpay',
    {
      config: { rawBody: true }
    },
    async (request, reply) => {
      const signature = request.headers['x-razorpay-signature'] as string;
      const body = typeof request.body === 'string' ? request.body : JSON.stringify(request.body);
      await billingService.handleRazorpayWebhook(body, signature);
      return reply.send({ received: true });
    }
  );

  /**
   * Stripe webhook endpoint.
   * POST /api/v1/billing/webhooks/stripe
   */
  app.post(
    '/webhooks/stripe',
    {
      config: { rawBody: true }
    },
    async (request, reply) => {
      const signature = request.headers['stripe-signature'] as string;
      const body = typeof request.body === 'string' ? request.body : JSON.stringify(request.body);
      await billingService.handleStripeWebhook(body, signature);
      return reply.send({ received: true });
    }
  );
};
