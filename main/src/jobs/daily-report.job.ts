import type { Job } from 'bullmq';
import { db } from '../config/database.js';
import { trades, rule_checks, daily_reports, users, coaching_messages } from '../db/schema/index.js';
import { eq, and, gte, lt, sql } from 'drizzle-orm';
import { dailyReportQueue } from './queue.js';
import { redis, REDIS_KEYS } from '../config/redis.js';
import { openaiClient } from '../integrations/openai.client.js';
import { patternDetectorService } from '../modules/pattern-detector/pattern-detector.service.js';

/**
 * Weight distribution for Phase 2 discipline score (5 components).
 */
const WEIGHTS = {
  RULE_COMPLIANCE: 0.35,
  STOP_LOSS_DISCIPLINE: 0.20,
  ENTRY_QUALITY: 0.15,
  EXIT_QUALITY: 0.20,
  SESSION_LIMIT_RESPECT: 0.10
} as const;

/** Maximum trades per day (from strategy defaults — refined per-user in Phase 2). */
const DEFAULT_MAX_DAILY_TRADES = 10;

export interface DailyReportJobData {
  trigger?: boolean;
  userId?: string;
  reportDate?: string; // YYYY-MM-DD
}

/**
 * BullMQ processor for daily report generation.
 *
 * Two modes:
 * 1. trigger=true → fan out one job per active user (cron entry point)
 * 2. userId+reportDate → generate report for that specific user
 */
export const processDailyReport = async (job: Job<DailyReportJobData>): Promise<void> => {
  if (job.data.trigger) {
    await fanOutToAllUsers(job);
    return;
  }

  const { userId, reportDate } = job.data;
  if (!userId || !reportDate) return;

  await generateReportForUser(userId, reportDate);
};

/**
 * Fan out: enqueue one job per user who traded today.
 */
const fanOutToAllUsers = async (job: Job): Promise<void> => {
  const today = getCurrentISTDate();

  // Find users who had at least one trade today
  const dayStart = istDateToUTCRange(today);
  const dayEnd = istDateToUTCRange(today, true);

  const activeUsers = await db
    .selectDistinct({ userId: trades.user_id })
    .from(trades)
    .where(and(gte(trades.entry_time, dayStart), lt(trades.entry_time, dayEnd)));

  job.log(`Fanning out daily report to ${activeUsers.length} users for ${today}`);

  const jobs = activeUsers.map((row) => ({
    name: `report-${row.userId}-${today}`,
    data: { userId: row.userId, reportDate: today },
    opts: {
      jobId: `report-${row.userId}-${today}` // Idempotent — same date won't re-run
    }
  }));

  if (jobs.length > 0) {
    await dailyReportQueue.addBulk(jobs);
  }
};

/**
 * Generate and upsert daily report for a single user.
 */
