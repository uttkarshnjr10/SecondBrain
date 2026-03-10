import type { BehavioralEvent, RuleCheck } from '../../db/schema/index.js';
import type { SignalScore, UserBaseline } from '../../shared/types/index.js';

/**
 * ESS signal calculators — pure functions.
 * Each returns a normalized score 0-1 (1 = calm/good, 0 = emotional/bad).
 */

/**
 * Click speed signal — time from session start to first order intent.
 * < 8 seconds = impulsive (0.1), > 60 seconds = calm (1.0)
 */
export const computeClickSpeedSignal = (
  events: BehavioralEvent[],
  sessionStartTime: Date
): SignalScore => {
  const firstOrderEvent = events
    .filter((e) => e.event_type === 'CLICK_SPEED')
    .sort((a, b) => a.occurred_at.getTime() - b.occurred_at.getTime())[0];

  if (!firstOrderEvent) {
    // No order intent yet — fully calm
    return { score: 1.0, raw_value: -1, label: 'No order intent yet' };
  }

  const secondsToFirstOrder = (firstOrderEvent.occurred_at.getTime() - sessionStartTime.getTime()) / 1000;

  if (secondsToFirstOrder < 8) {
    return { score: 0.1, raw_value: secondsToFirstOrder, label: 'Impulsive — traded within 8s of session start' };
  }
  if (secondsToFirstOrder < 15) {
    return { score: 0.3, raw_value: secondsToFirstOrder, label: 'Hasty entry' };
  }
  if (secondsToFirstOrder < 30) {
    return { score: 0.6, raw_value: secondsToFirstOrder, label: 'Moderate patience' };
  }
  if (secondsToFirstOrder < 60) {
    return { score: 0.8, raw_value: secondsToFirstOrder, label: 'Good patience' };
  }
  return { score: 1.0, raw_value: secondsToFirstOrder, label: 'Excellent patience' };
};

/**
 * Trade frequency signal — trades in last 30min vs personal baseline.
 * > 2× baseline = 0.1, normal = 1.0
 */
export const computeTradeFrequencySignal = (
  events: BehavioralEvent[],
  baseline: UserBaseline
): SignalScore => {
  const thirtyMinAgo = new Date(Date.now() - 30 * 60 * 1000);
  const recentTradeEvents = events.filter(
    (e) => e.event_type === 'TRADE_FREQUENCY' && e.occurred_at >= thirtyMinAgo
  );

  const recentCount = recentTradeEvents.length;
  const baselineCount = baseline.avg_trades_per_30min;

  // No baseline data yet — neutral score
  if (baselineCount <= 0 || baseline.sessions_count < 3) {
    return { score: 0.7, raw_value: recentCount, label: 'Insufficient baseline data' };
  }

  const ratio = recentCount / baselineCount;

  if (ratio > 3) {
    return { score: 0.05, raw_value: ratio, label: `${recentCount} trades — 3×+ above baseline` };
  }
  if (ratio > 2) {
    return { score: 0.1, raw_value: ratio, label: `${recentCount} trades — 2×+ above baseline` };
  }
  if (ratio > 1.5) {
    return { score: 0.4, raw_value: ratio, label: `Trading frequency elevated` };
  }
  if (ratio > 1) {
    return { score: 0.7, raw_value: ratio, label: `Slightly above normal frequency` };
  }
  return { score: 1.0, raw_value: ratio, label: 'Normal trading frequency' };
};

/**
 * Loss recovery signal — position size after a loss vs average size.
 * Oversizing after a loss = low score (revenge trading indicator).
 */
export const computeLossRecoverySignal = (
  trades: Array<{ pnl_paise: number | null; quantity: number; entry_time: Date }>
): SignalScore => {
  if (trades.length < 2) {
    return { score: 1.0, raw_value: 0, label: 'Not enough trades to evaluate' };
  }

  // Sort by entry time
  const sorted = [...trades].sort((a, b) => a.entry_time.getTime() - b.entry_time.getTime());

  // Calculate average position size
  const avgSize = sorted.reduce((sum, t) => sum + t.quantity, 0) / sorted.length;
  if (avgSize <= 0) {
    return { score: 1.0, raw_value: 0, label: 'No position data' };
  }

  // Find trade after most recent loss
  let lastLossIndex = -1;
  for (let i = sorted.length - 1; i >= 0; i--) {
    if (sorted[i]!.pnl_paise !== null && sorted[i]!.pnl_paise! < 0) {
      lastLossIndex = i;
      break;
    }
  }

  // No loss found
  if (lastLossIndex === -1 || lastLossIndex === sorted.length - 1) {
    return { score: 1.0, raw_value: 0, label: 'No recent loss recovery pattern' };
  }

  const tradeAfterLoss = sorted[lastLossIndex + 1]!;
  const sizeRatio = tradeAfterLoss.quantity / avgSize;

  if (sizeRatio > 2) {
    return { score: 0.1, raw_value: sizeRatio, label: `Position 2×+ size after loss — revenge trading likely` };
  }
  if (sizeRatio > 1.5) {
    return { score: 0.3, raw_value: sizeRatio, label: `Position 1.5×+ size after loss` };
  }
  if (sizeRatio > 1.2) {
    return { score: 0.6, raw_value: sizeRatio, label: `Slightly oversized after loss` };
  }
  return { score: 1.0, raw_value: sizeRatio, label: 'Normal sizing after loss' };
};

