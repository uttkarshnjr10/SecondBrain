/**
 * Shared domain types used across the application.
 * These types represent the core business domain of the trading discipline system.
 */

/**
 * User plan tiers
 */
export type UserPlan = 'free' | 'pro' | 'team';

/**
 * Trading direction
 */
export type TradeDirection = 'long' | 'short';

/**
 * Setup types supported by the strategy engine
 */
export type SetupType = 'breakout' | 'breakdown' | 'reversal' | 'continuation' | 'range';

/**
 * Guardian check verdict levels
 */
export type GuardianVerdict = 'GO' | 'WARN' | 'BLOCK';

/**
 * Guardian check severity levels
 */
export type CheckSeverity = 'info' | 'warning' | 'block';

/**
 * Guardian check types - 8 checks in Phase 1 + 4 in Phase 2 + 5 options checks in Phase 3
 */
export type CheckType =
  | 'TIME_WINDOW'
  | 'DAILY_TRADE_COUNT'
  | 'DAILY_LOSS_LIMIT'
  | 'CONSECUTIVE_LOSS_STOP'
  | 'STOP_LOSS_PRESENT'
  | 'REWARD_RATIO'
  | 'SESSION_ACTIVE'
  | 'SKIP_DAY'
  | 'VOLUME_CONFIRMATION'
  | 'ENTRY_QUALITY'
  | 'MARKET_REGIME'
  | 'CORRELATION_RISK'
  | 'IV_RANK_CHECK'
  | 'EXPIRY_PROXIMITY'
  | 'DELTA_EXPOSURE'
  | 'MAX_PREMIUM_RISK'
  | 'THETA_DECAY_ALERT';

/**
 * Behavioral event types for ESS calculation
 */
export type BehavioralEventType =
  | 'CLICK_SPEED'
  | 'TRADE_FREQUENCY'
  | 'LOSS_RECOVERY_SIZING'
  | 'STOP_LOSS_MODIFICATION'
  | 'WIN_STREAK_OVERSIZING'
  | 'CONSECUTIVE_LOSS';

/**
 * Supported broker types
 */
export type BrokerType = 'zerodha' | 'upstox' | 'angel_one';

/**
 * Strategy rulebook structure - parsed from plain English
 * This is the structured format stored in strategies.rules_json
 */
export interface StrategyRules {
  entry_conditions: {
    allowed_start_time: string; // '09:30' — IST 24h format
    allowed_end_time: string; // '11:00'
    setup_types: SetupType[];
    volume_multiplier_min: number; // 1.5 = 1.5× 20-day average volume
  };
  exit_rules: {
    stop_loss_pct: number; // 0.5 = 0.5% below entry
    target_pct: number; // 1.5 = 1.5% above entry
    trailing_stop: boolean;
    stop_never_widen: boolean; // if true, guardian blocks stop loss widening
  };
  session_limits: {
    max_trades_per_day: number;
    max_daily_loss_paise: number; // e.g. 500000 = ₹5000
    consecutive_loss_stop: number; // stop after N consecutive losses
  };
  skip_conditions: {
    skip_days: string[]; // ['monday_open', 'expiry_day', 'budget_day']
    skip_if_vix_above: number | null;
  };
}

/**
 * Instrument type for distinguishing equity and options trades
 */
export type InstrumentType = 'equity' | 'option';

/**
 * Options-specific fields for trade requests
 */
export interface OptionsContext {
  iv_rank: number; // 0-100 percentile
  iv_rank_min?: number; // user's acceptable range min
  iv_rank_max?: number; // user's acceptable range max
  days_to_expiry: number;
  delta: number; // -1 to 1
  theta: number; // daily theta decay in paise
  premium_paid_paise: number; // total premium outlay in paise
}

/**
 * Trade request submitted for guardian evaluation
 */
export interface TradeRequest {
  user_id: string;
  session_id: string;
  instrument: string;
  direction: TradeDirection;
  entry_price: number; // paise
  stop_loss_price: number; // paise
  target_price: number; // paise
  quantity: number;
  setup_type?: SetupType;
  // Timestamp when request was created (for time window check)
  requested_at: Date;
  // Phase 2: Additional context for 12-check guardian
  current_volume?: number;
  avg_volume_20d?: number;
  entry_distance_from_level_pct?: number; // how far entry is from the key level
  recent_candles?: Candle[]; // last 20 candles for regime detection
  // Phase 3: Options support
  instrument_type?: InstrumentType;
  options_context?: OptionsContext;
}

/**
 * Session context for guardian evaluation
 * Contains today's trading statistics
 */
export interface SessionContext {
  session_id: string;
  trades_today: number;
  running_pnl_paise: number; // negative if loss
  consecutive_losses: number;
  last_trade_time: Date | null;
  session_start_time: Date;
  // Phase 2: open positions for correlation risk check
  open_instruments?: string[];
  // Phase 3: options portfolio context
  portfolio_delta?: number; // net delta across all open option positions
  max_portfolio_delta?: number; // user-defined delta cap
}

/**
 * Result of a single guardian check
 */
