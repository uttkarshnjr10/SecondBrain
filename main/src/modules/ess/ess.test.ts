import { describe, it, expect } from 'vitest';
import {
  computeClickSpeedSignal,
  computeTradeFrequencySignal,
  computeLossRecoverySignal,
  computeStopLossMovementSignal,
  computeWinStreakOversizeSignal,
  computeConsecutiveLossSignal
} from './ess.signals.js';
import { computeEssLocal } from './ess.classifier.js';
import { getEssLabel } from './ess.service.js';
import type { BehavioralEvent, RuleCheck } from '../../db/schema/index.js';
import type { SignalScore, EssSignalKey } from '../../shared/types/index.js';

// ─── Helpers ──────────────────────────────────────────────────────────────────

const makeEvent = (overrides: Partial<BehavioralEvent> = {}): BehavioralEvent => ({
  id: 'test-id',
  user_id: 'user-1',
  session_id: 'session-1',
  event_type: 'CLICK_SPEED',
  value: '0',
  metadata_json: {},
  occurred_at: new Date(),
  ...overrides
});

const makeCheck = (overrides: Partial<RuleCheck> = {}): RuleCheck => ({
  id: 'check-1',
  trade_id: 'trade-1',
  user_id: 'user-1',
  check_type: 'STOP_LOSS_PRESENT',
  passed: true,
  override_used: false,
  failure_reason: null,
  checked_at: new Date(),
  ...overrides
});

const makeTrade = (overrides: Partial<{ pnl_paise: number | null; quantity: number; entry_time: Date }> = {}) => ({
  pnl_paise: null as number | null,
  quantity: 100,
  entry_time: new Date(),
  ...overrides
});

// ─── Click Speed Signal ──────────────────────────────────────────────────────

describe('computeClickSpeedSignal', () => {
  it('returns 1.0 when no order events exist', () => {
    const result = computeClickSpeedSignal([], new Date());
    expect(result.score).toBe(1.0);
  });

  it('returns 0.1 for impulsive entry (<8 seconds)', () => {
    const sessionStart = new Date('2026-03-08T09:15:00Z');
    const events = [makeEvent({
      event_type: 'CLICK_SPEED',
      occurred_at: new Date('2026-03-08T09:15:05Z') // 5 seconds
    })];
    const result = computeClickSpeedSignal(events, sessionStart);
    expect(result.score).toBe(0.1);
  });

  it('returns 1.0 for patient entry (>60 seconds)', () => {
    const sessionStart = new Date('2026-03-08T09:15:00Z');
    const events = [makeEvent({
      event_type: 'CLICK_SPEED',
      occurred_at: new Date('2026-03-08T09:17:00Z') // 120 seconds
    })];
    const result = computeClickSpeedSignal(events, sessionStart);
    expect(result.score).toBe(1.0);
  });
});

// ─── Trade Frequency Signal ──────────────────────────────────────────────────

describe('computeTradeFrequencySignal', () => {
  it('returns neutral score with insufficient baseline', () => {
    const result = computeTradeFrequencySignal([], {
      avg_trades_per_30min: 0,
      avg_position_size: 100,
      sessions_count: 1
    });
    expect(result.score).toBe(0.7);
  });

  it('returns 0.1 when frequency is 2x+ above baseline', () => {
    const now = new Date();
    const events = Array.from({ length: 10 }, (_, i) =>
      makeEvent({
        event_type: 'TRADE_FREQUENCY',
        occurred_at: new Date(now.getTime() - i * 60 * 1000) // 1 per minute, all within 30min
      })
    );
    const result = computeTradeFrequencySignal(events, {
      avg_trades_per_30min: 3,
      avg_position_size: 100,
      sessions_count: 10
    });
    expect(result.score).toBeLessThanOrEqual(0.1);
  });
});

// ─── Loss Recovery Signal ────────────────────────────────────────────────────

