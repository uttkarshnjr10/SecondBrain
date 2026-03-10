import { eq, and, desc, gte, lte, sql } from 'drizzle-orm';
import { db } from '../../config/database.js';
import { trades, rule_checks, type Trade, type NewTrade } from '../../db/schema/index.js';
import { NotFoundError } from '../../shared/errors/app-error.js';

/**
 * Trade repository — handles all database operations for trades.
 * Designed for TimescaleDB hypertable access patterns (time-range queries).
 */
export class TradeRepository {
  /**
   * Insert a completed trade.
   */
  async create(data: NewTrade): Promise<Trade> {
    const [trade] = await db.insert(trades).values(data).returning();

    if (!trade) {
      throw new Error('Failed to insert trade');
    }
    return trade;
  }

  /**
   * Get trades for a user with pagination and optional date filtering.
   */
  async findByUserId(
    userId: string,
    options: {
      page: number;
      limit: number;
      fromDate?: Date;
      toDate?: Date;
    }
  ): Promise<{ trades: Trade[]; total: number }> {
    const conditions = [eq(trades.user_id, userId)];

    if (options.fromDate) {
      conditions.push(gte(trades.entry_time, options.fromDate));
    }
    if (options.toDate) {
      conditions.push(lte(trades.entry_time, options.toDate));
    }

    const where = and(...conditions);
    const offset = (options.page - 1) * options.limit;

    const [results, countResult] = await Promise.all([
      db
        .select()
        .from(trades)
        .where(where)
        .orderBy(desc(trades.entry_time))
        .limit(options.limit)
        .offset(offset),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(trades)
        .where(where)
    ]);

    const total = countResult[0]?.count ?? 0;
    return { trades: results, total };
  }

  /**
   * Get a single trade by ID with joined rule_checks.
   * Verifies ownership.
   */
  async findByIdWithChecks(
    tradeId: string,
    userId: string
  ): Promise<{ trade: Trade; checks: Array<typeof rule_checks.$inferSelect> }> {
    const [trade] = await db
      .select()
      .from(trades)
      .where(and(eq(trades.id, tradeId), eq(trades.user_id, userId)));

    if (!trade) {
      throw new NotFoundError('Trade not found');
    }

    const checks = await db
      .select()
      .from(rule_checks)
      .where(eq(rule_checks.trade_id, tradeId))
      .orderBy(rule_checks.checked_at);

    return { trade, checks };
  }

  /**
   * Get all trades for a specific session.
   * Verifies ownership.
   */
  async findBySessionId(sessionId: string, userId: string): Promise<Trade[]> {
    return db
      .select()
      .from(trades)
      .where(and(eq(trades.session_id, sessionId), eq(trades.user_id, userId)))
      .orderBy(desc(trades.entry_time));
  }
}

/**
 * Singleton instance.
 */
export const tradeRepository = new TradeRepository();
