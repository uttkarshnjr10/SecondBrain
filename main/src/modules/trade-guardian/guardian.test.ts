import { describe, it, expect } from 'vitest';
import { evaluateTradeRequest } from './guardian.engine.js';
import type { TradeRequest, StrategyRules, SessionContext } from '../../shared/types/index.js';

// ─── Factories ───────────────────────────────────────────────────────────────

const makeRules = (overrides?: Partial<StrategyRules>): StrategyRules => ({
  entry_conditions: {
    allowed_start_time: '09:15',
    allowed_end_time: '15:00',
    setup_types: ['breakout'],
    volume_multiplier_min: 1.5
  },
  exit_rules: {
    stop_loss_pct: 1,
    target_pct: 2,
    trailing_stop: false,
    stop_never_widen: true
  },
  session_limits: {
    max_trades_per_day: 5,
    max_daily_loss_paise: 500000, // ₹5000
    consecutive_loss_stop: 3
  },
  skip_conditions: {
    skip_days: [],
    skip_if_vix_above: null
  },
  ...overrides
});

const makeContext = (overrides?: Partial<SessionContext>): SessionContext => ({
  session_id: 'test-session-001',
  trades_today: 0,
  running_pnl_paise: 0,
  consecutive_losses: 0,
  last_trade_time: null,
  session_start_time: new Date(),
  ...overrides
});

/** Create a trade request at an IST time (hour, minute) today. */
const makeRequest = (overrides?: Partial<TradeRequest>): TradeRequest => {
  // 10:30 IST = 05:00 UTC — well inside 09:15–15:00 IST
  const date = new Date();
  date.setUTCHours(5, 0, 0, 0);

  return {
    user_id: 'user-001',
    session_id: 'test-session-001',
    instrument: 'NIFTY',
    direction: 'long',
    entry_price: 100000, // ₹1000 in paise
    stop_loss_price: 99500, // ₹995
    target_price: 101000, // ₹1010 — R:R 2:1
    quantity: 50,
    setup_type: 'breakout',
    requested_at: date,
    ...overrides
  };
};

// ─── Tests ───────────────────────────────────────────────────────────────────

