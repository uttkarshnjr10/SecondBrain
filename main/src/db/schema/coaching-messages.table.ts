import { pgTable, uuid, varchar, text, boolean, timestamp } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { users } from './users.table.js';

/**
 * Coaching messages table - Personalized, data-backed coaching messages
 *
 * Stores every coaching message shown to the trader during a session.
 * Tracks acknowledgement and action taken for effectiveness analysis.
 */
export const coaching_messages = pgTable('coaching_messages', {
  id: uuid('id')
    .primaryKey()
    .default(sql`gen_random_uuid()`),

  user_id: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),

  session_id: uuid('session_id')
    .notNull(),

  // Type of trigger that generated this message
  trigger_type: varchar('trigger_type', { length: 50 })
    .notNull(),

  // The coaching message content with real trader data
  message: text('message')
    .notNull(),

  // Whether the trader acknowledged the message
  acknowledged: boolean('acknowledged')
    .notNull()
    .default(false),

  // What action the trader took after seeing the message
  // 'ignored' | 'heeded' | 'overridden'
  action_taken: varchar('action_taken', { length: 50 }),

  // When the message was shown
  shown_at: timestamp('shown_at', { withTimezone: true })
    .notNull()
    .default(sql`now()`)
});

/**
 * Type inference for select and insert operations
 */
export type CoachingMessage = typeof coaching_messages.$inferSelect;
export type NewCoachingMessage = typeof coaching_messages.$inferInsert;

/**
 * Indexes for common query patterns
 */
export const coachingMessagesIndexes = [
  // Query messages by user and session
  sql`CREATE INDEX IF NOT EXISTS idx_coaching_messages_user_session ON coaching_messages(user_id, session_id);`,

  // Query messages by trigger type for effectiveness analysis
  sql`CREATE INDEX IF NOT EXISTS idx_coaching_messages_trigger ON coaching_messages(user_id, trigger_type);`,

  // Query unacknowledged messages
  sql`CREATE INDEX IF NOT EXISTS idx_coaching_messages_unacked ON coaching_messages(user_id, acknowledged) WHERE acknowledged = false;`
];
