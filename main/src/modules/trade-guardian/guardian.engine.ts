import type {
  TradeRequest,
  StrategyRules,
  SessionContext,
  GuardianDecision,
  CheckResult,
  CheckType,
  GuardianVerdict,
  CheckSeverity,
  MarketRegime,
  Candle
} from '../../shared/types/index.js';
import { isTimeInRange, isMondayIST, formatTimeIST } from '../../shared/utils/time.js';
import {
  checkIvRank,
  checkExpiryProximity,
  checkDeltaExposure,
  checkMaxPremiumRisk,
  checkThetaDecay
} from '../options/options.guardian-checks.js';

/**
 * Trade Guardian Engine — Pure function, no side effects.
 *
 * Evaluates a trade request against the trader's strategy rules and session context.
 * Runs all 12 checks in parallel for maximum performance (< 50ms target).
 *
 * Verdict logic:
 *   - Any BLOCK-severity check fails → BLOCK
 *   - Any WARNING-severity check fails → WARN
 *   - All pass → GO
 */

/** Risk score weights per severity level */
const RISK_WEIGHTS: Record<CheckSeverity, number> = {
  block: 20,
  warning: 8,
  info: 2
};

// ─── Individual Check Functions ──────────────────────────────────────────────

const checkTimeWindow = (request: TradeRequest, rules: StrategyRules): CheckResult => {
  const { allowed_start_time, allowed_end_time } = rules.entry_conditions;
  const inRange = isTimeInRange(request.requested_at, allowed_start_time, allowed_end_time);
  const currentTime = formatTimeIST(request.requested_at);

  return {
    check_type: 'TIME_WINDOW',
    passed: inRange,
    severity: 'warning',
    message: inRange
      ? `Trade within allowed window (${allowed_start_time} – ${allowed_end_time} IST)`
      : `Trade at ${currentTime} IST is outside allowed window (${allowed_start_time} – ${allowed_end_time} IST)`,
    metadata: { current_time: currentTime, allowed_start_time, allowed_end_time }
  };
};

const checkDailyTradeCount = (rules: StrategyRules, context: SessionContext): CheckResult => {
  const { max_trades_per_day } = rules.session_limits;
  const passed = context.trades_today < max_trades_per_day;

  return {
    check_type: 'DAILY_TRADE_COUNT',
    passed,
    severity: 'block',
    message: passed
      ? `Trade ${context.trades_today + 1} of ${max_trades_per_day} allowed today`
      : `Daily trade limit reached (${context.trades_today}/${max_trades_per_day}). Stop trading.`,
    metadata: { trades_today: context.trades_today, max_trades_per_day }
  };
};

const checkDailyLossLimit = (rules: StrategyRules, context: SessionContext): CheckResult => {
  const { max_daily_loss_paise } = rules.session_limits;
  // running_pnl_paise is negative when losing; the limit is the max acceptable loss
  const passed = context.running_pnl_paise > -max_daily_loss_paise;
  const lossRupees = Math.abs(context.running_pnl_paise) / 100;
  const limitRupees = max_daily_loss_paise / 100;

  return {
    check_type: 'DAILY_LOSS_LIMIT',
    passed,
    severity: 'block',
    message: passed
      ? `Running loss ₹${lossRupees.toFixed(0)} within ₹${limitRupees.toFixed(0)} daily limit`
      : `Daily loss limit breached — ₹${lossRupees.toFixed(0)} exceeds ₹${limitRupees.toFixed(0)} limit. Stop trading.`,
    metadata: { running_pnl_paise: context.running_pnl_paise, max_daily_loss_paise }
  };
};

const checkConsecutiveLossStop = (rules: StrategyRules, context: SessionContext): CheckResult => {
  const { consecutive_loss_stop } = rules.session_limits;
  const passed = context.consecutive_losses < consecutive_loss_stop;

  return {
    check_type: 'CONSECUTIVE_LOSS_STOP',
    passed,
    severity: 'block',
    message: passed
      ? `${context.consecutive_losses} consecutive loss(es), limit is ${consecutive_loss_stop}`
      : `${context.consecutive_losses} consecutive losses hit the ${consecutive_loss_stop}-loss stop. Take a break.`,
    metadata: { consecutive_losses: context.consecutive_losses, consecutive_loss_stop }
  };
};

const checkStopLossPresent = (request: TradeRequest): CheckResult => {
  const passed = request.stop_loss_price > 0;

  return {
    check_type: 'STOP_LOSS_PRESENT',
    passed,
    severity: 'block',
    message: passed
      ? 'Stop loss is set'
      : 'Stop loss must be defined before entering a trade. No naked positions.',
    metadata: { stop_loss_price: request.stop_loss_price }
  };
};

