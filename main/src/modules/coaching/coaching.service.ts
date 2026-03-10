import { eq, and, gte, desc, sql } from 'drizzle-orm';
import { db } from '../../config/database.js';
import { coaching_messages } from '../../db/schema/index.js';
import type { CoachingTriggerType, CoachingActionTaken } from '../../shared/types/index.js';
import type { CoachingMessage, NewCoachingMessage } from '../../db/schema/coaching-messages.table.js';
import { getTemplate } from './coaching.templates.js';
import { emitToUser } from '../../realtime/socket.server.js';
import { SOCKET_EVENTS } from '../../realtime/events.js';

/**
 * Coaching service — sends data-backed coaching messages during live sessions.
 * Every message references the trader's own numbers.
 */
export class CoachingService {
  /**
   * Evaluate and potentially send a coaching message for a given trigger.
   * Returns the message if one was created, null otherwise.
   */
  async evaluateTrigger(
    userId: string,
    sessionId: string,
    trigger: CoachingTriggerType,
    contextData: Record<string, string | number>
  ): Promise<CoachingMessage | null> {
    const template = getTemplate(trigger);
    if (!template) return null;

    const message = template.build(contextData);

    const record: NewCoachingMessage = {
      user_id: userId,
      session_id: sessionId,
      trigger_type: trigger,
      message,
      acknowledged: false
    };

    const [created] = await db.insert(coaching_messages).values(record).returning();
    if (!created) return null;

    // Emit real-time coaching event
    emitToUser(userId, SOCKET_EVENTS.COACHING_MESSAGE, {
      id: created.id,
      trigger_type: trigger,
      message,
      shown_at: created.shown_at.toISOString()
    });

    return created;
  }

  /**
   * Acknowledge a coaching message.
   */
  async acknowledge(
    messageId: string,
    userId: string,
    actionTaken: CoachingActionTaken
  ): Promise<void> {
    await db
      .update(coaching_messages)
      .set({ acknowledged: true, action_taken: actionTaken })
      .where(
        and(
          eq(coaching_messages.id, messageId),
          eq(coaching_messages.user_id, userId)
        )
      );
  }

  /**
   * Get recent coaching messages for a session.
   */
  async getSessionMessages(userId: string, sessionId: string): Promise<CoachingMessage[]> {
    return db
      .select()
      .from(coaching_messages)
      .where(
        and(
          eq(coaching_messages.user_id, userId),
          eq(coaching_messages.session_id, sessionId)
        )
      )
      .orderBy(desc(coaching_messages.shown_at));
  }

  /**
   * Get coaching effectiveness summary for the last N days.
   */
  async getEffectivenessSummary(
    userId: string,
    days: number
  ): Promise<{
    messages_shown: number;
    messages_acknowledged: number;
    most_ignored_trigger: string | null;
  }> {
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

    const [stats] = await db
      .select({
        messages_shown: sql<number>`count(*)::int`,
        messages_acknowledged: sql<number>`count(*) FILTER (WHERE acknowledged = true)::int`
      })
      .from(coaching_messages)
      .where(
        and(
          eq(coaching_messages.user_id, userId),
          gte(coaching_messages.shown_at, since)
        )
      );

    // Find the most-ignored trigger type
    const ignoredRows = await db.execute<{ trigger_type: string; ignore_count: number }>(sql`
      SELECT trigger_type, count(*) AS ignore_count
      FROM coaching_messages
      WHERE user_id = ${userId}
        AND shown_at >= ${since}
        AND acknowledged = false
      GROUP BY trigger_type
      ORDER BY ignore_count DESC
      LIMIT 1
    `);

    return {
      messages_shown: stats?.messages_shown ?? 0,
      messages_acknowledged: stats?.messages_acknowledged ?? 0,
      most_ignored_trigger: ignoredRows.rows[0]?.trigger_type ?? null
    };
  }

  // ─── Trigger evaluation helpers ──────────────────────────────────────────

  /**
   * Check if the trader is exiting too early and build context data.
   * Returns context data if trigger should fire, null otherwise.
   */
  async checkEarlyExit(
    userId: string,
    currentPnlPct: number,
    targetPct: number
  ): Promise<Record<string, string | number> | null> {
    const shortPct = Math.round((1 - currentPnlPct / targetPct) * 100);
    if (shortPct < 20) return null; // Not significant enough

    // Query historical early exits
    const since = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
    const result = await db.execute<{ total: number; early_exits: number; hit_target: number }>(sql`
      SELECT
        count(*)::int AS total,
        count(*) FILTER (WHERE pnl_paise > 0 AND pnl_paise < entry_price * ${targetPct / 100} * quantity)::int AS early_exits,
        count(*) FILTER (WHERE pnl_paise >= entry_price * ${targetPct / 100} * quantity)::int AS hit_target
      FROM trades
      WHERE user_id = ${userId}
        AND exit_price IS NOT NULL
        AND entry_time >= ${since}
    `);

    const row = result.rows[0];
    if (!row || row.total < 10) return null;

    const earlyExitPct = Math.round((row.early_exits / row.total) * 100);
    const hitTargetPct = row.early_exits > 0
      ? Math.round((row.hit_target / row.early_exits) * 100)
      : 0;

    if (earlyExitPct < 30) return null; // Not a pattern

    return { shortPct, earlyExitPct, hitTargetPct };
  }

  /**
   * Check for frequency spike.
   */
  async checkFrequencySpike(
    userId: string,
    recentTradeCount: number,
    windowMinutes: number
  ): Promise<Record<string, string | number> | null> {
    // Get user's average analysis time
    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const result = await db.execute<{ avg_gap_min: number; spike_loss_pct: number }>(sql`
      WITH gaps AS (
        SELECT
          EXTRACT(EPOCH FROM (entry_time - LAG(entry_time) OVER (ORDER BY entry_time))) / 60 AS gap_min,
          CASE WHEN pnl_paise <= 0 THEN 1 ELSE 0 END AS is_loss
        FROM trades
        WHERE user_id = ${userId} AND entry_time >= ${since}
      )
      SELECT
        COALESCE(avg(gap_min) FILTER (WHERE gap_min > 0), 48)::int AS avg_gap_min,
        COALESCE(avg(is_loss) FILTER (WHERE gap_min < 25) * 100, 50)::int AS spike_loss_pct
      FROM gaps
    `);

    const row = result.rows[0];
    if (!row) return null;

    // Only trigger if actual frequency is notably higher than average
    const avgPerWindow = windowMinutes / (row.avg_gap_min || 48);
    if (recentTradeCount <= avgPerWindow * 1.5) return null;

    return {
      recentCount: recentTradeCount,
      windowMinutes,
      avgAnalysisMin: row.avg_gap_min,
      lossPct: row.spike_loss_pct
    };
  }
}

/** Singleton */
export const coachingService = new CoachingService();
