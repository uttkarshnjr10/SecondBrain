import { eq, and, gte, sql } from 'drizzle-orm';
import { db } from '../../config/database.js';
import { trades } from '../../db/schema/index.js';

/**
 * Raw row returned from the fingerprint aggregation query.
 */
export interface FingerprintStats {
  fingerprint: string;
  sample_count: number;
  win_rate: number;
  avg_win_paise: number;
  avg_loss_paise: number;
  max_consecutive_losses: number;
}

/**
 * Time bucket row from the time-of-day aggregation.
 */
export interface TimeBucketRow {
  [key: string]: unknown;
  hour_bucket: string;
  win_rate: number;
  count: number;
}

/**
 * Day of week performance row.
 */
export interface DayOfWeekRow {
  [key: string]: unknown;
  day_of_week: string;
  win_rate: number;
  count: number;
}

/**
 * Backtester repository — optimized TimescaleDB aggregation queries.
 * All queries leverage setup_fingerprint index for < 2s response.
 */
export class BacktesterRepository {
  /**
   * Get aggregated stats for a setup fingerprint.
   */
  async getStatsByFingerprint(
    userId: string,
    fingerprint: string
  ): Promise<FingerprintStats | null> {
    const rows = await db.execute<{
      sample_count: number;
      win_rate: number;
      avg_win_paise: number;
      avg_loss_paise: number;
    }>(sql`
      SELECT
        count(*)::int AS sample_count,
        COALESCE(avg(CASE WHEN pnl_paise > 0 THEN 1 ELSE 0 END), 0)::float AS win_rate,
        COALESCE(avg(CASE WHEN pnl_paise > 0 THEN pnl_paise END), 0)::int AS avg_win_paise,
        COALESCE(avg(CASE WHEN pnl_paise <= 0 THEN abs(pnl_paise) END), 0)::int AS avg_loss_paise
      FROM trades
      WHERE user_id = ${userId}
        AND setup_fingerprint = ${fingerprint}
        AND exit_price IS NOT NULL
    `);

    const row = rows.rows[0];
    if (!row || row.sample_count === 0) return null;

    const maxConsLosses = await this.getMaxConsecutiveLosses(userId, fingerprint);

    return {
      fingerprint,
      sample_count: row.sample_count,
      win_rate: row.win_rate,
      avg_win_paise: row.avg_win_paise,
      avg_loss_paise: row.avg_loss_paise,
      max_consecutive_losses: maxConsLosses
    };
  }

  /**
   * Get win rate by time-of-day bucket (2-hour blocks).
   */
  async getTimeBucketPerformance(
    userId: string,
    fingerprint: string
  ): Promise<TimeBucketRow[]> {
    const rows = await db.execute<TimeBucketRow>(sql`
      SELECT
        to_char(entry_time AT TIME ZONE 'Asia/Kolkata', 'HH24') || ':00' AS hour_bucket,
        COALESCE(avg(CASE WHEN pnl_paise > 0 THEN 1 ELSE 0 END), 0)::float AS win_rate,
        count(*)::int AS count
      FROM trades
      WHERE user_id = ${userId}
        AND setup_fingerprint = ${fingerprint}
        AND exit_price IS NOT NULL
      GROUP BY hour_bucket
      ORDER BY hour_bucket
    `);

    return rows.rows;
  }

  /**
   * Get win rate by day of week.
   */
  async getDayOfWeekPerformance(
    userId: string,
    fingerprint: string
  ): Promise<DayOfWeekRow[]> {
    const rows = await db.execute<DayOfWeekRow>(sql`
      SELECT
        to_char(entry_time AT TIME ZONE 'Asia/Kolkata', 'Dy') AS day_of_week,
        COALESCE(avg(CASE WHEN pnl_paise > 0 THEN 1 ELSE 0 END), 0)::float AS win_rate,
        count(*)::int AS count
      FROM trades
      WHERE user_id = ${userId}
        AND setup_fingerprint = ${fingerprint}
        AND exit_price IS NOT NULL
      GROUP BY day_of_week
      ORDER BY min(extract(dow FROM entry_time))
    `);

    return rows.rows;
  }

  /**
   * Calculate max consecutive losses for a fingerprint.
   * Uses a SQL window function approach.
   */
  private async getMaxConsecutiveLosses(
    userId: string,
    fingerprint: string
  ): Promise<number> {
    const rows = await db.execute<{ max_streak: number }>(sql`
      WITH streaks AS (
        SELECT
          pnl_paise,
          ROW_NUMBER() OVER (ORDER BY entry_time) -
          ROW_NUMBER() OVER (
            PARTITION BY CASE WHEN pnl_paise <= 0 THEN 'loss' ELSE 'win' END
            ORDER BY entry_time
          ) AS grp
        FROM trades
        WHERE user_id = ${userId}
          AND setup_fingerprint = ${fingerprint}
          AND exit_price IS NOT NULL
      )
      SELECT COALESCE(max(cnt), 0)::int AS max_streak
      FROM (
        SELECT count(*) AS cnt
        FROM streaks
        WHERE pnl_paise <= 0
        GROUP BY grp
      ) sub
    `);

    return rows.rows[0]?.max_streak ?? 0;
  }

  /**
   * Count trades matching a fingerprint in the last N days.
   */
  async countRecentByFingerprint(
    userId: string,
    fingerprint: string,
    days: number
  ): Promise<number> {
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    const result = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(trades)
      .where(
        and(
          eq(trades.user_id, userId),
          eq(trades.setup_fingerprint, fingerprint),
          gte(trades.entry_time, since)
        )
      );

    return result[0]?.count ?? 0;
  }
}

/** Singleton */
export const backtesterRepository = new BacktesterRepository();