const checkRewardRatio = (request: TradeRequest, rules: StrategyRules): CheckResult => {
  const { target_pct, stop_loss_pct } = rules.exit_rules;
  const requiredRatio = target_pct / stop_loss_pct;

  // Calculate actual R:R from prices
  let actualRatio = 0;
  if (request.direction === 'long') {
    const risk = request.entry_price - request.stop_loss_price;
    const reward = request.target_price - request.entry_price;
    actualRatio = risk > 0 ? reward / risk : 0;
  } else {
    const risk = request.stop_loss_price - request.entry_price;
    const reward = request.entry_price - request.target_price;
    actualRatio = risk > 0 ? reward / risk : 0;
  }

  const passed = actualRatio >= requiredRatio;

  return {
    check_type: 'REWARD_RATIO',
    passed,
    severity: 'warning',
    message: passed
      ? `R:R ${actualRatio.toFixed(1)}:1 meets minimum ${requiredRatio.toFixed(1)}:1`
      : `R:R ${actualRatio.toFixed(1)}:1 is below required ${requiredRatio.toFixed(1)}:1`,
    metadata: { actual_ratio: actualRatio, required_ratio: requiredRatio }
  };
};

const checkSessionActive = (context: SessionContext): CheckResult => {
  // A valid session_id means the session is active
  const passed = !!context.session_id;

  return {
    check_type: 'SESSION_ACTIVE',
    passed,
    severity: 'block',
    message: passed
      ? 'Trading session is active'
      : 'No active trading session. Start a session before placing trades.',
    metadata: { session_id: context.session_id }
  };
};

const checkSkipDay = (request: TradeRequest, rules: StrategyRules): CheckResult => {
  const skipDays = rules.skip_conditions.skip_days;
  const violations: string[] = [];

  if (skipDays.includes('monday_open') && isMondayIST(request.requested_at)) {
    violations.push('Monday open');
  }

  // expiry_day and budget_day require external data (market calendar).
  // Phase 1: flag is informational only — full calendar integration in Phase 2.

  const passed = violations.length === 0;

  return {
    check_type: 'SKIP_DAY',
    passed,
    severity: 'warning',
    message: passed
      ? 'No skip conditions triggered'
      : `Skip condition active: ${violations.join(', ')}. Proceed with caution.`,
    metadata: { skip_days: skipDays, violations }
  };
};

// ─── Phase 2 Check Functions ──────────────────────────────────────────────

/**
 * Check if current volume confirms the setup.
 * Compares current volume against the strategy's minimum multiplier.
 */
const checkVolumeConfirmation = (request: TradeRequest, rules: StrategyRules): CheckResult => {
  if (request.current_volume == null || request.avg_volume_20d == null) {
    return {
      check_type: 'VOLUME_CONFIRMATION',
      passed: true,
      severity: 'warning',
      message: 'Volume data not available — check skipped',
      metadata: { skipped: true }
    };
  }

  const ratio = request.current_volume / (request.avg_volume_20d || 1);
  const required = rules.entry_conditions.volume_multiplier_min;
  const passed = ratio >= required;

  return {
    check_type: 'VOLUME_CONFIRMATION',
    passed,
    severity: 'warning',
    message: passed
      ? `Volume ${ratio.toFixed(1)}× average meets ${required}× requirement`
      : `Volume ${ratio.toFixed(1)}× average is below ${required}× requirement`,
    metadata: { volume_ratio: ratio, required_multiplier: required }
  };
};

/**
 * Check if entry is at the right level with proper confirmation.
 * Flags entries too far from the key price level (e.g., chasing).
 */
const checkEntryQuality = (request: TradeRequest): CheckResult => {
  if (request.entry_distance_from_level_pct == null) {
    return {
      check_type: 'ENTRY_QUALITY',
      passed: true,
      severity: 'warning',
      message: 'Entry level data not available — check skipped',
      metadata: { skipped: true }
    };
  }

  const distance = request.entry_distance_from_level_pct;
  // Entry is poor if more than 0.5% away from the key level
  const passed = distance <= 0.5;

  return {
    check_type: 'ENTRY_QUALITY',
    passed,
    severity: 'warning',
    message: passed
      ? `Entry within ${distance.toFixed(2)}% of key level — good entry`
      : `Entry is ${distance.toFixed(2)}% away from key level — possible chase`,
    metadata: { distance_from_level_pct: distance, threshold: 0.5 }
  };
};

/**
 * Classify market regime from recent candles.
 * Uses 20-period candle body-to-range ratio to determine trending vs choppy.
 */
const classifyRegime = (candles: Candle[]): MarketRegime => {
  if (candles.length < 10) return 'neutral';

  let trendingCount = 0;
  for (const c of candles) {
    const body = Math.abs(c.close - c.open);
    const range = c.high - c.low;
    if (range > 0 && body / range > 0.6) {
      trendingCount++;
    }
  }

  const ratio = trendingCount / candles.length;
  if (ratio >= 0.6) return 'trending';
  if (ratio <= 0.3) return 'choppy';
  return 'neutral';
};

/**
 * Check if current market regime is favorable for the setup type.
 */
