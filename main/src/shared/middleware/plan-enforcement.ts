import type { FastifyRequest, FastifyReply } from 'fastify';
import { PLAN_LIMITS, type UserPlan } from '../types/index.js';
import { PlanLimitError } from '../errors/app-error.js';

/**
 * Plan enforcement middleware factory.
 * Returns a Fastify preHandler that checks if the user's plan includes a required feature.
 *
 * Usage:
 *   { preHandler: [authenticate, requirePlanFeature('has_options_guardian')] }
 */
export const requirePlanFeature = (feature: keyof typeof PLAN_LIMITS.free) => {
  return async (request: FastifyRequest, _reply: FastifyReply): Promise<void> => {
    const plan = request.user.plan as UserPlan;
    const limits = PLAN_LIMITS[plan];

    if (!limits[feature]) {
      throw new PlanLimitError(
        `Your ${plan} plan does not include ${feature.replace(/^has_/, '').replace(/_/g, ' ')}. Upgrade to unlock.`
      );
    }
  };
};

/**
 * Check if a numeric plan limit is exceeded.
 * Returns a middleware that validates a specific numeric limit.
 */
export const requirePlanLimit = (limitKey: 'max_trades_per_day' | 'max_strategies', currentValue: () => Promise<number>) => {
  return async (request: FastifyRequest, _reply: FastifyReply): Promise<void> => {
    const plan = request.user.plan as UserPlan;
    const limits = PLAN_LIMITS[plan];
    const maxAllowed = limits[limitKey];
    const current = await currentValue();

    if (current >= maxAllowed) {
      throw new PlanLimitError(
        `${limitKey.replace(/_/g, ' ')} limit reached (${current}/${maxAllowed}). Upgrade your plan.`
      );
    }
  };
};