export interface CheckResult {
  check_type: CheckType;
  passed: boolean;
  severity: CheckSeverity;
  message: string; // Human-readable explanation shown to trader
  metadata?: Record<string, unknown>; // Additional check-specific data
}

/**
 * Complete guardian evaluation result
 */
export interface GuardianDecision {
  verdict: GuardianVerdict;
  risk_score: number; // 0-100, higher = riskier
  checks: CheckResult[];
  blocking_check: CheckType | null; // The check that caused BLOCK verdict
  evaluated_at: Date;
  evaluation_time_ms: number; // Performance tracking — must be < 50ms
}

/**
 * Completed trade record
 */
export interface Trade {
  id: string;
  user_id: string;
  session_id: string;
  instrument: string;
  direction: TradeDirection;
  entry_price: number; // paise
  exit_price: number | null; // paise, null if still open
  quantity: number;
  entry_time: Date;
  exit_time: Date | null;
  pnl_paise: number | null;
  setup_fingerprint: string | null;
  rule_violations_json: CheckResult[];
}

/**
 * Broker adapter interface — implemented by each broker
 */
export interface IBrokerAdapter {
  connect(credentials: BrokerCredentials): Promise<void>;
  getPositions(): Promise<Position[]>;
  getOrderBook(): Promise<Order[]>;
  getHistoricalOHLCV(
    instrument: string,
    interval: string,
    from: Date,
    to: Date
  ): Promise<Candle[]>;
  subscribeToOrderUpdates(callback: (order: Order) => void): void;
  disconnect(): Promise<void>;
}

/**
 * Broker credentials structure
 */
export interface BrokerCredentials {
  broker_type: BrokerType;
  api_key: string;
  api_secret: string;
  // Additional broker-specific fields stored in metadata
  metadata?: Record<string, unknown>;
}

/**
 * Position from broker
 */
export interface Position {
  instrument: string;
  quantity: number;
  average_price: number; // paise
  last_price: number; // paise
  pnl_paise: number;
  side: TradeDirection;
}

/**
 * Order from broker
 */
export interface Order {
  order_id: string;
  instrument: string;
  order_type: string;
  quantity: number;
  price: number; // paise
  filled_quantity: number;
  status: string;
  timestamp: Date;
}

/**
 * OHLCV candle data
 */
export interface Candle {
  timestamp: Date;
  open: number; // paise
  high: number; // paise
  low: number; // paise
  close: number; // paise
  volume: number;
}

/**
 * JWT token payload for access tokens
 */
export interface AccessTokenPayload {
  sub: string;
  email: string;
  plan: UserPlan;
  iat: number;
  exp?: number; // optional — JWT sets this automatically via expiresIn
}

/**
 * JWT token payload for refresh tokens
 */
export interface RefreshTokenPayload {
  sub: string;
  jti: string;
  iat: number;
  exp?: number; // optional — JWT sets this automatically via expiresIn
}

/**
 * Authenticated user context attached to requests
 */
export interface AuthenticatedUser {
  id: string;
  email: string;
  plan: UserPlan;
  timezone: string;
}

/**
 * Daily report structure
 */
export interface DailyReport {
  id: string;
  user_id: string;
  report_date: Date;
  discipline_score: number; // 0-100
  total_trades: number;
  rule_compliance_pct: number;
  report_json: DailyReportData;
  generated_at: Date;
}

/**
 * Detailed daily report data
 */
export interface DailyReportData {
  discipline_breakdown: {
    rule_compliance: number; // 40% weight
    stop_loss_discipline: number; // 35% weight
    session_limit_respect: number; // 25% weight
  };
  trades: TradeQualityBreakdown[];
  violations_summary: {
    total_checks: number;
    checks_passed: number;
    checks_failed: number;
    overrides_used: number;
  };
  session_summary: {
    trades_taken: number;
    win_count: number;
    loss_count: number;
    total_pnl_paise: number;
  };
  action_item: string; // One specific, data-backed improvement for tomorrow
}

/**
 * Trade quality breakdown for daily report
 */
export interface TradeQualityBreakdown {
  trade_id: string;
  instrument: string;
  direction: TradeDirection;
  entry_time: Date;
  pnl_paise: number | null;
  quality_score: number; // 0-100
  violations: CheckResult[];
  process_rating: 'excellent' | 'good' | 'poor';
}

// ─── Phase 2: ESS Types ──────────────────────────────────────────────────────

/**
 * ESS score ranges and labels
 */
export type EssLabel = 'PEAK' | 'GOOD' | 'CAUTION' | 'DANGER' | 'CRISIS';

/**
 * Individual signal score returned by signal calculators
 */
export interface SignalScore {
  score: number;      // 0-1, 1 = calm, 0 = emotional
  raw_value: number;
  label: string;
}

/**
 * User baseline data for trade frequency normalization
 */
export interface UserBaseline {
  avg_trades_per_30min: number;
  avg_position_size: number;
  sessions_count: number;
}

/**
 * Default ESS signal weights — configurable per user after 30 sessions
 */
