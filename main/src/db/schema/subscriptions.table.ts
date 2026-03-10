import { pgTable, uuid, varchar, text, timestamp } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

/**
 * Subscriptions table — tracks user billing subscriptions.
 */
export const subscriptions = pgTable('subscriptions', {
  id: uuid('id')
    .primaryKey()
    .default(sql`gen_random_uuid()`),

  user_id: uuid('user_id')
    .notNull(), // FK to users.id

  provider: varchar('provider', { length: 20 })
    .notNull(), // 'razorpay' | 'stripe'

  provider_subscription_id: varchar('provider_subscription_id', { length: 255 })
    .notNull(),

  provider_customer_id: varchar('provider_customer_id', { length: 255 })
    .notNull(),

  plan: varchar('plan', { length: 20 })
    .notNull(), // 'pro' | 'team'

  status: varchar('status', { length: 30 })
    .notNull()
    .default('active'), // 'active' | 'cancelled' | 'past_due' | 'expired'

  current_period_start: timestamp('current_period_start', { withTimezone: true }),

  current_period_end: timestamp('current_period_end', { withTimezone: true }),

  cancel_reason: text('cancel_reason'),

  created_at: timestamp('created_at', { withTimezone: true })
    .notNull()
    .default(sql`now()`),

  updated_at: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .default(sql`now()`)
});

/**
 * Indexes for subscription queries.
 */
export const subscriptionsIndexes = [
  sql`CREATE INDEX IF NOT EXISTS idx_subscriptions_user_id ON subscriptions (user_id)`,
  sql`CREATE INDEX IF NOT EXISTS idx_subscriptions_provider_id ON subscriptions (provider_subscription_id)`
];
