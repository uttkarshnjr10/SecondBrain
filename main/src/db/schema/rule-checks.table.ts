import { pgTable, uuid, varchar, boolean, text, timestamp, primaryKey } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { users } from './users.table.js';

/**
 * Rule checks table - Individual guardian check results
 * 
 * This is a TimescaleDB hypertable partitioned by checked_at.
 * Stores the result of every check run by the guardian engine.
 * Used for discipline scoring and behavioral pattern analysis.
 * 
 * Each trade can have multiple check records (one per check type).
 */
export const rule_checks = pgTable('rule_checks', {
  id: uuid('id')
    .notNull()
    .default(sql`gen_random_uuid()`),

  // FK reference removed — TimescaleDB hypertables cannot have FK references
  // to a composite-PK table (trades). Relationship is enforced at app level.
  trade_id: uuid('trade_id')
    .notNull(),

  user_id: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),

  // Type of check performed
  // 'TIME_WINDOW' | 'DAILY_TRADE_COUNT' | 'DAILY_LOSS_LIMIT' | etc.
  check_type: varchar('check_type', { length: 50 })
    .notNull(),

  // Did the check pass?
  passed: boolean('passed')
    .notNull(),

  // Did the trader override a failed check?
  // If true, the trade was taken despite the check failing
  override_used: boolean('override_used')
    .notNull()
    .default(false),

  // Human-readable explanation of why the check failed (if applicable)
  failure_reason: text('failure_reason'),

  // When the check was performed
  // Also serves as the TimescaleDB partition column — must be part of PK
  checked_at: timestamp('checked_at', { withTimezone: true })
    .notNull()
    .default(sql`now()`)
}, (table) => ({
  // Composite PK required by TimescaleDB — partition column must be in PK
  pk: primaryKey({ columns: [table.id, table.checked_at] })
}));

/**
 * Type inference for select and insert operations
 */
export type RuleCheck = typeof rule_checks.$inferSelect;
export type NewRuleCheck = typeof rule_checks.$inferInsert;

/**
 * SQL to create TimescaleDB hypertable.
 * Must be run after table creation in migration.
 * 
 * Partitions rule_checks data by checked_at for optimal time-range query performance.
 * Default chunk interval: 7 days
 */
export const createRuleChecksHypertable = sql`
  SELECT create_hypertable(
    'rule_checks',
    'checked_at',
    chunk_time_interval => INTERVAL '7 days',
    if_not_exists => TRUE
  );
`;

/**
 * Indexes for common query patterns
 */
export const ruleChecksIndexes = [
  // Query checks by user and time range
  sql`CREATE INDEX IF NOT EXISTS idx_rule_checks_user_time ON rule_checks(user_id, checked_at DESC);`,
  
  // Query checks by trade
  sql`CREATE INDEX IF NOT EXISTS idx_rule_checks_trade ON rule_checks(trade_id);`,
  
  // Query failed checks with overrides (for discipline scoring)
  sql`CREATE INDEX IF NOT EXISTS idx_rule_checks_violations ON rule_checks(user_id, passed, override_used) WHERE passed = false;`
];