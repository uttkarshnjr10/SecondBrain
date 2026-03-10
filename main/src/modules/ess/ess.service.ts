import { redis, REDIS_KEYS, REDIS_TTL } from '../../config/redis.js';
import { db } from '../../config/database.js';
import { behavioral_events, rule_checks, trades } from '../../db/schema/index.js';
import { eq, and, gte } from 'drizzle-orm';
import {
  computeClickSpeedSignal,
  computeTradeFrequencySignal,
  computeLossRecoverySignal,
  computeStopLossMovementSignal,
  computeWinStreakOversizeSignal,
  computeConsecutiveLossSignal
} from './ess.signals.js';
import { classifyEss } from './ess.classifier.js';
import type { EssResult, EssLabel, EssSignalKey, SignalScore, UserBaseline } from '../../shared/types/index.js';

/**
 * ESS service — orchestrates signal collection + score computation.
 * Recomputed every 30 seconds during an active session.
 */
export class EssService {
  /**
   * Compute the current ESS for a user's active session.
   * Collects data from DB/Redis, runs 6 signal calculators, and returns the score.
   */
  async computeEss(userId: string, sessionId: string): Promise<EssResult | null> {
    // Load session start time from Redis
    const sessionRaw = await redis.get(REDIS_KEYS.SESSION_STATS(userId));
    if (!sessionRaw) return null;

    const session = JSON.parse(sessionRaw) as {
      session_start_time: string;
      trades_today: number;
    };
    const sessionStart = new Date(session.session_start_time);

    // Fetch data in parallel
    const [events, sessionTrades, sessionChecks, baseline] = await Promise.all([
      db
        .select()
        .from(behavioral_events)
        .where(and(
          eq(behavioral_events.user_id, userId),
          eq(behavioral_events.session_id, sessionId),
          gte(behavioral_events.occurred_at, sessionStart)
        )),
      db
        .select()
        .from(trades)
        .where(and(
          eq(trades.user_id, userId),
          eq(trades.session_id, sessionId)
        )),
      db
        .select()
        .from(rule_checks)
        .where(and(
          eq(rule_checks.user_id, userId),
          gte(rule_checks.checked_at, sessionStart)
        )),
      this.getUserBaseline(userId)
    ]);

    // Compute all 6 signals
    const signals: Record<EssSignalKey, SignalScore> = {
      click_speed: computeClickSpeedSignal(events, sessionStart),
      trade_frequency: computeTradeFrequencySignal(events, baseline),
      loss_recovery: computeLossRecoverySignal(sessionTrades),
      stop_loss_movement: computeStopLossMovementSignal(sessionChecks, session.trades_today),
      win_streak_oversize: computeWinStreakOversizeSignal(sessionTrades),
      consecutive_loss: computeConsecutiveLossSignal(sessionTrades)
    };

    // Classify ESS (Python service or local fallback)
    const { ess_score, breakdown } = await classifyEss(signals);
    const label = getEssLabel(ess_score);

    // Store in Redis sorted set for timeline
    const now = Date.now();
    const historyKey = REDIS_KEYS.ESS_HISTORY(userId, sessionId);
    await redis.zadd(historyKey, now, String(ess_score));
    await redis.expire(historyKey, REDIS_TTL.ESS_HISTORY);

    // Store current ESS in the session key
    await redis.set(
      REDIS_KEYS.ESS(userId, sessionId),
      JSON.stringify({ ess_score, label, breakdown, computed_at: new Date().toISOString() }),
      'EX',
      REDIS_TTL.SESSION_STATE
    );

    return {
      ess_score,
      label,
      breakdown,
      computed_at: new Date()
    };
  }

  /**
   * Get the current ESS from Redis (cached, no recompute).
   */
  async getCurrentEss(userId: string, sessionId: string): Promise<EssResult | null> {
    const raw = await redis.get(REDIS_KEYS.ESS(userId, sessionId));
    if (!raw) return null;
    return JSON.parse(raw) as EssResult;
  }