/**
 * Stop loss movement signal — stop loss modifications / total trades this session.
 * High modification ratio = emotional interference.
 */
export const computeStopLossMovementSignal = (
  checks: RuleCheck[],
  totalTradesThisSession: number
): SignalScore => {
  if (totalTradesThisSession === 0) {
    return { score: 1.0, raw_value: 0, label: 'No trades yet this session' };
  }

  const stopLossModifications = checks.filter(
    (c) => c.check_type === 'STOP_LOSS_PRESENT' && !c.passed
  ).length;

  const ratio = stopLossModifications / totalTradesThisSession;

  if (ratio > 0.5) {
    return { score: 0.1, raw_value: ratio, label: `${stopLossModifications} stop modifications (${Math.round(ratio * 100)}% of trades)` };
  }
  if (ratio > 0.3) {
    return { score: 0.3, raw_value: ratio, label: `Elevated stop loss modifications` };
  }
  if (ratio > 0.1) {
    return { score: 0.6, raw_value: ratio, label: `Some stop loss modifications` };
  }
  return { score: 1.0, raw_value: ratio, label: 'Minimal stop loss modifications' };
};

/**
 * Win streak oversize signal — position size increase after 3+ consecutive wins.
 * Overconfidence leads to outsized losses.
 */
export const computeWinStreakOversizeSignal = (
  trades: Array<{ pnl_paise: number | null; quantity: number; entry_time: Date }>
): SignalScore => {
  if (trades.length < 4) {
    return { score: 1.0, raw_value: 0, label: 'Not enough trades to evaluate' };
  }

  const sorted = [...trades].sort((a, b) => a.entry_time.getTime() - b.entry_time.getTime());

  // Find consecutive wins
  let consecutiveWins = 0;
  let winSizeSum = 0;

  for (let i = sorted.length - 1; i >= 0; i--) {
    const trade = sorted[i]!;
    if (trade.pnl_paise !== null && trade.pnl_paise > 0) {
      consecutiveWins++;
      winSizeSum += trade.quantity;
    } else {
      break;
    }
  }

  if (consecutiveWins < 3) {
    return { score: 1.0, raw_value: consecutiveWins, label: `${consecutiveWins} consecutive wins (below threshold)` };
  }

  const avgOverallSize = sorted.reduce((sum, t) => sum + t.quantity, 0) / sorted.length;

  if (avgOverallSize <= 0) {
    return { score: 1.0, raw_value: 0, label: 'Cannot compute size ratio' };
  }

  // Check if the latest trade in the streak has increased size
  const latestTrade = sorted[sorted.length - 1]!;
  const sizeRatio = latestTrade.quantity / avgOverallSize;

  if (sizeRatio > 1.8) {
    return { score: 0.1, raw_value: sizeRatio, label: `${consecutiveWins} wins → position nearly 2× normal. Overconfidence risk.` };
  }
  if (sizeRatio > 1.4) {
    return { score: 0.3, raw_value: sizeRatio, label: `${consecutiveWins} wins → position elevated` };
  }
  if (sizeRatio > 1.1) {
    return { score: 0.6, raw_value: sizeRatio, label: `Slight size increase on win streak` };
  }
  return { score: 1.0, raw_value: sizeRatio, label: `Win streak with disciplined sizing` };
};

/**
 * Consecutive loss signal — binary: 0.0 if 2+ consecutive losses in session, 1.0 otherwise.
 */
export const computeConsecutiveLossSignal = (
  trades: Array<{ pnl_paise: number | null; entry_time: Date }>
): SignalScore => {
  if (trades.length < 2) {
    return { score: 1.0, raw_value: 0, label: 'Not enough trades' };
  }

  const sorted = [...trades].sort((a, b) => a.entry_time.getTime() - b.entry_time.getTime());

  let consecutiveLosses = 0;
  for (let i = sorted.length - 1; i >= 0; i--) {
    if (sorted[i]!.pnl_paise !== null && sorted[i]!.pnl_paise! < 0) {
      consecutiveLosses++;
    } else {
      break;
    }
  }

  if (consecutiveLosses >= 2) {
    return { score: 0.0, raw_value: consecutiveLosses, label: `${consecutiveLosses} consecutive losses` };
  }

  return { score: 1.0, raw_value: consecutiveLosses, label: `No consecutive loss streak` };
};
