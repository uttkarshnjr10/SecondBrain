import { eq } from 'drizzle-orm';
import { createHmac } from 'crypto';
import { db } from '../../config/database.js';
import { env } from '../../config/env.js';
import { subscriptions, users } from '../../db/schema/index.js';
import type { CreateSubscriptionInput } from './billing.schema.js';
import {
  BadRequestError,
  NotFoundError,
  InternalServerError
} from '../../shared/errors/app-error.js';
import { notificationService } from '../notifications/notification.service.js';

/** Plan pricing reference in smallest currency unit. */
export const PLAN_PRICES: Record<string, Record<string, { amount: number; currency: string }>> = {
  razorpay: {
    pro: { amount: 99900, currency: 'INR' },   // ₹999
    team: { amount: 249900, currency: 'INR' }   // ₹2499
  },
  stripe: {
    pro: { amount: 1499, currency: 'usd' },     // $14.99
    team: { amount: 3499, currency: 'usd' }     // $34.99
  }
};

class BillingService {
  /**
   * Create a new subscription.
   * Returns a checkout URL or subscription details for the client to complete payment.
   */
  async createSubscription(
    userId: string,
    email: string,
    input: CreateSubscriptionInput
  ): Promise<{ subscription_id: string; checkout_url: string }> {
    // Check for existing active subscription
    const [existing] = await db
      .select({ id: subscriptions.id, status: subscriptions.status })
      .from(subscriptions)
      .where(eq(subscriptions.user_id, userId))
      .limit(1);

    if (existing && existing.status === 'active') {
      throw new BadRequestError('You already have an active subscription. Cancel it first to switch plans.');
    }

    if (input.provider === 'razorpay') {
      return this.createRazorpaySubscription(userId, email, input.plan);
    } else {
      return this.createStripeSubscription(userId, email, input.plan);
    }
  }

