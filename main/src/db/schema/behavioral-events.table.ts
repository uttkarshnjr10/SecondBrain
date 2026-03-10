import { pgTable, uuid, varchar, numeric, timestamp, jsonb, primaryKey } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { users } from './users.table.js';

/**
 * Behavioral events table - Raw behavioral signals for ESS calculation
 * 
 * This is a TimescaleDB hypertable partitioned by occurred_at.
 * Stores observable trading behavior signals used to compute the Emotional State Score (ESS).
 * 
 * Event types:
 * - CLICK_SPEED: Time between opening chart and placing order
 * - TRADE_FREQUENCY: Number of trades in a time window
 * - LOSS_RECOVERY_SIZING: Position size immediately after a loss
 * - STOP_LOSS_MODIFICATION: Stop loss moved after entry
 * - WIN_STREAK_OVERSIZING: Risk increase after consecutive wins
 * - CONSECUTIVE_LOSS: Binary indicator of consecutive loss state
 */
export const behavioral_events = pgTable('behavioral_events', {
  id: uuid('id')
    .notNull()
    .default(sql`gen_random_uuid()`),

  user_id: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),

  // Session identifier - links event to specific trading session
  session_id: uuid('session_id')
    .notNull(),

  // Type of behavioral event
  // 'CLICK_SPEED' | 'TRADE_FREQUENCY' | 'LOSS_RECOVERY_SIZING' | etc.
  event_type: varchar('event_type', { length: 50 })
    .notNull(),

  // Numeric value of the signal (interpretation depends on event_type)
  // Examples:
  // - CLICK_SPEED: seconds between actions
  // - TRADE_FREQUENCY: trades per hour
  // - LOSS_RECOVERY_SIZING: ratio vs. normal size
  value: numeric('value', { precision: 10, scale: 2 }),

  // Additional context-specific data
  // Example: { "trade_id": "...", "previous_size": 100, "current_size": 200 }
  metadata_json: jsonb('metadata_json')
    .default(sql`'{}'::jsonb`),

  // When the behavioral event occurred
  // Also serves as the TimescaleDB partition column — must be part of PK
  occurred_at: timestamp('occurred_at', { withTimezone: true })
    .notNull()
    .default(sql`now()`)
}, (table) => ({
  // Composite PK required by TimescaleDB — partition column must be in PK
  pk: primaryKey({ columns: [table.id, table.occurred_at] })
}));

/**
 * Type inference for select and insert operations
 */
export type BehavioralEvent = typeof behavioral_events.$inferSelect;
export type NewBehavioralEvent = typeof behavioral_events.$inferInsert;

/**
 * SQL to create TimescaleDB hypertable.
 * Must be run after table creation in migration.
 * 
 * Partitions behavioral_events data by occurred_at for optimal time-range query performance.
 * Default chunk interval: 7 days
 */
export const createBehavioralEventsHypertable = sql`
  SELECT create_hypertable(
    'behavioral_events',
    'occurred_at',
    chunk_time_interval => INTERVAL '7 days',
    if_not_exists => TRUE
  );
`;

/**
 * Indexes for common query patterns
 */
export const behavioralEventsIndexes = [
  // Query events by user and time range (for ESS calculation)
  sql`CREATE INDEX IF NOT EXISTS idx_behavioral_events_user_time ON behavioral_events(user_id, occurred_at DESC);`,
  
  // Query events by session (for session-specific ESS)
  sql`CREATE INDEX IF NOT EXISTS idx_behavioral_events_session ON behavioral_events(session_id);`,
  
  // Query events by type (for pattern analysis)
  sql`CREATE INDEX IF NOT EXISTS idx_behavioral_events_type ON behavioral_events(user_id, event_type, occurred_at DESC);`
];