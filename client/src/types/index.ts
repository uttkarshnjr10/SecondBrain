// ─── User ───
export type UserPlan = 'free' | 'pro' | 'team';

// ─── Trading ───
export type TradeDirection = 'long' | 'short';
export type SetupType = 'breakout' | 'breakdown' | 'reversal' | 'continuation' | 'range';
export type InstrumentType = 'equity' | 'option';

// ─── Guardian ───
export type GuardianVerdict = 'GO' | 'WARN' | 'BLOCK';
export type CheckSeverity = 'info' | 'warning' | 'block';
export type CheckType =
  | 'TIME_WINDOW' | 'DAILY_TRADE_COUNT' | 'DAILY_LOSS_LIMIT'
  | 'CONSECUTIVE_LOSS_STOP' | 'STOP_LOSS_PRESENT' | 'REWARD_RATIO'
  | 'SESSION_ACTIVE' | 'SKIP_DAY'
  | 'VOLUME_CONFIRMATION' | 'ENTRY_QUALITY' | 'MARKET_REGIME' | 'CORRELATION_RISK'
  | 'IV_RANK_CHECK' | 'EXPIRY_PROXIMITY' | 'DELTA_EXPOSURE'
  | 'MAX_PREMIUM_RISK' | 'THETA_DECAY_ALERT';

// ─── ESS ───
export type EssLabel = 'PEAK' | 'GOOD' | 'CAUTION' | 'DANGER' | 'CRISIS';

// ─── Coaching ───
export type CoachingTrigger =
  | 'EARLY_EXIT_WARNING' | 'LATE_ENTRY_WARNING'
  | 'STOP_LOSS_MODIFICATION_WARNING' | 'FREQUENCY_SPIKE_WARNING'
  | 'POST_LOSS_RUSH_WARNING' | 'ESS_DROP_WARNING' | 'PERSONAL_BEST_ACHIEVED';
export type CoachingAction = 'ignored' | 'heeded' | 'overridden';

// ─── Team ───
export type TeamRole = 'manager' | 'trader';

// ─── Billing ───
export type BillingProvider = 'razorpay' | 'stripe';
export type BillingPlan = 'pro' | 'team';

// ─── Skip Days ───
export type SkipDay = 'monday_open' | 'expiry_day' | 'budget_day' | 'event_day';

// ─── Notification ───
export type NotificationType =
  | 'ESS_DANGER' | 'DAILY_REPORT_READY' | 'GUARDIAN_BLOCK'
  | 'PATTERN_DETECTED' | 'BILLING_PAYMENT_SUCCESS' | 'BILLING_PAYMENT_FAILED';

// ━━━━━━━━━━━━━ Interfaces ━━━━━━━━━━━━━

export interface User {
  id: string;
  email: string;
  plan: UserPlan;
  timezone: string;
  broker_connected: boolean;
  broker_type?: 'zerodha' | 'upstox' | 'angel_one' | null;
  broker_connected_at?: string | null;
  created_at: string;
}

export interface AuthResponse {
  user: User;
  accessToken: string;
}

// ─── Broker ───
export type BrokerType = 'zerodha' | 'upstox' | 'angel_one';

export interface BrokerStatus {
  connected: boolean;
  broker_type: BrokerType | null;
  connected_at: string | null;
}

export interface BrokerAuthUrl {
  auth_url: string;
}

export type BrokerAvailability = Record<BrokerType, boolean>;

export interface AngelOneConnectInput {
  client_code: string;
  password: string;
  totp: string;
}

// ─── Strategy ───
export interface StrategyRules {
  entry_conditions: {
    allowed_start_time: string;
    allowed_end_time: string;
    setup_types: SetupType[];
    volume_multiplier_min: number;
  };
  exit_rules: {
    stop_loss_pct: number;
    target_pct: number;
    trailing_stop: boolean;
    stop_never_widen: boolean;
  };
  session_limits: {
    max_trades_per_day: number;
    max_daily_loss_paise: number;
    consecutive_loss_stop: number;
  };
  skip_conditions: {
    skip_days: SkipDay[];
    skip_if_vix_above: number | null;
  };
}

export interface Strategy {
  id: string;
  user_id: string;
  name: string;
  version: number;
  rules_json: StrategyRules;
  raw_text: string | null;
  is_active: boolean;
  is_locked: boolean;
  created_at: string;
}

