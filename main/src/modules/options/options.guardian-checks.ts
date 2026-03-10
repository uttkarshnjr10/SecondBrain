import type {
  TradeRequest,
  SessionContext,
  CheckResult,
  StrategyRules
} from '../../shared/types/index.js';

/**
 * Options-specific guardian checks — Phase 3.
 * These 5 checks run only when instrument_type === 'option'.
 * They are appended to the standard 12 checks.
 */

/**
 * IV Rank Check — warns or blocks if IV rank is outside the trader's acceptable range.
 * Default range: 20–80 if not set by the user.
 */
export const checkIvRank = (request: TradeRequest): CheckResult => {
  const ctx = request.options_context;
  if (!ctx) {
    return {
      check_type: 'IV_RANK_CHECK',
      passed: true,
      severity: 'info',
      message: 'Options context not provided — IV rank check skipped',
      metadata: { skipped: true }
    };
  }

  const min = ctx.iv_rank_min ?? 20;
  const max = ctx.iv_rank_max ?? 80;
  const inRange = ctx.iv_rank >= min && ctx.iv_rank <= max;

  return {
    check_type: 'IV_RANK_CHECK',
    passed: inRange,
    severity: inRange ? 'info' : 'warning',
    message: inRange
      ? `IV rank ${ctx.iv_rank} is within acceptable range (${min}–${max})`
      : `IV rank ${ctx.iv_rank} is outside acceptable range (${min}–${max}). Premium may be mispriced.`,
    metadata: { iv_rank: ctx.iv_rank, min, max }
  };
};

/**
 * Expiry Proximity — warns when option is less than 2 days from expiry.
 * Theta decay accelerates dramatically in the final 48 hours.
 */
export const checkExpiryProximity = (request: TradeRequest): CheckResult => {
  const ctx = request.options_context;
  if (!ctx) {
    return {
      check_type: 'EXPIRY_PROXIMITY',
      passed: true,
      severity: 'info',
      message: 'Options context not provided — expiry proximity check skipped',
      metadata: { skipped: true }
    };
  }

  const passed = ctx.days_to_expiry >= 2;

  return {
    check_type: 'EXPIRY_PROXIMITY',
    passed,
    severity: passed ? 'info' : 'warning',
    message: passed
      ? `${ctx.days_to_expiry} days to expiry — sufficient time remaining`
      : `Only ${ctx.days_to_expiry} day(s) to expiry. Theta decay is extreme. Proceed with caution.`,
    metadata: { days_to_expiry: ctx.days_to_expiry, threshold: 2 }
  };
};

/**
 * Delta Exposure — warns when adding this position would push portfolio delta beyond the user's cap.
 */
export const checkDeltaExposure = (
  request: TradeRequest,
  context: SessionContext
): CheckResult => {
  const ctx = request.options_context;
  if (!ctx || context.portfolio_delta == null || context.max_portfolio_delta == null) {
    return {
      check_type: 'DELTA_EXPOSURE',
      passed: true,
      severity: 'info',
      message: 'Delta exposure data not available — check skipped',
      metadata: { skipped: true }
    };
  }

  const positionDelta = ctx.delta * request.quantity;
  const newPortfolioDelta = context.portfolio_delta + positionDelta;
  const passed = Math.abs(newPortfolioDelta) <= context.max_portfolio_delta;

  return {
    check_type: 'DELTA_EXPOSURE',
    passed,
    severity: passed ? 'info' : 'warning',
    message: passed
      ? `Portfolio delta would be ${newPortfolioDelta.toFixed(2)} (cap: ±${context.max_portfolio_delta})`
      : `Portfolio delta would be ${newPortfolioDelta.toFixed(2)}, exceeding ±${context.max_portfolio_delta} cap. Hedge or reduce.`,
    metadata: {
      current_delta: context.portfolio_delta,
      position_delta: positionDelta,
      new_delta: newPortfolioDelta,
      max_delta: context.max_portfolio_delta
    }
  };
};

/**
 * Max Premium Risk — blocks when the total premium outlay exceeds the session's daily loss limit.
 * Prevents catastrophic single-trade risk on options.
 */
export const checkMaxPremiumRisk = (
  request: TradeRequest,
  rules: StrategyRules
): CheckResult => {
  const ctx = request.options_context;
  if (!ctx) {
    return {
      check_type: 'MAX_PREMIUM_RISK',
      passed: true,
      severity: 'info',
      message: 'Options context not provided — premium risk check skipped',
      metadata: { skipped: true }
    };
  }

  const maxLoss = ctx.premium_paid_paise;
  const dailyLossLimit = rules.session_limits.max_daily_loss_paise;
  const passed = maxLoss <= dailyLossLimit;
  const maxLossRupees = maxLoss / 100;
  const limitRupees = dailyLossLimit / 100;

  return {
    check_type: 'MAX_PREMIUM_RISK',
    passed,
    severity: passed ? 'info' : 'block',
    message: passed
      ? `Max premium risk ₹${maxLossRupees.toFixed(0)} within ₹${limitRupees.toFixed(0)} daily limit`
      : `Premium outlay ₹${maxLossRupees.toFixed(0)} exceeds daily loss limit ₹${limitRupees.toFixed(0)}. Reduce position size.`,
    metadata: { premium_paid_paise: maxLoss, max_daily_loss_paise: dailyLossLimit }
  };
};

/**
 * Theta Decay Alert — informational warning when >10% of premium will decay in one day.
 */
export const checkThetaDecay = (request: TradeRequest): CheckResult => {
  const ctx = request.options_context;
  if (!ctx) {
    return {
      check_type: 'THETA_DECAY_ALERT',
      passed: true,
      severity: 'info',
      message: 'Options context not provided — theta decay check skipped',
      metadata: { skipped: true }
    };
  }

  const dailyDecayPct =
    ctx.premium_paid_paise > 0
      ? (Math.abs(ctx.theta) / ctx.premium_paid_paise) * 100
      : 0;
  const passed = dailyDecayPct <= 10;

  return {
    check_type: 'THETA_DECAY_ALERT',
    passed,
    severity: 'info',
    message: passed
      ? `Daily theta decay is ${dailyDecayPct.toFixed(1)}% of premium — acceptable`
      : `Daily theta decay is ${dailyDecayPct.toFixed(1)}% of premium. Time is working against you.`,
    metadata: {
      theta: ctx.theta,
      premium_paid_paise: ctx.premium_paid_paise,
      daily_decay_pct: dailyDecayPct
    }
  };
};
