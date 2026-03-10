import { eq, desc } from 'drizzle-orm';
import { db } from '../../config/database.js';
import { redis, REDIS_KEYS } from '../../config/redis.js';
import { daily_reports, users } from '../../db/schema/index.js';

class MobileService {
  /**
   * Get recent daily reports for the mobile companion.
   */
  async getReports(userId: string, days: number) {
    const since = new Date();
    since.setDate(since.getDate() - days);

    const reports = await db
      .select({
        id: daily_reports.id,
        report_date: daily_reports.report_date,
        discipline_score: daily_reports.discipline_score,
        total_trades: daily_reports.total_trades,
        rule_compliance_pct: daily_reports.rule_compliance_pct,
        generated_at: daily_reports.generated_at
      })
      .from(daily_reports)
      .where(eq(daily_reports.user_id, userId))
      .orderBy(desc(daily_reports.report_date))
      .limit(days);

    return reports;
  }

  /**
   * Get detected loss patterns for the mobile companion.
   */
  async getPatterns(userId: string, limit: number) {
    const [user] = await db
      .select({ patterns_json: users.patterns_json })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    const patterns = (user?.patterns_json ?? []) as Array<{
      group_key: string;
      group_type: string;
      group_value: string;
      loss_rate: number;
      sample_count: number;
      description: string;
    }>;

    return patterns.slice(0, limit);
  }

  /**
   * Get current discipline streak (consecutive days with score >= 70).
   */
  async getStreak(userId: string) {
    const reports = await db
      .select({
        report_date: daily_reports.report_date,
        discipline_score: daily_reports.discipline_score
      })
      .from(daily_reports)
      .where(eq(daily_reports.user_id, userId))
      .orderBy(desc(daily_reports.report_date))
      .limit(90);

    let streak = 0;
    for (const r of reports) {
      if (r.discipline_score != null && r.discipline_score >= 70) {
        streak++;
      } else {
        break;
      }
    }

    const best_streak = reports.reduce((best, _r, i) => {
      let current = 0;
      for (let j = i; j < reports.length; j++) {
        const score = reports[j]?.discipline_score;
        if (score != null && score >= 70) current++;
        else break;
      }
      return Math.max(best, current);
    }, 0);

    return { current_streak: streak, best_streak, threshold: 70 };
  }

  /**
   * Get a mobile-optimized session summary (live data from Redis).
   */
  async getSessionSummary(userId: string) {
    const sessionRaw = await redis.get(REDIS_KEYS.SESSION_STATS(userId));
    if (!sessionRaw) return null;

    const session = JSON.parse(sessionRaw) as {
      session_id: string;
      trades_today: number;
      running_pnl_paise: number;
      consecutive_losses: number;
      session_start_time: string;
    };

    const essRaw = await redis.get(REDIS_KEYS.ESS(userId, session.session_id));
    const ess = essRaw ? JSON.parse(essRaw) as { ess_score: number; label: string } : null;

    return {
      session_id: session.session_id,
      trades_today: session.trades_today,
      running_pnl_paise: session.running_pnl_paise,
      consecutive_losses: session.consecutive_losses,
      session_start_time: session.session_start_time,
      ess_score: ess?.ess_score ?? null,
      ess_label: ess?.label ?? null
    };
  }
}

export const mobileService = new MobileService();
