import { randomUUID } from 'crypto';
import { redis, REDIS_KEYS, REDIS_TTL } from '../../config/redis.js';
import { db } from '../../config/database.js';
import { rule_checks } from '../../db/schema/index.js';
import { strategyRepository } from '../strategy/strategy.repository.js';
import { evaluateTradeRequest } from './guardian.engine.js';
import type { EvaluateTradeInput } from './guardian.schema.js';
import type {
  StrategyRules,
  SessionContext,
  GuardianDecision,
  TradeRequest
} from '../../shared/types/index.js';
import {
  BadRequestError,
  NotFoundError
} from '../../shared/errors/app-error.js';

/**
 * Session state stored in Redis during active trading.
 */
interface SessionState {
  session_id: string;
  user_id: string;
  trades_today: number;
  running_pnl_paise: number;
  consecutive_losses: number;
  last_trade_time: string | null;
  session_start_time: string;
}

/**
 * Guardian service — orchestrates strategy loading, session management,
 * and delegates evaluation to the pure engine function.
 */
export class GuardianService {
  /**
   * Load the active strategy rules from Redis (primary) or DB (fallback).
   * During live trading the strategy should always be in Redis.
   * A DB fallback indicates a cache miss that shouldn't happen in normal flow.
   */
  private async loadStrategy(userId: string): Promise<StrategyRules> {
    // Try Redis first — hot path
    const cached = await redis.get(REDIS_KEYS.STRATEGY(userId));
    if (cached) {
      return JSON.parse(cached) as StrategyRules;
    }

    // Fallback to DB — log warning because this shouldn't happen during a session
    console.warn(`[GUARDIAN] Strategy cache miss for user ${userId} — falling back to DB`);

    const strategy = await strategyRepository.findActiveByUserId(userId);
    if (!strategy) {
      throw new NotFoundError('No active strategy found. Create and activate a strategy first.');
    }

    // Re-cache for the remainder of the session
    await redis.setex(
      REDIS_KEYS.STRATEGY(userId),
      REDIS_TTL.STRATEGY_CACHE,
      JSON.stringify(strategy.rules_json)
    );

    return strategy.rules_json as StrategyRules;
  }

  /**
   * Load session context from Redis.
   */
  private async loadSessionContext(userId: string): Promise<SessionContext | null> {
    const raw = await redis.get(REDIS_KEYS.SESSION_STATS(userId));
    if (!raw) return null;

    const state = JSON.parse(raw) as SessionState;
    return {
      session_id: state.session_id,
      trades_today: state.trades_today,
      running_pnl_paise: state.running_pnl_paise,
      consecutive_losses: state.consecutive_losses,
      last_trade_time: state.last_trade_time ? new Date(state.last_trade_time) : null,
      session_start_time: new Date(state.session_start_time)
    };
  }

  /**
   * Evaluate a trade request.
   * Returns the GuardianDecision and fires async logging (never blocks the response).
   */
  async evaluate(userId: string, input: EvaluateTradeInput): Promise<GuardianDecision> {
    const [rules, context] = await Promise.all([
      this.loadStrategy(userId),
      this.loadSessionContext(userId)
    ]);

    if (!context) {
      throw new BadRequestError(
        'No active trading session. Start a session with POST /api/v1/guardian/session/start'
      );
    }

    const tradeRequest: TradeRequest = {
      user_id: userId,
      session_id: context.session_id,
      instrument: input.instrument,
      direction: input.direction,
      entry_price: input.entry_price,
      stop_loss_price: input.stop_loss_price,
      target_price: input.target_price,
      quantity: input.quantity,
      ...(input.setup_type != null && { setup_type: input.setup_type }),
      ...(input.instrument_type != null && { instrument_type: input.instrument_type }),
      ...(input.options_context != null && {
        options_context: {
          iv_rank: input.options_context.iv_rank,
          days_to_expiry: input.options_context.days_to_expiry,
          delta: input.options_context.delta,
          theta: input.options_context.theta,
          premium_paid_paise: input.options_context.premium_paid_paise,
          ...(input.options_context.iv_rank_min != null && { iv_rank_min: input.options_context.iv_rank_min }),
          ...(input.options_context.iv_rank_max != null && { iv_rank_max: input.options_context.iv_rank_max })
        }
      }),
      requested_at: new Date()
    };

    const decision = await evaluateTradeRequest(tradeRequest, rules, context);

    // Async logging — fire and forget, never blocks the evaluation response
    this.logCheckResults(userId, decision).catch((err) => {
      console.error('[GUARDIAN] Failed to log check results:', err);
    });

    return decision;
  }