  /**
   * Cancel an active subscription.
   */
  async cancelSubscription(userId: string, reason?: string): Promise<void> {
    const [sub] = await db
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.user_id, userId))
      .limit(1);

    if (!sub || sub.status !== 'active') {
      throw new NotFoundError('No active subscription found.');
    }

    // Cancel with the provider
    if (sub.provider === 'razorpay') {
      await this.cancelRazorpaySubscription(sub.provider_subscription_id);
    } else {
      await this.cancelStripeSubscription(sub.provider_subscription_id);
    }

    await db
      .update(subscriptions)
      .set({
        status: 'cancelled',
        cancel_reason: reason ?? null,
        updated_at: new Date()
      })
      .where(eq(subscriptions.id, sub.id));

    // Downgrade user to free plan
    await db.update(users).set({ plan: 'free' }).where(eq(users.id, userId));
  }

  /**
   * Get current subscription status.
   */
  async getSubscription(userId: string) {
    const [sub] = await db
      .select({
        id: subscriptions.id,
        plan: subscriptions.plan,
        provider: subscriptions.provider,
        status: subscriptions.status,
        current_period_start: subscriptions.current_period_start,
        current_period_end: subscriptions.current_period_end,
        created_at: subscriptions.created_at
      })
      .from(subscriptions)
      .where(eq(subscriptions.user_id, userId))
      .limit(1);

    return sub ?? null;
  }

  /**
   * Handle Razorpay webhook events.
   */
  async handleRazorpayWebhook(body: string, signature: string): Promise<void> {
    const secret = env.RAZORPAY_WEBHOOK_SECRET;
    if (!secret) throw new InternalServerError('Razorpay webhook secret not configured');

    const expectedSignature = createHmac('sha256', secret).update(body).digest('hex');
    if (signature !== expectedSignature) {
      throw new BadRequestError('Invalid webhook signature');
    }

    const event = JSON.parse(body) as {
      event: string;
      payload: {
        subscription: { entity: { id: string; status: string } };
        payment?: { entity: { id: string } };
      };
    };

    const subId = event.payload.subscription.entity.id;

    if (event.event === 'subscription.activated' || event.event === 'subscription.charged') {
      await this.activateSubscription(subId);
    } else if (event.event === 'subscription.cancelled' || event.event === 'subscription.expired') {
      await this.deactivateSubscription(subId);
    } else if (event.event === 'payment.failed') {
      await this.handlePaymentFailed(subId);
    }
  }

  /**
   * Handle Stripe webhook events.
   */
  async handleStripeWebhook(body: string, signature: string): Promise<void> {
    const secret = env.STRIPE_WEBHOOK_SECRET;
    if (!secret) throw new InternalServerError('Stripe webhook secret not configured');

    // Verify Stripe signature (simplified — in production use Stripe SDK)
    const parts = signature.split(',').reduce<Record<string, string | undefined>>((acc, part) => {
      const [k, v] = part.split('=');
      if (k) acc[k] = v;
      return acc;
    }, {});

    const timestamp = parts['t'];
    const v1 = parts['v1'];
    const payload = `${timestamp}.${body}`;
    const expected = createHmac('sha256', secret).update(payload).digest('hex');

    if (v1 !== expected) {
      throw new BadRequestError('Invalid webhook signature');
    }

    const event = JSON.parse(body) as {
      type: string;
      data: { object: { id: string; subscription: string; status: string } };
    };

    if (event.type === 'customer.subscription.updated' || event.type === 'invoice.paid') {
      await this.activateSubscription(event.data.object.subscription || event.data.object.id);
    } else if (event.type === 'customer.subscription.deleted') {
      await this.deactivateSubscription(event.data.object.id);
    } else if (event.type === 'invoice.payment_failed') {
      await this.handlePaymentFailed(event.data.object.subscription);
    }
  }

  // ─── Private Helpers ──────────────────────────────────────────────────────

  private async createRazorpaySubscription(
    userId: string,
    email: string,
    plan: string
  ): Promise<{ subscription_id: string; checkout_url: string }> {
    const keyId = env.RAZORPAY_KEY_ID;
    const keySecret = env.RAZORPAY_KEY_SECRET;
    if (!keyId || !keySecret) throw new InternalServerError('Razorpay not configured');

    const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');

    const response = await fetch('https://api.razorpay.com/v1/subscriptions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Basic ${auth}`
      },
      body: JSON.stringify({
        plan_id: `plan_${plan}`, // Must be created in Razorpay dashboard
        total_count: 12,
        quantity: 1,
        notes: { user_id: userId, email }
      })
    });

    if (!response.ok) {
      const err = await response.text();
      throw new InternalServerError(`Razorpay subscription creation failed: ${err}`);
    }

    const data = await response.json() as { id: string; short_url: string };

    await db.insert(subscriptions).values({
      user_id: userId,
      provider: 'razorpay',
      provider_subscription_id: data.id,
      provider_customer_id: userId,
      plan,
      status: 'pending'
    });

    return { subscription_id: data.id, checkout_url: data.short_url };
  }

  private async createStripeSubscription(
    userId: string,
    email: string,
    plan: string
  ): Promise<{ subscription_id: string; checkout_url: string }> {
    const secretKey = env.STRIPE_SECRET_KEY;
    if (!secretKey) throw new InternalServerError('Stripe not configured');

    // Create checkout session
    const params = new URLSearchParams();
    params.append('mode', 'subscription');
    params.append('success_url', 'https://app.secondbrain.app/billing/success');
    params.append('cancel_url', 'https://app.secondbrain.app/billing/cancel');
    params.append('customer_email', email);
    params.append('line_items[0][price]', `price_${plan}`); // Must be created in Stripe dashboard
    params.append('line_items[0][quantity]', '1');
    params.append('metadata[user_id]', userId);

    const response = await fetch('https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Authorization: `Bearer ${secretKey}`
      },
      body: params.toString()
    });

    if (!response.ok) {
      const err = await response.text();
      throw new InternalServerError(`Stripe checkout creation failed: ${err}`);
    }

    const data = await response.json() as {
      id: string;
      url: string;
      subscription: string;
      customer: string;
    };

    await db.insert(subscriptions).values({
      user_id: userId,
      provider: 'stripe',
      provider_subscription_id: data.subscription ?? data.id,
      provider_customer_id: data.customer ?? userId,
      plan,
      status: 'pending'
    });

    return { subscription_id: data.id, checkout_url: data.url };
  }

  private async cancelRazorpaySubscription(subscriptionId: string): Promise<void> {
    const keyId = env.RAZORPAY_KEY_ID;
    const keySecret = env.RAZORPAY_KEY_SECRET;
    if (!keyId || !keySecret) return;

    const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
    await fetch(`https://api.razorpay.com/v1/subscriptions/${subscriptionId}/cancel`, {
      method: 'POST',
      headers: { Authorization: `Basic ${auth}` }
    }).catch(() => {});
  }

  private async cancelStripeSubscription(subscriptionId: string): Promise<void> {
    const secretKey = env.STRIPE_SECRET_KEY;
    if (!secretKey) return;

    await fetch(`https://api.stripe.com/v1/subscriptions/${subscriptionId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${secretKey}` }
    }).catch(() => {});
  }

  private async activateSubscription(providerSubId: string): Promise<void> {
    const [sub] = await db
      .select({ id: subscriptions.id, user_id: subscriptions.user_id, plan: subscriptions.plan })
      .from(subscriptions)
      .where(eq(subscriptions.provider_subscription_id, providerSubId))
      .limit(1);

    if (!sub) return;

    await db
      .update(subscriptions)
      .set({ status: 'active', updated_at: new Date() })
      .where(eq(subscriptions.id, sub.id));

    // Upgrade user plan
    await db.update(users).set({ plan: sub.plan }).where(eq(users.id, sub.user_id));

    notificationService.sendPush(sub.user_id, 'BILLING_PAYMENT_SUCCESS').catch(() => {});
  }

  private async deactivateSubscription(providerSubId: string): Promise<void> {
    const [sub] = await db
      .select({ id: subscriptions.id, user_id: subscriptions.user_id })
      .from(subscriptions)
      .where(eq(subscriptions.provider_subscription_id, providerSubId))
      .limit(1);

    if (!sub) return;

    await db
      .update(subscriptions)
      .set({ status: 'expired', updated_at: new Date() })
      .where(eq(subscriptions.id, sub.id));

    await db.update(users).set({ plan: 'free' }).where(eq(users.id, sub.user_id));
  }

  private async handlePaymentFailed(providerSubId: string): Promise<void> {
    const [sub] = await db
      .select({ id: subscriptions.id, user_id: subscriptions.user_id })
      .from(subscriptions)
      .where(eq(subscriptions.provider_subscription_id, providerSubId))
      .limit(1);

    if (!sub) return;

    await db
      .update(subscriptions)
      .set({ status: 'past_due', updated_at: new Date() })
      .where(eq(subscriptions.id, sub.id));

    notificationService.sendPush(sub.user_id, 'BILLING_PAYMENT_FAILED').catch(() => {});
  }
}

export const billingService = new BillingService();