  /**
   * Get ESS history for a session. Returns array of { timestamp, ess_score }.
   */
  async getEssHistory(
    userId: string,
    sessionId: string
  ): Promise<Array<{ timestamp: string; ess_score: number }>> {
    const historyKey = REDIS_KEYS.ESS_HISTORY(userId, sessionId);
    const entries = await redis.zrangebyscore(historyKey, '-inf', '+inf', 'WITHSCORES');

    const result: Array<{ timestamp: string; ess_score: number }> = [];
    // entries = [value, score, value, score, ...]
    for (let i = 0; i < entries.length; i += 2) {
      const essScore = parseInt(entries[i]!, 10);
      const timestamp = parseInt(entries[i + 1]!, 10);
      result.push({
        timestamp: new Date(timestamp).toISOString(),
        ess_score: essScore
      });
    }

    return result;
  }

  /**
   * Check if ESS danger alert should be emitted.
   * Returns the alert level if a new alert should fire, null otherwise.
   */
  async checkDangerAlert(
    userId: string,
    sessionId: string,
    essScore: number
  ): Promise<'danger' | 'crisis' | null> {
    if (essScore >= 35) return null;

    const alertKey = REDIS_KEYS.ESS_DANGER_ALERTED(userId, sessionId);
    const previousLevel = await redis.get(alertKey);

    if (essScore < 20 && previousLevel !== 'crisis') {
      await redis.set(alertKey, 'crisis', 'EX', REDIS_TTL.ESS_DANGER_ALERT);
      return 'crisis';
    }

    if (essScore < 35 && !previousLevel) {
      await redis.set(alertKey, 'danger', 'EX', REDIS_TTL.ESS_DANGER_ALERT);
      return 'danger';
    }

    return null;
  }

  /**
   * Load user baseline (average trades per 30min, average position size).
   * Computed from historical data. Returns defaults if insufficient data.
   */
  private async getUserBaseline(userId: string): Promise<UserBaseline> {
    // Check Redis cache first
    const cacheKey = `baseline:${userId}`;
    const cached = await redis.get(cacheKey);
    if (cached) {
      return JSON.parse(cached) as UserBaseline;
    }

    // Compute from the last 30 days of trades
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const recentTrades = await db
      .select()
      .from(trades)
      .where(and(
        eq(trades.user_id, userId),
        gte(trades.entry_time, thirtyDaysAgo)
      ));

    if (recentTrades.length < 10) {
      return { avg_trades_per_30min: 2, avg_position_size: 100, sessions_count: 0 };
    }

    // Calculate average position size
    const avgSize = recentTrades.reduce((sum, t) => sum + t.quantity, 0) / recentTrades.length;

    // Calculate unique sessions
    const uniqueSessions = new Set(recentTrades.map((t) => t.session_id));
    const sessionsCount = uniqueSessions.size;

    // Estimate avg trades per 30 min (total trades / total session-hours * 0.5)
    const avgTradesPer30min = sessionsCount > 0
      ? (recentTrades.length / sessionsCount) / 12 // ~12 30-min blocks in 6hr session
      : 2;

    const baseline: UserBaseline = {
      avg_trades_per_30min: Math.max(1, avgTradesPer30min),
      avg_position_size: avgSize,
      sessions_count: sessionsCount
    };

    // Cache for 1 hour
    await redis.set(cacheKey, JSON.stringify(baseline), 'EX', 3600);

    return baseline;
  }
}

/**
 * Map ESS score to label.
 */
export const getEssLabel = (score: number): EssLabel => {
  if (score >= 85) return 'PEAK';
  if (score >= 70) return 'GOOD';
  if (score >= 50) return 'CAUTION';
  if (score >= 30) return 'DANGER';
  return 'CRISIS';
};

/** Singleton */
export const essService = new EssService();