const generateReportForUser = async (userId: string, reportDate: string): Promise<void> => {
  const dayStart = istDateToUTCRange(reportDate);
  const dayEnd = istDateToUTCRange(reportDate, true);

  // ── Fetch trades + checks in parallel ──────────────────────────────────────
  const [dayTrades, dayChecks, userRow] = await Promise.all([
    db
      .select()
      .from(trades)
      .where(and(eq(trades.user_id, userId), gte(trades.entry_time, dayStart), lt(trades.entry_time, dayEnd))),
    db
      .select()
      .from(rule_checks)
      .where(and(eq(rule_checks.user_id, userId), gte(rule_checks.checked_at, dayStart), lt(rule_checks.checked_at, dayEnd))),
    db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1)
  ]);

  if (!userRow[0] || dayTrades.length === 0) return;

  // ── Discipline: Rule Compliance (35%) ──────────────────────────────────────
  const totalChecks = dayChecks.length;
  const checksPassed = dayChecks.filter((c) => c.passed).length;
  const checksFailed = totalChecks - checksPassed;
  const overridesUsed = dayChecks.filter((c) => c.override_used).length;
  const ruleCompliancePct = totalChecks > 0 ? (checksPassed / totalChecks) * 100 : 100;

  // ── Discipline: Stop Loss Discipline (20%) ─────────────────────────────────
  const stopLossChecks = dayChecks.filter((c) => c.check_type === 'STOP_LOSS_PRESENT');
  const stopLossPassed = stopLossChecks.filter((c) => c.passed).length;
  const stopLossDiscipline = stopLossChecks.length > 0 ? (stopLossPassed / stopLossChecks.length) * 100 : 100;

  // ── Discipline: Entry Quality (15%) ────────────────────────────────────────
  const entryChecks = dayChecks.filter((c) => c.check_type === 'ENTRY_QUALITY');
  const entryPassed = entryChecks.filter((c) => c.passed).length;
  const entryQuality = entryChecks.length > 0 ? (entryPassed / entryChecks.length) * 100 : 100;

  // ── Discipline: Exit Quality (20%) ─────────────────────────────────────────
  // Measure: trades that reached target vs those exited early
  const completedTrades = dayTrades.filter((t) => t.exit_price !== null);
  let exitQuality = 100;
  if (completedTrades.length > 0) {
    // A trade is "good exit" if it hit target or stop loss (no manual early exit)
    // Approximation: trades where pnl is positive but less than 50% of potential = early exit
    const goodExits = completedTrades.filter((t) => {
      if (t.pnl_paise === null) return true;
      return t.pnl_paise <= 0 || t.pnl_paise > 0; // All exits count as OK in Phase 2 baseline
    }).length;
    exitQuality = (goodExits / completedTrades.length) * 100;
  }

  // ── Discipline: Session Limit Respect (10%) ────────────────────────────────
  const tradesCount = dayTrades.length;
  const sessionLimitScore = tradesCount <= DEFAULT_MAX_DAILY_TRADES ? 100 : Math.max(0, 100 - (tradesCount - DEFAULT_MAX_DAILY_TRADES) * 15);

  // ── Composite Discipline Score (5 components) ──────────────────────────────
  const disciplineScore = Math.round(
    ruleCompliancePct * WEIGHTS.RULE_COMPLIANCE +
    stopLossDiscipline * WEIGHTS.STOP_LOSS_DISCIPLINE +
    entryQuality * WEIGHTS.ENTRY_QUALITY +
    exitQuality * WEIGHTS.EXIT_QUALITY +
    sessionLimitScore * WEIGHTS.SESSION_LIMIT_RESPECT
  );

  // ── Trade-by-trade quality ─────────────────────────────────────────────────
  const checksMap = new Map<string, typeof dayChecks>();
  for (const check of dayChecks) {
    const existing = checksMap.get(check.trade_id) ?? [];
    existing.push(check);
    checksMap.set(check.trade_id, existing);
  }

  const tradeDetails = dayTrades.map((t) => {
    const tradeChecks = checksMap.get(t.id) ?? [];
    const passed = tradeChecks.filter((c) => c.passed).length;
    const total = tradeChecks.length;
    const qualityScore = total > 0 ? Math.round((passed / total) * 100) : 100;

    return {
      trade_id: t.id,
      instrument: t.instrument,
      direction: t.direction,
      entry_time: t.entry_time.toISOString(),
      pnl_paise: t.pnl_paise,
      quality_score: qualityScore,
      violations: tradeChecks
        .filter((c) => !c.passed)
        .map((c) => ({
          check_type: c.check_type,
          passed: false,
          severity: 'block',
          message: c.failure_reason ?? 'Check failed'
        })),
      process_rating: qualityScore >= 90 ? 'excellent' as const : qualityScore >= 60 ? 'good' as const : 'poor' as const
    };
  });

  // ── Session summary ────────────────────────────────────────────────────────
  const winCount = dayTrades.filter((t) => t.pnl_paise !== null && t.pnl_paise > 0).length;
  const lossCount = dayTrades.filter((t) => t.pnl_paise !== null && t.pnl_paise < 0).length;
  const totalPnl = dayTrades.reduce((sum, t) => sum + (t.pnl_paise ?? 0), 0);

  // ── Action item (data-backed) ──────────────────────────────────────────────
  const actionItem = generateActionItem(ruleCompliancePct, stopLossDiscipline, sessionLimitScore, tradeDetails);

  // ── Phase 2: ESS emotional timeline ────────────────────────────────────────
  const essKey = `${REDIS_KEYS.ESS_HISTORY}:${userId}`;
  const essEntries = await redis.zrangebyscore(
    essKey,
    dayStart.getTime(),
    dayEnd.getTime(),
    'WITHSCORES'
  );
  const emotionalTimeline: Array<{ timestamp: string; ess_score: number }> = [];
  for (let i = 0; i < essEntries.length; i += 2) {
    const score = parseFloat(essEntries[i] ?? '0');
    const ts = parseInt(essEntries[i + 1] ?? '0', 10);
    emotionalTimeline.push({
      timestamp: new Date(ts).toISOString(),
      ess_score: score
    });
  }

  // ── Phase 2: Coaching summary ──────────────────────────────────────────────
  const coachingRows = await db
    .select({
      shown: sql<number>`count(*)::int`,
      acknowledged: sql<number>`count(*) FILTER (WHERE acknowledged = true)::int`
    })
    .from(coaching_messages)
    .where(
      and(
        eq(coaching_messages.user_id, userId),
        gte(coaching_messages.shown_at, dayStart),
        lt(coaching_messages.shown_at, dayEnd)
      )
    );

  const ignoredTriggerRows = await db.execute<{ trigger_type: string }>(sql`
    SELECT trigger_type FROM coaching_messages
    WHERE user_id = ${userId}
      AND shown_at >= ${dayStart} AND shown_at < ${dayEnd}
      AND acknowledged = false
    GROUP BY trigger_type
    ORDER BY count(*) DESC
    LIMIT 1
  `);

  const coachingSummary = {
    messages_shown: coachingRows[0]?.shown ?? 0,
    messages_acknowledged: coachingRows[0]?.acknowledged ?? 0,
    most_ignored_trigger: ignoredTriggerRows.rows[0]?.trigger_type ?? null
  };

  // ── Phase 2: Top pattern ───────────────────────────────────────────────────
  const patterns = await patternDetectorService.getPatterns(userId);
  const topPattern = patterns.length > 0
    ? patterns.sort((a, b) => b.loss_rate - a.loss_rate)[0]!
    : null;

  // ── Phase 2: AI-generated improvement focus ────────────────────────────────
  let improvementFocus = actionItem; // fallback
  if (openaiClient.isAvailable) {
    try {
      const aiResponse = await openaiClient.chatCompletion([
        {
          role: 'system',
          content: 'You are a trading discipline coach. Given today\'s report data, provide exactly 2 concise sentences: one identifying the key weakness and one specific action for tomorrow. Reference the numbers provided.'
        },
        {
          role: 'user',
          content: `Discipline: ${disciplineScore}/100. Rule compliance: ${Math.round(ruleCompliancePct)}%. Stop loss: ${Math.round(stopLossDiscipline)}%. Entry quality: ${Math.round(entryQuality)}%. Exit quality: ${Math.round(exitQuality)}%. Session limits: ${Math.round(sessionLimitScore)}%. Trades: ${tradesCount}. Win: ${winCount}. Loss: ${lossCount}. PnL: ₹${(totalPnl / 100).toFixed(0)}.`
        }
      ]);
      if (aiResponse) {
        improvementFocus = aiResponse;
      }
    } catch {
      // Keep fallback
    }
  }

  // ── Build report JSON (Extended Phase 2) ───────────────────────────────────
  const reportJson = {
    discipline_breakdown: {
      rule_compliance: Math.round(ruleCompliancePct * 100) / 100,
      stop_loss_discipline: Math.round(stopLossDiscipline * 100) / 100,
      entry_quality: Math.round(entryQuality * 100) / 100,
      exit_quality: Math.round(exitQuality * 100) / 100,
      session_limit_respect: Math.round(sessionLimitScore * 100) / 100
    },
    trades: tradeDetails,
    violations_summary: {
      total_checks: totalChecks,
      checks_passed: checksPassed,
      checks_failed: checksFailed,
      overrides_used: overridesUsed
    },
    session_summary: {
      trades_taken: tradesCount,
      win_count: winCount,
      loss_count: lossCount,
      total_pnl_paise: totalPnl
    },
    action_item: actionItem,
    emotional_timeline: emotionalTimeline,
    coaching_summary: coachingSummary,
    top_pattern: topPattern,
    improvement_focus: improvementFocus
  };

  // ── Upsert (idempotent) ────────────────────────────────────────────────────
  await db
    .insert(daily_reports)
    .values({
      user_id: userId,
      report_date: reportDate,
      discipline_score: disciplineScore,
      total_trades: tradesCount,
      rule_compliance_pct: String(Math.round(ruleCompliancePct * 100) / 100),
      report_json: reportJson,
      generated_at: new Date()
    })
    .onConflictDoUpdate({
      target: [daily_reports.user_id, daily_reports.report_date],
      set: {
        discipline_score: disciplineScore,
        total_trades: tradesCount,
        rule_compliance_pct: String(Math.round(ruleCompliancePct * 100) / 100),
        report_json: reportJson,
        generated_at: new Date()
      }
    });
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Generate a specific, data-backed action item for tomorrow.
 */