const checkMarketRegime = (request: TradeRequest): CheckResult => {
  if (!request.recent_candles || request.recent_candles.length < 10) {
    return {
      check_type: 'MARKET_REGIME',
      passed: true,
      severity: 'warning',
      message: 'Candle data not available — regime check skipped',
      metadata: { skipped: true }
    };
  }

  const regime = classifyRegime(request.recent_candles);

  // Breakout and breakdown work best in trending; range works in choppy
  let favorable = true;
  if (request.setup_type === 'breakout' || request.setup_type === 'breakdown') {
    favorable = regime !== 'choppy';
  } else if (request.setup_type === 'range') {
    favorable = regime !== 'trending';
  }

  return {
    check_type: 'MARKET_REGIME',
    passed: favorable,
    severity: 'warning',
    message: favorable
      ? `Market regime: ${regime} — compatible with ${request.setup_type ?? 'setup'}`
      : `Market regime: ${regime} — unfavorable for ${request.setup_type ?? 'setup'}`,
    metadata: { regime, setup_type: request.setup_type ?? 'unknown' }
  };
};

/**
 * Check for correlation risk across open positions.
 * Flags when the trader is adding to an instrument they already have exposure to.
 */
const checkCorrelationRisk = (request: TradeRequest, context: SessionContext): CheckResult => {
  if (!context.open_instruments || context.open_instruments.length === 0) {
    return {
      check_type: 'CORRELATION_RISK',
      passed: true,
      severity: 'info',
      message: 'No open positions — correlation risk is zero',
      metadata: { open_count: 0 }
    };
  }

  const sameInstrument = context.open_instruments.includes(request.instrument);
  const openCount = context.open_instruments.length;

  return {
    check_type: 'CORRELATION_RISK',
    passed: !sameInstrument,
    severity: 'info',
    message: sameInstrument
      ? `You already have an open position in ${request.instrument}. Adding increases concentration risk.`
      : `${openCount} open position(s) — no duplicate instrument exposure`,
    metadata: { open_instruments: context.open_instruments, duplicate: sameInstrument }
  };
};

// ─── Main Engine ─────────────────────────────────────────────────────────────

/**
 * Evaluate a trade request against strategy rules and session context.
 * All 8 checks run in parallel via Promise.all for sub-50ms execution.
 *
 * @returns GuardianDecision with verdict, risk score, and individual check results
 */
export const evaluateTradeRequest = async (
  request: TradeRequest,
  rules: StrategyRules,
  context: SessionContext
): Promise<GuardianDecision> => {
  const startTime = performance.now();

  // Run all 12 checks in parallel — each check is a synchronous pure function
  // wrapped in Promise.resolve to enable parallel scheduling
  const checks = await Promise.all([
    Promise.resolve(checkTimeWindow(request, rules)),
    Promise.resolve(checkDailyTradeCount(rules, context)),
    Promise.resolve(checkDailyLossLimit(rules, context)),
    Promise.resolve(checkConsecutiveLossStop(rules, context)),
    Promise.resolve(checkStopLossPresent(request)),
    Promise.resolve(checkRewardRatio(request, rules)),
    Promise.resolve(checkSessionActive(context)),
    Promise.resolve(checkSkipDay(request, rules)),
    // Phase 2 checks
    Promise.resolve(checkVolumeConfirmation(request, rules)),
    Promise.resolve(checkEntryQuality(request)),
    Promise.resolve(checkMarketRegime(request)),
    Promise.resolve(checkCorrelationRisk(request, context)),
    // Phase 3: Options checks — only run when instrument_type is 'option'
    ...(request.instrument_type === 'option'
      ? [
          Promise.resolve(checkIvRank(request)),
          Promise.resolve(checkExpiryProximity(request)),
          Promise.resolve(checkDeltaExposure(request, context)),
          Promise.resolve(checkMaxPremiumRisk(request, rules)),
          Promise.resolve(checkThetaDecay(request))
        ]
      : [])
  ]);

  // Determine verdict and blocking check
  let verdict: GuardianVerdict = 'GO';
  let blockingCheck: CheckType | null = null;
  let riskScore = 0;

  for (const check of checks) {
    if (!check.passed) {
      riskScore += RISK_WEIGHTS[check.severity];

      if (check.severity === 'block' && verdict !== 'BLOCK') {
        verdict = 'BLOCK';
        blockingCheck = check.check_type;
      } else if (check.severity === 'warning' && verdict === 'GO') {
        verdict = 'WARN';
      }
    }
  }

  // Clamp risk score to 0-100
  riskScore = Math.min(riskScore, 100);

  const evaluationTimeMs = performance.now() - startTime;

  return {
    verdict,
    risk_score: riskScore,
    checks,
    blocking_check: blockingCheck,
    evaluated_at: new Date(),
    evaluation_time_ms: Math.round(evaluationTimeMs * 100) / 100
  };
};
