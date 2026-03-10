import { pgTable, uuid, varchar, text, timestamp, jsonb } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

/**
 * Users table - Core user authentication and profile
 * 
 * Every user has their own isolated data - no cross-user data sharing.
 * Broker credentials are encrypted before storage using AES-256-GCM.
 */
export const users = pgTable('users', {
  id: uuid('id')
    .primaryKey()
    .default(sql`gen_random_uuid()`),

  email: varchar('email', { length: 255 })
    .notNull()
    .unique(),

  hashed_password: text('hashed_password')
    .notNull(),

  timezone: varchar('timezone', { length: 50 })
    .notNull()
    .default('Asia/Kolkata'),

  plan: varchar('plan', { length: 20 })
    .notNull()
    .default('free'), // 'free' | 'pro' | 'team'

  // Encrypted broker credentials stored as text (AES-256-GCM encrypted JSON)
  // Structure after decryption: { broker_type, api_key, api_secret, metadata }
  broker_config: text('broker_config'),

  // Which broker is connected: 'zerodha' | 'upstox' | 'angel_one' | null
  broker_type: varchar('broker_type', { length: 20 }),

  // When the broker was connected
  broker_connected_at: timestamp('broker_connected_at', { withTimezone: true }),

  // Phase 2: Detected behavioral patterns from weekly analysis
  // Array of DetectedPattern objects
  patterns_json: jsonb('patterns_json')
    .default(sql`'[]'::jsonb`)
    .$type<Array<{
      group_key: string;
      group_type: string;
      group_value: string;
      loss_rate: number;
      sample_count: number;
      description: string;
    }>>(),

  created_at: timestamp('created_at', { withTimezone: true })
    .notNull()
    .default(sql`now()`)
});

/**
 * Type inference for select and insert operations
 */
export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