describe('computeLossRecoverySignal', () => {
  it('returns 1.0 with fewer than 2 trades', () => {
    const result = computeLossRecoverySignal([makeTrade()]);
    expect(result.score).toBe(1.0);
  });

  it('returns low score when oversizing after loss', () => {
    const result = computeLossRecoverySignal([
      makeTrade({ pnl_paise: 5000, quantity: 100, entry_time: new Date('2026-03-08T09:30:00Z') }),
      makeTrade({ pnl_paise: -3000, quantity: 100, entry_time: new Date('2026-03-08T10:00:00Z') }),
      makeTrade({ pnl_paise: null, quantity: 250, entry_time: new Date('2026-03-08T10:05:00Z') }) // 2.5x after loss
    ]);
    expect(result.score).toBeLessThanOrEqual(0.3);
  });
});

// ─── Stop Loss Movement Signal ───────────────────────────────────────────────

describe('computeStopLossMovementSignal', () => {
  it('returns 1.0 with no trades', () => {
    const result = computeStopLossMovementSignal([], 0);
    expect(result.score).toBe(1.0);
  });

  it('returns low score with high modification ratio', () => {
    const checks = [
      makeCheck({ passed: false }),
      makeCheck({ passed: false }),
      makeCheck({ passed: false })
    ];
    const result = computeStopLossMovementSignal(checks, 4);
    expect(result.score).toBeLessThanOrEqual(0.3);
  });
});

// ─── Consecutive Loss Signal ─────────────────────────────────────────────────

describe('computeConsecutiveLossSignal', () => {
  it('returns 0.0 for 2+ consecutive losses', () => {
    const result = computeConsecutiveLossSignal([
      makeTrade({ pnl_paise: -1000, entry_time: new Date('2026-03-08T09:30:00Z') }),
      makeTrade({ pnl_paise: -2000, entry_time: new Date('2026-03-08T10:00:00Z') })
    ]);
    expect(result.score).toBe(0.0);
  });

  it('returns 1.0 when last trade is a win', () => {
    const result = computeConsecutiveLossSignal([
      makeTrade({ pnl_paise: -1000, entry_time: new Date('2026-03-08T09:30:00Z') }),
      makeTrade({ pnl_paise: 5000, entry_time: new Date('2026-03-08T10:00:00Z') })
    ]);
    expect(result.score).toBe(1.0);
  });
});

// ─── ESS Label ───────────────────────────────────────────────────────────────

describe('getEssLabel', () => {
  it('maps scores to correct labels', () => {
    expect(getEssLabel(90)).toBe('PEAK');
    expect(getEssLabel(75)).toBe('GOOD');
    expect(getEssLabel(55)).toBe('CAUTION');
    expect(getEssLabel(35)).toBe('DANGER');
    expect(getEssLabel(15)).toBe('CRISIS');
  });
});

// ─── Local ESS Computation ───────────────────────────────────────────────────

describe('computeEssLocal', () => {
  it('returns 100 when all signals are 1.0', () => {
    const signals: Record<EssSignalKey, SignalScore> = {
      click_speed: { score: 1.0, raw_value: 60, label: 'calm' },
      trade_frequency: { score: 1.0, raw_value: 1, label: 'normal' },
      loss_recovery: { score: 1.0, raw_value: 1, label: 'normal' },
      stop_loss_movement: { score: 1.0, raw_value: 0, label: 'none' },
      win_streak_oversize: { score: 1.0, raw_value: 1, label: 'normal' },
      consecutive_loss: { score: 1.0, raw_value: 0, label: 'none' }
    };
    const result = computeEssLocal(signals);
    expect(result.ess_score).toBe(100);
  });

  it('returns 0 when all signals are 0.0', () => {
    const signals: Record<EssSignalKey, SignalScore> = {
      click_speed: { score: 0, raw_value: 3, label: 'impulsive' },
      trade_frequency: { score: 0, raw_value: 5, label: 'high' },
      loss_recovery: { score: 0, raw_value: 3, label: 'revenge' },
      stop_loss_movement: { score: 0, raw_value: 1, label: 'high' },
      win_streak_oversize: { score: 0, raw_value: 3, label: 'oversize' },
      consecutive_loss: { score: 0, raw_value: 3, label: 'losing' }
    };
    const result = computeEssLocal(signals);
    expect(result.ess_score).toBe(0);
  });
});