describe('Guardian Engine — evaluateTradeRequest', () => {
  // ── Happy path ────────────────────────────────────────────────────────────
  it('should return GO when all checks pass', async () => {
    const decision = await evaluateTradeRequest(makeRequest(), makeRules(), makeContext());

    expect(decision.verdict).toBe('GO');
    expect(decision.risk_score).toBe(0);
    expect(decision.blocking_check).toBeNull();
    expect(decision.checks).toHaveLength(12);
    expect(decision.checks.every((c) => c.passed)).toBe(true);
  });

  it('should complete evaluation in under 50ms', async () => {
    const decision = await evaluateTradeRequest(makeRequest(), makeRules(), makeContext());
    expect(decision.evaluation_time_ms).toBeLessThan(50);
  });

  // ── Individual check tests ────────────────────────────────────────────────

  describe('TIME_WINDOW check', () => {
    it('should pass when trade is within allowed window', async () => {
      const decision = await evaluateTradeRequest(makeRequest(), makeRules(), makeContext());
      const check = decision.checks.find((c) => c.check_type === 'TIME_WINDOW')!;
      expect(check.passed).toBe(true);
      expect(check.severity).toBe('warning');
    });

    it('should fail (WARN) when trade is outside allowed window', async () => {
      // 20:00 IST = 14:30 UTC — outside 09:15–15:00
      const lateDate = new Date();
      lateDate.setUTCHours(14, 30, 0, 0);

      const decision = await evaluateTradeRequest(
        makeRequest({ requested_at: lateDate }),
        makeRules(),
        makeContext()
      );

      const check = decision.checks.find((c) => c.check_type === 'TIME_WINDOW')!;
      expect(check.passed).toBe(false);
      expect(check.severity).toBe('warning');
      // Warning-only — should not BLOCK
      expect(decision.verdict).toBe('WARN');
    });
  });

  describe('DAILY_TRADE_COUNT check', () => {
    it('should pass when trades_today < max', async () => {
      const decision = await evaluateTradeRequest(
        makeRequest(),
        makeRules(),
        makeContext({ trades_today: 2 })
      );
      const check = decision.checks.find((c) => c.check_type === 'DAILY_TRADE_COUNT')!;
      expect(check.passed).toBe(true);
    });

    it('should BLOCK when daily trade limit reached', async () => {
      const decision = await evaluateTradeRequest(
        makeRequest(),
        makeRules(),
        makeContext({ trades_today: 5 })
      );
      expect(decision.verdict).toBe('BLOCK');
      const check = decision.checks.find((c) => c.check_type === 'DAILY_TRADE_COUNT')!;
      expect(check.passed).toBe(false);
      expect(check.severity).toBe('block');
      expect(decision.blocking_check).toBe('DAILY_TRADE_COUNT');
    });
  });

  describe('DAILY_LOSS_LIMIT check', () => {
    it('should pass when running loss is within limit', async () => {
      const decision = await evaluateTradeRequest(
        makeRequest(),
        makeRules(),
        makeContext({ running_pnl_paise: -200000 }) // ₹2000 loss, limit ₹5000
      );
      const check = decision.checks.find((c) => c.check_type === 'DAILY_LOSS_LIMIT')!;
      expect(check.passed).toBe(true);
    });

    it('should BLOCK when daily loss limit breached', async () => {
      const decision = await evaluateTradeRequest(
        makeRequest(),
        makeRules(),
        makeContext({ running_pnl_paise: -600000 }) // ₹6000 loss > ₹5000
      );
      expect(decision.verdict).toBe('BLOCK');
      const check = decision.checks.find((c) => c.check_type === 'DAILY_LOSS_LIMIT')!;
      expect(check.passed).toBe(false);
    });
  });

  describe('CONSECUTIVE_LOSS_STOP check', () => {
    it('should pass when consecutive losses below threshold', async () => {
      const decision = await evaluateTradeRequest(
        makeRequest(),
        makeRules(),
        makeContext({ consecutive_losses: 2 })
      );
      const check = decision.checks.find((c) => c.check_type === 'CONSECUTIVE_LOSS_STOP')!;
      expect(check.passed).toBe(true);
    });

    it('should BLOCK when consecutive losses reach stop', async () => {
      const decision = await evaluateTradeRequest(
        makeRequest(),
        makeRules(),
        makeContext({ consecutive_losses: 3 })
      );
      expect(decision.verdict).toBe('BLOCK');
      const check = decision.checks.find((c) => c.check_type === 'CONSECUTIVE_LOSS_STOP')!;
      expect(check.passed).toBe(false);
    });
  });

  describe('STOP_LOSS_PRESENT check', () => {
    it('should pass when stop loss is defined', async () => {
      const decision = await evaluateTradeRequest(makeRequest(), makeRules(), makeContext());
      const check = decision.checks.find((c) => c.check_type === 'STOP_LOSS_PRESENT')!;
      expect(check.passed).toBe(true);
    });

    it('should BLOCK when stop loss is zero', async () => {
      const decision = await evaluateTradeRequest(
        makeRequest({ stop_loss_price: 0 }),
        makeRules(),
        makeContext()
      );
      expect(decision.verdict).toBe('BLOCK');
      const check = decision.checks.find((c) => c.check_type === 'STOP_LOSS_PRESENT')!;
      expect(check.passed).toBe(false);
    });
  });

  describe('REWARD_RATIO check', () => {
    it('should pass when R:R meets minimum', async () => {
      // Entry 1000, SL 995, target 1010 → risk 5, reward 10, R:R = 2:1
      // Required: target_pct/stop_loss_pct = 2/1 = 2:1
      const decision = await evaluateTradeRequest(makeRequest(), makeRules(), makeContext());
      const check = decision.checks.find((c) => c.check_type === 'REWARD_RATIO')!;
      expect(check.passed).toBe(true);
    });

    it('should WARN when R:R is below minimum', async () => {
      // Tight target — R:R < 2
      const decision = await evaluateTradeRequest(
        makeRequest({ target_price: 100200 }), // reward 200 vs risk 500 → R:R 0.4
        makeRules(),
        makeContext()
      );
      const check = decision.checks.find((c) => c.check_type === 'REWARD_RATIO')!;
      expect(check.passed).toBe(false);
      expect(check.severity).toBe('warning');
    });

    it('should compute R:R correctly for short trades', async () => {
      // Short: entry 1000, SL 1005, target 990 → risk 5, reward 10 → R:R 2:1
      const decision = await evaluateTradeRequest(
        makeRequest({
          direction: 'short',
          entry_price: 100000,
          stop_loss_price: 100500,
          target_price: 99000
        }),
        makeRules(),
        makeContext()
      );
      const check = decision.checks.find((c) => c.check_type === 'REWARD_RATIO')!;
      expect(check.passed).toBe(true);
    });
  });

  describe('SESSION_ACTIVE check', () => {
    it('should pass when session_id is present', async () => {
      const decision = await evaluateTradeRequest(makeRequest(), makeRules(), makeContext());
      const check = decision.checks.find((c) => c.check_type === 'SESSION_ACTIVE')!;
      expect(check.passed).toBe(true);
    });

    it('should BLOCK when session_id is empty', async () => {
      const decision = await evaluateTradeRequest(
        makeRequest(),
        makeRules(),
        makeContext({ session_id: '' })
      );
      expect(decision.verdict).toBe('BLOCK');
      const check = decision.checks.find((c) => c.check_type === 'SESSION_ACTIVE')!;
      expect(check.passed).toBe(false);
    });
  });

  describe('SKIP_DAY check', () => {
    it('should pass when no skip days configured', async () => {
      const decision = await evaluateTradeRequest(makeRequest(), makeRules(), makeContext());
      const check = decision.checks.find((c) => c.check_type === 'SKIP_DAY')!;
      expect(check.passed).toBe(true);
    });

    it('should WARN on Monday when monday_open is in skip_days', async () => {
      // Find the next Monday
      const date = new Date();
      const dayOfWeek = date.getUTCDay();
      const daysUntilMonday = (8 - dayOfWeek) % 7 || 7; // next Monday
      const monday = new Date(date);
      monday.setUTCDate(date.getUTCDate() + daysUntilMonday);
      // 10:30 IST = 05:00 UTC
      monday.setUTCHours(5, 0, 0, 0);

      const rules = makeRules({
        skip_conditions: { skip_days: ['monday_open'], skip_if_vix_above: null }
      });

      const decision = await evaluateTradeRequest(makeRequest({ requested_at: monday }), rules, makeContext());
      const check = decision.checks.find((c) => c.check_type === 'SKIP_DAY')!;
      expect(check.passed).toBe(false);
      expect(check.severity).toBe('warning');
    });
  });

  // ── Verdict logic ─────────────────────────────────────────────────────────

  describe('Verdict determination', () => {
    it('should BLOCK when any block-severity check fails', async () => {
      const decision = await evaluateTradeRequest(
        makeRequest({ stop_loss_price: 0 }),
        makeRules(),
        makeContext()
      );
      expect(decision.verdict).toBe('BLOCK');
      expect(decision.blocking_check).toBe('STOP_LOSS_PRESENT');
    });

    it('should WARN when only warning-severity checks fail', async () => {
      // Late time + low R:R = two warnings, but no blocks
      const lateDate = new Date();
      lateDate.setUTCHours(14, 30, 0, 0);

      const decision = await evaluateTradeRequest(
        makeRequest({ requested_at: lateDate, target_price: 100200 }),
        makeRules(),
        makeContext()
      );
      expect(decision.verdict).toBe('WARN');
      expect(decision.blocking_check).toBeNull();
    });

    it('should prioritize BLOCK over WARN when both exist', async () => {
      // No stop loss (block) + late time (warn)
      const lateDate = new Date();
      lateDate.setUTCHours(14, 30, 0, 0);

      const decision = await evaluateTradeRequest(
        makeRequest({ requested_at: lateDate, stop_loss_price: 0 }),
        makeRules(),
        makeContext()
      );
      expect(decision.verdict).toBe('BLOCK');
    });
  });

  // ── Risk score ────────────────────────────────────────────────────────────

  describe('Risk score calculation', () => {
    it('should be 0 when all checks pass', async () => {
      const decision = await evaluateTradeRequest(makeRequest(), makeRules(), makeContext());
      expect(decision.risk_score).toBe(0);
    });

    it('should add 20 per failed block check', async () => {
      // Fail stop loss (block) only
      const decision = await evaluateTradeRequest(
        makeRequest({ stop_loss_price: 0 }),
        makeRules(),
        makeContext()
      );
      expect(decision.risk_score).toBe(20);
    });

    it('should add 8 per failed warning check', async () => {
      // Fail time window (warning) + low R:R (warning)
      const lateDate = new Date();
      lateDate.setUTCHours(14, 30, 0, 0);

      const decision = await evaluateTradeRequest(
        makeRequest({ requested_at: lateDate, target_price: 100200 }),
        makeRules(),
        makeContext()
      );
      expect(decision.risk_score).toBe(16); // 8 + 8
    });

    it('should clamp risk score at 100', async () => {
      // Multiple block + warning failures
      const lateDate = new Date();
      lateDate.setUTCHours(14, 30, 0, 0);

      const decision = await evaluateTradeRequest(
        makeRequest({
          requested_at: lateDate,
          stop_loss_price: 0,
          target_price: 100200
        }),
        makeRules(),
        makeContext({
          session_id: '',
          trades_today: 10,
          running_pnl_paise: -600000,
          consecutive_losses: 5
        })
      );
      expect(decision.risk_score).toBeLessThanOrEqual(100);
    });
  });

  // ── Check completeness ────────────────────────────────────────────────────

  describe('All 12 checks are executed', () => {
    it('should return exactly 12 check results', async () => {
      const decision = await evaluateTradeRequest(makeRequest(), makeRules(), makeContext());
      expect(decision.checks).toHaveLength(12);
    });

    it('should have all expected check types', async () => {
      const decision = await evaluateTradeRequest(makeRequest(), makeRules(), makeContext());
      const types = decision.checks.map((c) => c.check_type).sort();
      expect(types).toEqual([
        'CONSECUTIVE_LOSS_STOP',
        'CORRELATION_RISK',
        'DAILY_LOSS_LIMIT',
        'DAILY_TRADE_COUNT',
        'ENTRY_QUALITY',
        'MARKET_REGIME',
        'REWARD_RATIO',
        'SESSION_ACTIVE',
        'SKIP_DAY',
        'STOP_LOSS_PRESENT',
        'TIME_WINDOW',
        'VOLUME_CONFIRMATION'
      ]);
    });
  });

  // ── Edge cases ────────────────────────────────────────────────────────────

  describe('Edge cases', () => {
    it('should handle zero quantity correctly', async () => {
      const decision = await evaluateTradeRequest(
        makeRequest({ quantity: 0 }),
        makeRules(),
        makeContext()
      );
      // Engine does not validate quantity — that's Zod schema's job
      expect(decision.checks).toHaveLength(12);
    });

    it('should handle identical entry and stop loss (zero risk)', async () => {
      const decision = await evaluateTradeRequest(
        makeRequest({ entry_price: 100000, stop_loss_price: 100000 }),
        makeRules(),
        makeContext()
      );
      const check = decision.checks.find((c) => c.check_type === 'REWARD_RATIO')!;
      // R:R should be 0 when risk is 0 → fails
      expect(check.passed).toBe(false);
    });

    it('should handle exact boundary: trades_today = max - 1', async () => {
      const decision = await evaluateTradeRequest(
        makeRequest(),
        makeRules(),
        makeContext({ trades_today: 4 })
      );
      const check = decision.checks.find((c) => c.check_type === 'DAILY_TRADE_COUNT')!;
      expect(check.passed).toBe(true);
    });

    it('should handle exact boundary: loss exactly at limit', async () => {
      const decision = await evaluateTradeRequest(
        makeRequest(),
        makeRules(),
        makeContext({ running_pnl_paise: -500000 }) // Exactly -₹5000, limit is ₹5000
      );
      const check = decision.checks.find((c) => c.check_type === 'DAILY_LOSS_LIMIT')!;
      // At exact limit: running_pnl_paise > -max_daily_loss_paise → -500000 > -500000 → false → BLOCK
      expect(check.passed).toBe(false);
    });
  });

  // ── Phase 2 checks ────────────────────────────────────────────────────────

  describe('VOLUME_CONFIRMATION check', () => {
    it('should pass when volume meets multiplier requirement', async () => {
      const decision = await evaluateTradeRequest(
        makeRequest({ current_volume: 30000, avg_volume_20d: 15000 }),
        makeRules(),
        makeContext()
      );
      const check = decision.checks.find((c) => c.check_type === 'VOLUME_CONFIRMATION')!;
      expect(check.passed).toBe(true);
    });

    it('should WARN when volume is below requirement', async () => {
      const decision = await evaluateTradeRequest(
        makeRequest({ current_volume: 10000, avg_volume_20d: 15000 }),
        makeRules(),
        makeContext()
      );
      const check = decision.checks.find((c) => c.check_type === 'VOLUME_CONFIRMATION')!;
      expect(check.passed).toBe(false);
      expect(check.severity).toBe('warning');
    });

    it('should skip when volume data not available', async () => {
      const decision = await evaluateTradeRequest(makeRequest(), makeRules(), makeContext());
      const check = decision.checks.find((c) => c.check_type === 'VOLUME_CONFIRMATION')!;
      expect(check.passed).toBe(true);
      expect(check.metadata).toHaveProperty('skipped', true);
    });
  });

  describe('ENTRY_QUALITY check', () => {
    it('should pass when entry is close to key level', async () => {
      const decision = await evaluateTradeRequest(
        makeRequest({ entry_distance_from_level_pct: 0.2 }),
        makeRules(),
        makeContext()
      );
      const check = decision.checks.find((c) => c.check_type === 'ENTRY_QUALITY')!;
      expect(check.passed).toBe(true);
    });

    it('should WARN when entry is too far from key level', async () => {
      const decision = await evaluateTradeRequest(
        makeRequest({ entry_distance_from_level_pct: 1.2 }),
        makeRules(),
        makeContext()
      );
      const check = decision.checks.find((c) => c.check_type === 'ENTRY_QUALITY')!;
      expect(check.passed).toBe(false);
    });
  });

  describe('MARKET_REGIME check', () => {
    const trendingCandles = Array.from({ length: 20 }, (_, i) => ({
      timestamp: new Date(),
      open: 100000 + i * 100,
      high: 100000 + i * 100 + 200,
      low: 100000 + i * 100 - 50,
      close: 100000 + i * 100 + 180, // body/range > 0.6
      volume: 10000
    }));

    const choppyCandles = Array.from({ length: 20 }, (_, i) => ({
      timestamp: new Date(),
      open: 100000 + (i % 2 === 0 ? 100 : -100),
      high: 100500,
      low: 99500,
      close: 100000 + (i % 2 === 0 ? 50 : -50), // body/range < 0.3
      volume: 10000
    }));

    it('should pass for breakout in trending regime', async () => {
      const decision = await evaluateTradeRequest(
        makeRequest({ setup_type: 'breakout', recent_candles: trendingCandles }),
        makeRules(),
        makeContext()
      );
      const check = decision.checks.find((c) => c.check_type === 'MARKET_REGIME')!;
      expect(check.passed).toBe(true);
    });

    it('should WARN for breakout in choppy regime', async () => {
      const decision = await evaluateTradeRequest(
        makeRequest({ setup_type: 'breakout', recent_candles: choppyCandles }),
        makeRules(),
        makeContext()
      );
      const check = decision.checks.find((c) => c.check_type === 'MARKET_REGIME')!;
      expect(check.passed).toBe(false);
    });
  });

  describe('CORRELATION_RISK check', () => {
    it('should pass with no open positions', async () => {
      const decision = await evaluateTradeRequest(makeRequest(), makeRules(), makeContext());
      const check = decision.checks.find((c) => c.check_type === 'CORRELATION_RISK')!;
      expect(check.passed).toBe(true);
    });

    it('should flag duplicate instrument exposure', async () => {
      const decision = await evaluateTradeRequest(
        makeRequest(),
        makeRules(),
        makeContext({ open_instruments: ['NIFTY', 'BANKNIFTY'] })
      );
      const check = decision.checks.find((c) => c.check_type === 'CORRELATION_RISK')!;
      expect(check.passed).toBe(false);
      expect(check.severity).toBe('info');
    });

    it('should pass when instrument is different from open positions', async () => {
      const decision = await evaluateTradeRequest(
        makeRequest({ instrument: 'RELIANCE' }),
        makeRules(),
        makeContext({ open_instruments: ['NIFTY', 'BANKNIFTY'] })
      );
      const check = decision.checks.find((c) => c.check_type === 'CORRELATION_RISK')!;
      expect(check.passed).toBe(true);
    });
  });
});
