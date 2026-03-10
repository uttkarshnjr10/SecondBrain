import { pgTable, uuid, varchar, integer, timestamp, jsonb, primaryKey, uniqueIndex } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { users } from './users.table.js';

/**
 * Trades table - Historical trade records
 * 
 * This is a TimescaleDB hypertable partitioned by entry_time.
 * Optimized for time-range queries (last 30 days, last 6 months, etc.)
 * 
 * Setup fingerprint enables instant backtesting by matching similar historical setups.
 * All monetary values stored in paise (₹1 = 100 paise) as integers.
 */
export const trades = pgTable(
  'trades',
  {
    id: uuid('id')
      .notNull()
      .default(sql`gen_random_uuid()`),

    user_id: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),

    // Session identifier - groups trades from the same trading session
    session_id: uuid('session_id')
      .notNull(),

    instrument: varchar('instrument', { length: 50 })
      .notNull(),

    direction: varchar('direction', { length: 10 })
      .notNull(), // 'long' | 'short'

    // All prices in paise (₹1 = 100 paise)
    entry_price: integer('entry_price')
      .notNull(),

    exit_price: integer('exit_price'),

    quantity: integer('quantity')
      .notNull(),

    // Timestamps
    entry_time: timestamp('entry_time', { withTimezone: true })
      .notNull(),

    exit_time: timestamp('exit_time', { withTimezone: true }),

    pnl_paise: integer('pnl_paise'),

    setup_fingerprint: varchar('setup_fingerprint', { length: 64 }),

    rule_violations_json: jsonb('rule_violations_json')
      .notNull()
      .default(sql`'[]'::jsonb`)
      .$type<Array<{
        check_type: string;
        passed: boolean;
        severity: string;
        message: string;
        metadata?: Record<string, unknown>;
      }>>()
  },
  (table) => ({
    // Required for TimescaleDB hypertables
    pk: primaryKey({ columns: [table.id, table.entry_time] }),

    // Required so foreign keys can reference trades.id
    idUnique: uniqueIndex('idx_trades_id_unique').on(table.id)
  })
);

/**
 * Type inference for select and insert operations
 */
export type Trade = typeof trades.$inferSelect;
export type NewTrade = typeof trades.$inferInsert;

/**
 * SQL to create TimescaleDB hypertable.
 */
export const createTradesHypertable = sql`
  SELECT create_hypertable(
    'trades',
    'entry_time',
    chunk_time_interval => INTERVAL '7 days',
    if_not_exists => TRUE
  );
`;

/**
 * Indexes for common query patterns
 */
export const tradesIndexes = [
  sql`CREATE INDEX IF NOT EXISTS idx_trades_user_entry_time ON trades(user_id, entry_time DESC);`,
  sql`CREATE INDEX IF NOT EXISTS idx_trades_session ON trades(session_id);`,
  sql`CREATE INDEX IF NOT EXISTS idx_trades_fingerprint ON trades(setup_fingerprint) WHERE setup_fingerprint IS NOT NULL;`,
  sql`CREATE INDEX IF NOT EXISTS idx_trades_open ON trades(user_id) WHERE exit_time IS NULL;`
];