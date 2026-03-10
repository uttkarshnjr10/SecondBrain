import { describe, it, expect } from 'vitest';
import {
  checkIvRank,
  checkExpiryProximity,
  checkDeltaExposure,
  checkMaxPremiumRisk,
  checkThetaDecay
} from './options.guardian-checks.js';
import type { TradeRequest, SessionContext, StrategyRules } from '../../shared/types/index.js';

const baseRequest: TradeRequest = {
  user_id: 'user-1',
  session_id: 'session-1',
  instrument: 'NIFTY24JAN18000CE',
  direction: 'long',
  entry_price: 15000,
  stop_loss_price: 10000,
  target_price: 25000,
  quantity: 50,
  requested_at: new Date(),
  instrument_type: 'option',
  options_context: {
    iv_rank: 45,
    days_to_expiry: 5,
    delta: 0.5,
    theta: -200,
    premium_paid_paise: 75000
  }
};

const baseRules: StrategyRules = {
  entry_conditions: {
    allowed_start_time: '09:15',
    allowed_end_time: '15:30',
    setup_types: ['breakout'],
    volume_multiplier_min: 1.5
  },
  exit_rules: {
    stop_loss_pct: 0.5,
    target_pct: 1.5,
    trailing_stop: false,
    stop_never_widen: true
  },
  session_limits: {
    max_trades_per_day: 5,
    max_daily_loss_paise: 500000,
    consecutive_loss_stop: 3
  },
  skip_conditions: {
    skip_days: [],
    skip_if_vix_above: null
  }
};

const baseContext: SessionContext = {
  session_id: 'session-1',
  trades_today: 1,
  running_pnl_paise: -10000,
  consecutive_losses: 0,
  last_trade_time: null,
  session_start_time: new Date(),
  portfolio_delta: 2.0,
  max_portfolio_delta: 5.0
};

describe('Options Guardian Checks', () => {
  describe('checkIvRank', () => {
    it('passes when IV rank is within default range', () => {
      const result = checkIvRank(baseRequest);
      expect(result.passed).toBe(true);
      expect(result.check_type).toBe('IV_RANK_CHECK');
    });

    it('fails when IV rank is outside default range', () => {
      const req = {
        ...baseRequest,
        options_context: { ...baseRequest.options_context!, iv_rank: 5 }
      };
      const result = checkIvRank(req);
      expect(result.passed).toBe(false);
      expect(result.severity).toBe('warning');
    });

    it('uses custom IV rank range when provided', () => {
      const req = {
        ...baseRequest,
        options_context: { ...baseRequest.options_context!, iv_rank: 45, iv_rank_min: 50, iv_rank_max: 90 }
      };
      const result = checkIvRank(req);
      expect(result.passed).toBe(false);
    });

    it('skips when options context missing', () => {
      const req = { ...baseRequest, options_context: undefined };
      const result = checkIvRank(req);
      expect(result.passed).toBe(true);
      expect(result.metadata?.skipped).toBe(true);
    });
  });

  describe('checkExpiryProximity', () => {
    it('passes when days to expiry >= 2', () => {
      const result = checkExpiryProximity(baseRequest);
      expect(result.passed).toBe(true);
    });

    it('fails when days to expiry < 2', () => {
      const req = {
        ...baseRequest,
        options_context: { ...baseRequest.options_context!, days_to_expiry: 1 }
      };
      const result = checkExpiryProximity(req);
      expect(result.passed).toBe(false);
      expect(result.severity).toBe('warning');
    });
  });

  describe('checkDeltaExposure', () => {
    it('passes when portfolio delta within cap', () => {
      const result = checkDeltaExposure(baseRequest, baseContext);
      expect(result.passed).toBe(true);
    });

    it('fails when new delta exceeds cap', () => {
      const ctx = { ...baseContext, portfolio_delta: 4.5, max_portfolio_delta: 5.0 };
      const req = {
        ...baseRequest,
        quantity: 50,
        options_context: { ...baseRequest.options_context!, delta: 0.5 }
      };
      // 4.5 + (0.5 * 50) = 29.5 > 5.0
      const result = checkDeltaExposure(req, ctx);
      expect(result.passed).toBe(false);
    });

    it('skips when delta context unavailable', () => {
      const ctx = { ...baseContext, portfolio_delta: undefined, max_portfolio_delta: undefined };
      const result = checkDeltaExposure(baseRequest, ctx);
      expect(result.passed).toBe(true);
      expect(result.metadata?.skipped).toBe(true);
    });
  });

  describe('checkMaxPremiumRisk', () => {
    it('passes when premium within daily loss limit', () => {
      const result = checkMaxPremiumRisk(baseRequest, baseRules);
      expect(result.passed).toBe(true);
    });

    it('blocks when premium exceeds daily loss limit', () => {
      const req = {
        ...baseRequest,
        options_context: { ...baseRequest.options_context!, premium_paid_paise: 600000 }
      };
      const result = checkMaxPremiumRisk(req, baseRules);
      expect(result.passed).toBe(false);
      expect(result.severity).toBe('block');
    });
  });

  describe('checkThetaDecay', () => {
    it('passes when theta decay <= 10% of premium', () => {
      const result = checkThetaDecay(baseRequest);
      // |-200| / 75000 * 100 = 0.27% — passes
      expect(result.passed).toBe(true);
    });

    it('fails when theta decay > 10% of premium', () => {
      const req = {
        ...baseRequest,
        options_context: { ...baseRequest.options_context!, theta: -10000, premium_paid_paise: 50000 }
      };
      // 10000 / 50000 * 100 = 20% — fails
      const result = checkThetaDecay(req);
      expect(result.passed).toBe(false);
    });
  });
});