export const DEFAULT_ESS_WEIGHTS = {
  click_speed: 0.15,
  trade_frequency: 0.20,
  loss_recovery: 0.25,
  stop_loss_movement: 0.20,
  win_streak_oversize: 0.10,
  consecutive_loss: 0.10
} as const;

export type EssSignalKey = keyof typeof DEFAULT_ESS_WEIGHTS;

/**
 * Full ESS computation result
 */
export interface EssResult {
  ess_score: number; // 0-100
  label: EssLabel;
  breakdown: Record<EssSignalKey, number>;
  computed_at: Date;
}

// ─── Phase 2: Backtester Types ───────────────────────────────────────────────

export interface BacktestResult {
  fingerprint: string;
  sample_count: number;
  low_confidence: boolean; // true if sample_count < 20
  win_rate: number; // 0-1
  avg_win_r: number;
  avg_loss_r: number;
  expected_value: number; // win_rate * avg_win_r - loss_rate * avg_loss_r
  max_consecutive_losses: number;
  best_time_bucket: string;
  worst_time_bucket: string;
  performance_by_day: Record<string, number>; // day_of_week → win_rate
}

// ─── Phase 2: Coaching Types ─────────────────────────────────────────────────

export type CoachingTriggerType =
  | 'EARLY_EXIT_WARNING'
  | 'LATE_ENTRY_WARNING'
  | 'STOP_LOSS_MODIFICATION_WARNING'
  | 'FREQUENCY_SPIKE_WARNING'
  | 'POST_LOSS_RUSH_WARNING'
  | 'ESS_DROP_WARNING'
  | 'PERSONAL_BEST_ACHIEVED';

export type CoachingActionTaken = 'ignored' | 'heeded' | 'overridden';

// ─── Phase 2: Pattern Detector Types ─────────────────────────────────────────

export interface DetectedPattern {
  group_key: string;
  group_type: 'time_of_day' | 'day_of_week' | 'ess_range' | 'setup_type';
  group_value: string;
  loss_rate: number;
  sample_count: number;
  description: string;
}

// ─── Phase 2: Market Regime ──────────────────────────────────────────────────

export type MarketRegime = 'trending' | 'choppy' | 'neutral';

// ─── Phase 2: Extended Daily Report ──────────────────────────────────────────

export interface ExtendedDailyReportData extends DailyReportData {
  discipline_breakdown: {
    rule_compliance: number;       // 35%
    stop_loss_discipline: number;  // 20%
    entry_quality: number;         // 15%
    exit_quality: number;          // 20%
    session_limit_respect: number; // 10%
  };
  emotional_timeline: Array<{ timestamp: string; ess_score: number }>;
  coaching_summary: {
    messages_shown: number;
    messages_acknowledged: number;
    most_ignored_trigger: string | null;
  };
  top_pattern: DetectedPattern | null;
  improvement_focus: string; // AI-generated via GPT-4o, max 2 sentences
}

// ─── Phase 3: Team / Desk Types ──────────────────────────────────────────────

export type TeamRole = 'manager' | 'trader';

export interface TeamMemberSummary {
  user_id: string;
  email: string;
  role: TeamRole;
  discipline_score_7d: number | null;
  ess_last: number | null;
  trades_today: number;
  running_pnl_paise: number;
}

export interface TeamDashboard {
  team_id: string;
  team_name: string;
  members: TeamMemberSummary[];
  aggregate: {
    avg_discipline_score: number;
    total_trades_today: number;
    total_pnl_paise: number;
    members_in_danger: number; // ESS < 50
  };
}

// ─── Phase 3: Notification Types ─────────────────────────────────────────────

export type NotificationChannel = 'push' | 'email';

export type NotificationType =
  | 'ESS_DANGER'
  | 'DAILY_REPORT_READY'
  | 'GUARDIAN_BLOCK'
  | 'PATTERN_DETECTED'
  | 'BILLING_PAYMENT_SUCCESS'
  | 'BILLING_PAYMENT_FAILED';

// ─── Phase 3: Billing Types ─────────────────────────────────────────────────

export type BillingProvider = 'razorpay' | 'stripe';

export interface PlanLimits {
  max_trades_per_day: number;
  max_strategies: number;
  has_options_guardian: boolean;
  has_team_mode: boolean;
  has_ess_v2: boolean;
  has_push_notifications: boolean;
}

export const PLAN_LIMITS: Record<UserPlan, PlanLimits> = {
  free: {
    max_trades_per_day: 5,
    max_strategies: 1,
    has_options_guardian: false,
    has_team_mode: false,
    has_ess_v2: false,
    has_push_notifications: false
  },
  pro: {
    max_trades_per_day: 50,
    max_strategies: 10,
    has_options_guardian: true,
    has_team_mode: false,
    has_ess_v2: true,
    has_push_notifications: true
  },
  team: {
    max_trades_per_day: 100,
    max_strategies: 25,
    has_options_guardian: true,
    has_team_mode: true,
    has_ess_v2: true,
    has_push_notifications: true
  }
};
