import { pgTable, uuid, varchar, integer, text, boolean, timestamp, jsonb } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { users } from './users.table.js';

/**
 * Strategies table - Versioned trading strategy rulesets
 * 
 * Each strategy is immutable after creation. Updates create new versions.
 * Only one strategy can be active (is_active = true) per user at a time.
 * Strategies are locked (is_locked = true) during active trading sessions.
 */
export const strategies = pgTable('strategies', {
  id: uuid('id')
    .primaryKey()
    .default(sql`gen_random_uuid()`),

  user_id: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),

  name: varchar('name', { length: 100 })
    .notNull(),

  version: integer('version')
    .notNull()
    .default(1),

  // Structured rulebook conforming to StrategyRules type
  // This is the machine-executable format used by the guardian engine
  rules_json: jsonb('rules_json')
    .notNull()
    .$type<{
      entry_conditions: {
        allowed_start_time: string;
        allowed_end_time: string;
        setup_types: string[];
        volume_multiplier_min: number;
      };
      exit_rules: {
        stop_loss_pct: number;
        target_pct: number;
        trailing_stop: boolean;
        stop_never_widen: boolean;
      };
      session_limits: {
        max_trades_per_day: number;
        max_daily_loss_paise: number;
        consecutive_loss_stop: number;
      };
      skip_conditions: {
        skip_days: string[];
        skip_if_vix_above: number | null;
      };
    }>(),

  // Original plain English input from the trader
  raw_text: text('raw_text'),

  // Only one strategy per user can have is_active = true
  is_active: boolean('is_active')
    .notNull()
    .default(false),

  // Locked during active trading sessions to prevent mid-session rule changes
  is_locked: boolean('is_locked')
    .notNull()
    .default(false),

  created_at: timestamp('created_at', { withTimezone: true })
    .notNull()
    .default(sql`now()`)
});

/**
 * Type inference for select and insert operations
 */
export type Strategy = typeof strategies.$inferSelect;
export type NewStrategy = typeof strategies.$inferInsert;