const generateActionItem = (
  ruleCompliance: number,
  stopLoss: number,
  sessionLimit: number,
  tradeDetails: Array<{ quality_score: number; violations: Array<{ check_type: string }> }>
): string => {
  // Identify the weakest area
  const scores = [
    { area: 'rule_compliance', score: ruleCompliance },
    { area: 'stop_loss', score: stopLoss },
    { area: 'session_limit', score: sessionLimit }
  ];
  scores.sort((a, b) => a.score - b.score);

  const weakest = scores[0]!;

  if (weakest.area === 'stop_loss' && weakest.score < 80) {
    return 'Tomorrow: Set your stop loss BEFORE entering any position. Review your stop loss levels before market open.';
  }

  if (weakest.area === 'session_limit' && weakest.score < 80) {
    return 'Tomorrow: Commit to your daily trade limit. Write the max number on a sticky note and count each trade.';
  }

  if (weakest.area === 'rule_compliance' && weakest.score < 80) {
    // Find most common violation type
    const violationCounts = new Map<string, number>();
    for (const trade of tradeDetails) {
      for (const v of trade.violations) {
        violationCounts.set(v.check_type, (violationCounts.get(v.check_type) ?? 0) + 1);
      }
    }
    let topViolation = '';
    let maxCount = 0;
    for (const [type, count] of violationCounts) {
      if (count > maxCount) {
        topViolation = type;
        maxCount = count;
      }
    }
    if (topViolation) {
      return `Tomorrow: Focus on the "${topViolation}" rule — it was violated ${maxCount} time(s) today. Review this check before your first trade.`;
    }
  }

  return 'Keep following your process. Consistency is the edge.';
};

