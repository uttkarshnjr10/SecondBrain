import { sql } from 'drizzle-orm';
import { db } from '../../config/database.js';
import type { DetectedPattern } from '../../shared/types/index.js';

/**
 * Row from the group analysis query.
 */
interface GroupRow {
  [key: string]: unknown;
  group_key: string;
  group_value: string;
  total: number;
  losses: number;
  loss_rate: number;
}

/**
 * Pattern analyzer — pure SQL aggregation over the last N weeks of trades.
 * Groups trades by time_of_day, day_of_week, ess_range, and setup_type.
 * Flags groups with loss_rate > 70% AND sample ≥ 5.
 */

export async function analyzePatterns(userId: string, weeks: number = 4): Promise<DetectedPattern[]> {
  const since = new Date(Date.now() - weeks * 7 * 24 * 60 * 60 * 1000);
  const patterns: DetectedPattern[] = [];

  // 1) Time of day analysis (2-hour buckets)
  const timeRows = await db.execute<GroupRow>(sql`
    SELECT
      'time_' || to_char(entry_time AT TIME ZONE 'Asia/Kolkata', 'HH24') AS group_key,
      to_char(entry_time AT TIME ZONE 'Asia/Kolkata', 'HH24') || ':00' AS group_value,
      count(*)::int AS total,
      count(*) FILTER (WHERE pnl_paise <= 0)::int AS losses,
      COALESCE(avg(CASE WHEN pnl_paise <= 0 THEN 1 ELSE 0 END), 0)::float AS loss_rate
    FROM trades
    WHERE user_id = ${userId}
      AND exit_price IS NOT NULL
      AND entry_time >= ${since}
    GROUP BY group_key, group_value
    HAVING count(*) >= 5
  `);

  for (const r of timeRows.rows) {
    if (r.loss_rate > 0.7) {
      patterns.push({
        group_key: r.group_key,
        group_type: 'time_of_day',
        group_value: r.group_value,
        loss_rate: r.loss_rate,
        sample_count: r.total,
        description: `You lose ${Math.round(r.loss_rate * 100)}% of trades taken around ${r.group_value} IST (${r.total} trades).`
      });
    }
  }

  // 2) Day of week analysis
  const dayRows = await db.execute<GroupRow>(sql`
    SELECT
      'day_' || to_char(entry_time AT TIME ZONE 'Asia/Kolkata', 'Dy') AS group_key,
      to_char(entry_time AT TIME ZONE 'Asia/Kolkata', 'Dy') AS group_value,
      count(*)::int AS total,
      count(*) FILTER (WHERE pnl_paise <= 0)::int AS losses,
      COALESCE(avg(CASE WHEN pnl_paise <= 0 THEN 1 ELSE 0 END), 0)::float AS loss_rate
    FROM trades
    WHERE user_id = ${userId}
      AND exit_price IS NOT NULL
      AND entry_time >= ${since}
    GROUP BY group_key, group_value
    HAVING count(*) >= 5
  `);

  for (const r of dayRows.rows) {
    if (r.loss_rate > 0.7) {
      patterns.push({
        group_key: r.group_key,
        group_type: 'day_of_week',
        group_value: r.group_value,
        loss_rate: r.loss_rate,
        sample_count: r.total,
        description: `Your loss rate on ${r.group_value} is ${Math.round(r.loss_rate * 100)}% across ${r.total} trades.`
      });
    }
  }

  // 3) Setup type analysis
  const setupRows = await db.execute<GroupRow>(sql`
    SELECT
      'setup_' || COALESCE(setup_fingerprint, 'unknown') AS group_key,
      COALESCE(setup_fingerprint, 'unknown') AS group_value,
      count(*)::int AS total,
      count(*) FILTER (WHERE pnl_paise <= 0)::int AS losses,
      COALESCE(avg(CASE WHEN pnl_paise <= 0 THEN 1 ELSE 0 END), 0)::float AS loss_rate
    FROM trades
    WHERE user_id = ${userId}
      AND exit_price IS NOT NULL
      AND entry_time >= ${since}
    GROUP BY group_key, group_value
    HAVING count(*) >= 5
  `);

  for (const r of setupRows.rows) {
    if (r.loss_rate > 0.7) {
      patterns.push({
        group_key: r.group_key,
        group_type: 'setup_type',
        group_value: r.group_value,
        loss_rate: r.loss_rate,
        sample_count: r.total,
        description: `Setup fingerprint ${r.group_value.slice(0, 8)}… has a ${Math.round(r.loss_rate * 100)}% loss rate (${r.total} trades).`
      });
    }
  }

  return patterns;
}