export interface ParseResult {
  rules_json: StrategyRules;
  confidence: number;
  warnings: string[];
  ambiguities: string[];
  degraded_mode: boolean;
  validation: {
    qualifying_setups_last_30_days: number;
    warning: string | null;
  } | null;
}

// ─── Guardian ───
export interface CheckResult {
  check_type: CheckType;
  passed: boolean;
  severity: CheckSeverity;
  message: string;
  metadata?: Record<string, unknown>;
}

export interface GuardianDecision {
  verdict: GuardianVerdict;
  risk_score: number;
  checks: CheckResult[];
  blocking_check: CheckType | null;
  evaluated_at: string;
  evaluation_time_ms: number;
}

export interface SessionContext {
  session_id: string;
  trades_today: number;
  running_pnl_paise: number;
  consecutive_losses: number;
  last_trade_time: string | null;
  session_start_time: string;
  open_instruments?: string[];
  portfolio_delta?: number;
  max_portfolio_delta?: number;
}

// ─── Trade ───
export interface RuleViolation {
  check_type: string;
  passed: boolean;
  severity: string;
  message: string;
}

export interface Trade {
  id: string;
  session_id: string;
  user_id: string;
  instrument: string;
  direction: TradeDirection;
  entry_price: number;
  exit_price: number | null;
  quantity: number;
  entry_time: string;
  exit_time: string | null;
  pnl_paise: number | null;
  setup_type: SetupType | null;
  rule_violations: RuleViolation[];
  created_at: string;
}

// ─── Backtester ───
export interface BacktestResult {
  fingerprint: string;
  sample_count: number;
  low_confidence: boolean;
  win_rate: number;
  avg_win_r: number;
  avg_loss_r: number;
  expected_value: number;
  max_consecutive_losses: number;
  best_time_bucket: string;
  worst_time_bucket: string;
  performance_by_day: Record<string, number>;
}

// ─── ESS ───
export interface EssBreakdown {
  click_speed: number;
  trade_frequency: number;
  loss_recovery: number;
  stop_loss_movement: number;
  win_streak_oversize: number;
  consecutive_loss: number;
}

export interface EssResult {
  ess_score: number;
  label: EssLabel;
  breakdown: EssBreakdown;
  computed_at: string;
}

// ─── Coaching ───
export interface CoachingMessage {
  id: string;
  session_id: string;
  trigger_type: CoachingTrigger;
  message: string;
  shown_at: string;
  acknowledged_at: string | null;
  action_taken: CoachingAction | null;
}

// ─── Pattern Detector ───
export interface DetectedPattern {
  group_key: string;
  group_type: 'time_of_day' | 'day_of_week' | 'ess_range' | 'setup_type';
  group_value: string;
  loss_rate: number;
  sample_count: number;
  description: string;
}

// ─── Team ───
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
    members_in_danger: number;
  };
}

// ─── Daily Report ───
export interface DailyReport {
  discipline_breakdown: {
    rule_compliance: number;
    stop_loss_discipline: number;
    session_limit_respect: number;
  };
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
  action_item: string;
}

// ─── Health ───
export interface HealthResponse {
  status: 'ok' | 'degraded';
  timestamp: string;
  uptime: number;
  dependencies: {
    database: 'ok' | 'down';
    redis: 'ok' | 'down';
  };
}

// ─── API Error ───
export interface ApiError {
  error: string;
  context?: Record<string, unknown>;
  details?: Array<{ path: string; message: string }>;
}

// ─── Notification Preferences ───
export interface NotificationPreferences {
  ess_danger_push: boolean;
  daily_report_push: boolean;
  guardian_block_push: boolean;
  daily_report_email: boolean;
}

// ─── Team ───
export interface Team {
  id: string;
  name: string;
  invite_code: string;
  created_at: string;
}

// ─── Evaluate Request ───
export interface EvaluateRequest {
  instrument: string;
  direction: TradeDirection;
  entry_price: number;
  stop_loss_price: number;
  target_price: number;
  quantity: number;
  setup_type?: SetupType;
  instrument_type?: InstrumentType;
  options_context?: {
    iv_rank: number;
    days_to_expiry: number;
    delta: number;
    theta: number;
    premium_paid_paise: number;
  };
}

// ─── Log Trade Request ───
export interface LogTradeRequest {
  session_id: string;
  instrument: string;
  direction: TradeDirection;
  entry_price: number;
  exit_price?: number;
  quantity: number;
  entry_time: string;
  exit_time?: string;
  pnl_paise?: number;
  setup_type?: SetupType;
  rule_violations?: RuleViolation[];
}