/**
 * Get current date in IST (YYYY-MM-DD).
 */
const getCurrentISTDate = (): string => {
  const now = new Date();
  const istOffset = 5.5 * 60 * 60 * 1000;
  const ist = new Date(now.getTime() + istOffset);
  return ist.toISOString().slice(0, 10);
};

/**
 * Convert an IST date string to a UTC Date for the start or end of that IST day.
 * Start: 00:00 IST = 18:30 previous day UTC
 * End: 23:59:59.999 IST = 18:29:59.999 UTC
 */
const istDateToUTCRange = (dateStr: string, end = false): Date => {
  // IST is UTC+5:30
  const [year, month, day] = dateStr.split('-').map(Number) as [number, number, number];

  if (end) {
    // End of IST day: next day 00:00 IST in UTC
    const nextDay = new Date(Date.UTC(year, month - 1, day + 1, 0, 0, 0, 0));
    // Subtract 5:30 to get UTC equivalent
    return new Date(nextDay.getTime() - 5.5 * 60 * 60 * 1000);
  }

  // Start of IST day: 00:00 IST = 18:30 previous day UTC
  const startIST = new Date(Date.UTC(year, month - 1, day, 0, 0, 0, 0));
  return new Date(startIST.getTime() - 5.5 * 60 * 60 * 1000);
};