  /**
   * Log individual check results to rule_checks table asynchronously.
   * Uses a placeholder trade_id since the trade hasn't been placed yet.
   * The actual trade_id is linked when the trade is logged.
   */
  private async logCheckResults(userId: string, decision: GuardianDecision): Promise<void> {
    const checkRows = decision.checks.map((check) => ({
      trade_id: '00000000-0000-0000-0000-000000000000', // Placeholder — linked to real trade later
      user_id: userId,
      check_type: check.check_type,
      passed: check.passed,
      override_used: false,
      failure_reason: check.passed ? null : check.message,
      checked_at: decision.evaluated_at
    }));

    await db.insert(rule_checks).values(checkRows);
  }

  /**
   * Get current session state + today's stats.
   */
  async getSession(userId: string): Promise<SessionContext | null> {
    return this.loadSessionContext(userId);
  }

  /**
   * Start a new trading session.
   * Caches the active strategy in Redis and locks it to prevent mid-session edits.
   */
  async startSession(userId: string): Promise<{ session_id: string; message: string }> {
    // Check for existing active session
    const existing = await this.loadSessionContext(userId);
    if (existing) {
      throw new BadRequestError(
        `Session ${existing.session_id} already active. End it first with POST /api/v1/guardian/session/end`
      );
    }

    // Load and cache the active strategy
    const strategy = await strategyRepository.findActiveByUserId(userId);
    if (!strategy) {
      throw new NotFoundError('No active strategy. Create and activate one before starting a session.');
    }

    const sessionId = randomUUID();
    const now = new Date();

    const sessionState: SessionState = {
      session_id: sessionId,
      user_id: userId,
      trades_today: 0,
      running_pnl_paise: 0,
      consecutive_losses: 0,
      last_trade_time: null,
      session_start_time: now.toISOString()
    };

    // Cache strategy and session state in Redis
    await Promise.all([
      redis.setex(
        REDIS_KEYS.STRATEGY(userId),
        REDIS_TTL.STRATEGY_CACHE,
        JSON.stringify(strategy.rules_json)
      ),
      redis.setex(
        REDIS_KEYS.SESSION_STATS(userId),
        REDIS_TTL.SESSION_STATE,
        JSON.stringify(sessionState)
      )
    ]);

    // Lock strategy to prevent mid-session edits
    await strategyRepository.lockActiveStrategy(userId);

    return {
      session_id: sessionId,
      message: 'Trading session started. Strategy locked. Good luck.'
    };
  }

  /**
   * End the current trading session.
   * Clears Redis session data and unlocks the strategy.
   */
  async endSession(userId: string): Promise<{ message: string }> {
    const context = await this.loadSessionContext(userId);
    if (!context) {
      throw new BadRequestError('No active session to end.');
    }

    // Clear session data from Redis
    await Promise.all([
      redis.del(REDIS_KEYS.STRATEGY(userId)),
      redis.del(REDIS_KEYS.SESSION_STATS(userId))
    ]);

    // Unlock strategy
    await strategyRepository.unlockActiveStrategy(userId);

    return {
      message: `Session ${context.session_id} ended. Strategy unlocked.`
    };
  }

  /**
   * Update session stats after a trade is completed.
   * Called by the trade logging module after recording a trade.
   */
  async updateSessionStats(
    userId: string,
    pnlPaise: number,
    isLoss: boolean
  ): Promise<void> {
    const context = await this.loadSessionContext(userId);
    if (!context) return; // No active session, nothing to update

    const raw = await redis.get(REDIS_KEYS.SESSION_STATS(userId));
    if (!raw) return;

    const state = JSON.parse(raw) as SessionState;

    state.trades_today += 1;
    state.running_pnl_paise += pnlPaise;
    state.consecutive_losses = isLoss ? state.consecutive_losses + 1 : 0;
    state.last_trade_time = new Date().toISOString();

    await redis.setex(
      REDIS_KEYS.SESSION_STATS(userId),
      REDIS_TTL.SESSION_STATE,
      JSON.stringify(state)
    );
  }
}

/**
 * Singleton instance of GuardianService.
 */
export const guardianService = new GuardianService();
