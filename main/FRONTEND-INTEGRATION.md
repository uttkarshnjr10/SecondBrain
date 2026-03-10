# The Second Brain — Frontend Integration Guide

Complete reference for frontend developers to build and connect to the Second Brain Trading Co-Pilot API.

---

## Table of Contents

- [Quick Start](#quick-start)
- [Base Configuration](#base-configuration)
- [Authentication Flow](#authentication-flow)
- [Making API Requests](#making-api-requests)
- [Error Handling](#error-handling)
- [TypeScript Types & Enums](#typescript-types--enums)
- [API Reference (Full Request/Response)](#api-reference-full-requestresponse)
  - [Health](#health)
  - [Auth](#1-auth)
  - [Strategies](#2-strategies)
  - [Trade Guardian](#3-trade-guardian)
  - [Trades](#4-trades)
  - [Backtester](#5-backtester)
  - [Coaching](#6-coaching)
  - [Pattern Detector](#7-pattern-detector)
  - [ESS (Emotional Stability Score)](#8-ess-emotional-stability-score)
  - [Teams](#9-teams)
  - [Mobile](#10-mobile)
  - [Notifications](#11-notifications)
  - [Billing](#12-billing)
- [AI Service (Python Microservice)](#ai-service-python-microservice)
- [WebSocket (Real-Time)](#websocket-real-time)
- [Rate Limiting](#rate-limiting)
- [Money / Price Convention](#money--price-convention)
- [Common Patterns & Tips](#common-patterns--tips)

---

## Quick Start

```ts
// 1. Register
const res = await fetch('http://localhost:3001/api/v1/auth/register', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  credentials: 'include', // required for cookies
  body: JSON.stringify({
    email: 'trader@example.com',
    password: 'MyPass123',
    timezone: 'Asia/Kolkata',
  }),
});
const { user, accessToken } = await res.json();

// 2. Use accessToken for all protected requests
const strategies = await fetch('http://localhost:3001/api/v1/strategies', {
  headers: { Authorization: `Bearer ${accessToken}` },
  credentials: 'include',
});

// 3. Connect WebSocket for real-time updates
import { io } from 'socket.io-client';
const socket = io('ws://localhost:3001', {
  auth: { token: accessToken },
});
socket.on('guardian:decision', (data) => console.log(data));
```

---

## Base Configuration

| Setting | Value |
|---------|-------|
| Base URL | `http://localhost:3001` |
| API Prefix | `/api/v1` |
| Content-Type | `application/json` |
| Auth Header | `Authorization: Bearer <accessToken>` |
| Cookies | `credentials: 'include'` required (refresh token is httpOnly cookie) |
| WebSocket | `ws://localhost:3001` |
| Trace Header | `X-Trace-ID` (optional — if sent, echoed back for debugging) |

### CORS

The server must have your frontend origin in `ALLOWED_ORIGINS`. Ask the backend developer to add your dev URL (e.g., `http://localhost:3000,http://localhost:5173`).

Allowed methods: `GET`, `POST`, `PUT`, `PATCH`, `DELETE`, `OPTIONS`.

### Axios / Fetch Setup Example

```ts
// axios
import axios from 'axios';

const api = axios.create({
  baseURL: 'http://localhost:3001/api/v1',
  withCredentials: true, // IMPORTANT: sends cookies
  headers: { 'Content-Type': 'application/json' },
});

// Attach token to every request
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('accessToken');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Auto-refresh on 401
api.interceptors.response.use(
  (res) => res,
  async (error) => {
    if (error.response?.status === 401 && !error.config._retry) {
      error.config._retry = true;
      const { data } = await axios.post(
        'http://localhost:3001/api/v1/auth/refresh',
        {},
        { withCredentials: true }
      );
      localStorage.setItem('accessToken', data.accessToken);
      error.config.headers.Authorization = `Bearer ${data.accessToken}`;
      return api(error.config);
    }
    return Promise.reject(error);
  }
);
```

---

## Authentication Flow

### How It Works

1. **Register** or **Login** → Server returns `{ user, accessToken }` + sets an httpOnly `refreshToken` cookie
2. **Store** `accessToken` in memory or localStorage → attach to every request as `Authorization: Bearer <token>`
3. **Access token expires** after **15 minutes** → call `POST /auth/refresh` (cookie is sent automatically)
4. **Refresh token** rotates on every refresh (old one invalidated) → expires after **7 days**
5. **Logout** → call `POST /auth/logout` → clears cookie and blocklists the refresh token

### Token Details

| Token | Storage | Expiry | Auto-sent? |
|-------|---------|--------|------------|
| Access Token | Your code (memory/localStorage) | 15 min | No — you send it in `Authorization` header |
| Refresh Token | httpOnly cookie (set by server) | 7 days | Yes — browser sends automatically with `credentials: 'include'` |

### Access Token JWT Payload

```ts
{
  sub: string;       // user ID (UUID)
  email: string;
  plan: "free" | "pro" | "team";
  iat: number;       // issued at (unix)
  exp: number;       // expires at (unix)
}
```

### Refresh Token Cookie

| Property | Value |
|----------|-------|
| Name | `refreshToken` |
| httpOnly | `true` (JS cannot read it) |
| secure | `true` in production, `false` in dev |
| sameSite | `strict` |
| maxAge | 604800 seconds (7 days) |
| path | `/` |

### Recommended Flow Diagram

```
┌──────────┐     POST /auth/login      ┌──────────┐
│ Frontend  │ ─────────────────────────▶│  Server  │
│           │◀─────────────────────────│          │
│           │  { user, accessToken }    │          │
│           │  + Set-Cookie: refresh    │          │
│           │                           │          │
│  Store    │     GET /strategies       │          │
│  token    │  Authorization: Bearer T  │          │
│  locally  │ ─────────────────────────▶│          │
│           │◀─────────────────────────│          │
│           │  200 OK + data            │          │
│           │                           │          │
│  Token    │     POST /auth/refresh    │          │
│  expired  │  (cookie sent auto)       │          │
│  (401)    │ ─────────────────────────▶│          │
│           │◀─────────────────────────│          │
│           │  { accessToken: newToken } │          │
│           │  + Set-Cookie: newRefresh │          │
│           │                           │          │
│  User     │     POST /auth/logout     │          │
│  clicks   │  (cookie sent auto)       │          │
│  logout   │ ─────────────────────────▶│          │
│           │◀─────────────────────────│          │
│           │  + Clear-Cookie           │          │
└──────────┘                           └──────────┘
```

---

## Making API Requests

### Content Type

All requests with a body use `Content-Type: application/json`.

Exceptions:
- `POST /billing/webhooks/razorpay` and `POST /billing/webhooks/stripe` — these are server-to-server webhook endpoints, not called from frontend.

### Path Parameters

URL params use `:param` syntax in docs. Replace with actual values:
```
GET /api/v1/trades/:id  →  GET /api/v1/trades/550e8400-e29b-41d4-a716-446655440000
```

### Query Parameters

Pass as URL query string:
```
GET /api/v1/trades?page=1&limit=20&from_date=2026-03-01T00:00:00Z
```

### Pagination Format

Paginated endpoints (like `GET /trades`) accept:

| Param | Type | Default | Range |
|-------|------|---------|-------|
| `page` | string (parsed to int) | `1` | ≥ 1 |
| `limit` | string (parsed to int) | `20` | 1–100 |

Response includes the data array. Use `page` and `limit` to navigate.

---

## Error Handling

### Standard Error Response

Every error follows this shape:

```ts
// HTTP 4xx / 5xx
{
  error: string;                           // Human-readable message
  context?: Record<string, unknown>;       // Optional extra info
}
```

### Validation Error (422)

When request body fails Zod schema validation:

```ts
// HTTP 422
{
  error: "Validation failed",
  details: [
    { path: "email", message: "Invalid email format" },
    { path: "password", message: "Must be at least 8 characters" }
  ]
}
```

### Error Status Codes

| Status | Name | When |
|--------|------|------|
| `400` | Bad Request | Malformed request, missing fields |
| `401` | Unauthorized | Missing/invalid/expired token |
| `402` | Plan Limit | Feature requires a paid plan |
| `403` | Forbidden | Authenticated but no permission (e.g., not team manager) |
| `404` | Not Found | Resource doesn't exist or wrong route |
| `409` | Conflict | Duplicate (e.g., email already registered) |
| `422` | Validation Error | Body/query fails schema validation |
| `423` | Resource Locked | Strategy locked during active session |
| `429` | Rate Limited | Too many requests (check `Retry-After` header) |
| `500` | Internal Error | Server bug (body: `{ error: "Internal server error" }`) |
| `502` | Broker Error | Broker API failure |
| `503` | Service Unavailable | External dependency down |

### Frontend Error Handler Example

```ts
function handleApiError(error: AxiosError<{ error: string; details?: any; context?: any }>) {
  const status = error.response?.status;
  const data = error.response?.data;

  switch (status) {
    case 401:
      // Token expired — trigger refresh or redirect to login
      break;
    case 402:
      // Show upgrade plan modal
      break;
    case 409:
      // Show "email already registered" toast
      break;
    case 422:
      // Map data.details to form field errors
      const fieldErrors: Record<string, string> = {};
      data?.details?.forEach((d: { path: string; message: string }) => {
        fieldErrors[d.path] = d.message;
      });
      break;
    case 423:
      // Show "end your trading session first" message
      break;
    case 429:
      // Show "too many requests, try again later"
      break;
    default:
      // Generic error toast: data?.error || "Something went wrong"
  }
}
```

---

## TypeScript Types & Enums

Copy these into your frontend project for type safety.

### Core Enums

```ts
// User
type UserPlan = 'free' | 'pro' | 'team';

// Trading
type TradeDirection = 'long' | 'short';
type SetupType = 'breakout' | 'breakdown' | 'reversal' | 'continuation' | 'range';
type InstrumentType = 'equity' | 'option';

// Guardian
type GuardianVerdict = 'GO' | 'WARN' | 'BLOCK';
type CheckSeverity = 'info' | 'warning' | 'block';
type CheckType =
  // Phase 1 — Core rules
  | 'TIME_WINDOW' | 'DAILY_TRADE_COUNT' | 'DAILY_LOSS_LIMIT'
  | 'CONSECUTIVE_LOSS_STOP' | 'STOP_LOSS_PRESENT' | 'REWARD_RATIO'
  | 'SESSION_ACTIVE' | 'SKIP_DAY'
  // Phase 2 — Advanced rules
  | 'VOLUME_CONFIRMATION' | 'ENTRY_QUALITY' | 'MARKET_REGIME' | 'CORRELATION_RISK'
  // Phase 3 — Options rules
  | 'IV_RANK_CHECK' | 'EXPIRY_PROXIMITY' | 'DELTA_EXPOSURE'
  | 'MAX_PREMIUM_RISK' | 'THETA_DECAY_ALERT';

// ESS
type EssLabel = 'PEAK' | 'GOOD' | 'CAUTION' | 'DANGER' | 'CRISIS';

// Coaching
type CoachingTrigger =
  | 'EARLY_EXIT_WARNING' | 'LATE_ENTRY_WARNING'
  | 'STOP_LOSS_MODIFICATION_WARNING' | 'FREQUENCY_SPIKE_WARNING'
  | 'POST_LOSS_RUSH_WARNING' | 'ESS_DROP_WARNING' | 'PERSONAL_BEST_ACHIEVED';
type CoachingAction = 'ignored' | 'heeded' | 'overridden';

// Behavioral
type BehavioralEventType =
  | 'CLICK_SPEED' | 'TRADE_FREQUENCY' | 'LOSS_RECOVERY_SIZING'
  | 'STOP_LOSS_MODIFICATION' | 'WIN_STREAK_OVERSIZING' | 'CONSECUTIVE_LOSS';

// Team
type TeamRole = 'manager' | 'trader';

// Market
type MarketRegime = 'trending' | 'choppy' | 'neutral';

// Broker
type BrokerType = 'zerodha' | 'upstox' | 'angel_one';

// Billing
type BillingProvider = 'razorpay' | 'stripe';
type BillingPlan = 'pro' | 'team';

// Skip days
type SkipDay = 'monday_open' | 'expiry_day' | 'budget_day' | 'event_day';

// Notification
type NotificationType =
  | 'ESS_DANGER' | 'DAILY_REPORT_READY' | 'GUARDIAN_BLOCK'
  | 'PATTERN_DETECTED' | 'BILLING_PAYMENT_SUCCESS' | 'BILLING_PAYMENT_FAILED';
```

### Response Interfaces

```ts
// ─── User ───
interface User {
  id: string;
  email: string;
  plan: UserPlan;
  timezone: string;
  broker_connected: boolean;
  created_at: string; // ISO 8601
}

interface AuthResponse {
  user: User;
  accessToken: string;
}

// ─── Strategy ───
interface StrategyRules {
  entry_conditions: {
    allowed_start_time: string;   // "09:30" (IST, 24h)
    allowed_end_time: string;     // "14:30"
    setup_types: SetupType[];
    volume_multiplier_min: number; // e.g. 1.5
  };
  exit_rules: {
    stop_loss_pct: number;       // 0.5 = 0.5%
    target_pct: number;          // 1.5 = 1.5%
    trailing_stop: boolean;
    stop_never_widen: boolean;
  };
  session_limits: {
    max_trades_per_day: number;
    max_daily_loss_paise: number; // 500000 = ₹5,000
    consecutive_loss_stop: number;
  };
  skip_conditions: {
    skip_days: SkipDay[];
    skip_if_vix_above: number | null;
  };
}

interface Strategy {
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

interface ParseResult {
  rules_json: StrategyRules;
  confidence: number;         // 0–100
  warnings: string[];
  ambiguities: string[];
  degraded_mode: boolean;     // true if AI unavailable
  validation: {
    qualifying_setups_last_30_days: number;
    warning: string | null;
  } | null;
}

// ─── Guardian ───
interface CheckResult {
  check_type: CheckType;
  passed: boolean;
  severity: CheckSeverity;
  message: string;
  metadata?: Record<string, unknown>;
}

interface GuardianDecision {
  verdict: GuardianVerdict;        // "GO" | "WARN" | "BLOCK"
  risk_score: number;              // 0–100
  checks: CheckResult[];
  blocking_check: CheckType | null;
  evaluated_at: string;            // ISO 8601
  evaluation_time_ms: number;      // target < 50ms
}

interface SessionContext {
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
interface Trade {
  id: string;
  session_id: string;
  user_id: string;
  instrument: string;
  direction: TradeDirection;
  entry_price: number;        // paise
  exit_price: number | null;
  quantity: number;
  entry_time: string;
  exit_time: string | null;
  pnl_paise: number | null;
  setup_type: SetupType | null;
  rule_violations: RuleViolation[];
  created_at: string;
}

interface RuleViolation {
  check_type: string;
  passed: boolean;
  severity: string;
  message: string;
}

// ─── Backtester ───
interface BacktestResult {
  fingerprint: string;
  sample_count: number;
  low_confidence: boolean;         // sample_count < 20
  win_rate: number;                // 0–1
  avg_win_r: number;
  avg_loss_r: number;
  expected_value: number;
  max_consecutive_losses: number;
  best_time_bucket: string;
  worst_time_bucket: string;
  performance_by_day: Record<string, number>; // day → win_rate
}

// ─── ESS ───
interface EssResult {
  ess_score: number;              // 0–100
  label: EssLabel;
  breakdown: {
    click_speed: number;
    trade_frequency: number;
    loss_recovery: number;
    stop_loss_movement: number;
    win_streak_oversize: number;
    consecutive_loss: number;
  };
  computed_at: string;
}

// ─── Coaching ───
interface CoachingMessage {
  id: string;
  session_id: string;
  trigger_type: CoachingTrigger;
  message: string;
  shown_at: string;
  acknowledged_at: string | null;
  action_taken: CoachingAction | null;
}

// ─── Pattern Detector ───
interface DetectedPattern {
  group_key: string;
  group_type: 'time_of_day' | 'day_of_week' | 'ess_range' | 'setup_type';
  group_value: string;
  loss_rate: number;
  sample_count: number;
  description: string;
}

// ─── Team ───
interface TeamMemberSummary {
  user_id: string;
  email: string;
  role: TeamRole;
  discipline_score_7d: number | null;
  ess_last: number | null;
  trades_today: number;
  running_pnl_paise: number;
}

interface TeamDashboard {
  team_id: string;
  team_name: string;
  members: TeamMemberSummary[];
  aggregate: {
    avg_discipline_score: number;
    total_trades_today: number;
    total_pnl_paise: number;
    members_in_danger: number;   // ESS < 50
  };
}

// ─── Daily Report ───
interface DailyReport {
  discipline_breakdown: {
    rule_compliance: number;        // weight: 40%
    stop_loss_discipline: number;   // weight: 35%
    session_limit_respect: number;  // weight: 25%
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
interface HealthResponse {
  status: 'ok' | 'degraded';
  timestamp: string;
  uptime: number;
  dependencies: {
    database: 'ok' | 'down';
    redis: 'ok' | 'down';
  };
}
```

---

## API Reference (Full Request/Response)

### Health

```
GET /health
```

No auth required.

**Response 200:**
```json
{
  "status": "ok",
  "timestamp": "2026-03-08T10:30:00.000Z",
  "uptime": 3600,
  "dependencies": {
    "database": "ok",
    "redis": "ok"
  }
}
```

---

### 1. Auth

#### Register

```
POST /api/v1/auth/register
```

**Request:**
```json
{
  "email": "trader@example.com",
  "password": "MyPass123",
  "timezone": "Asia/Kolkata"
}
```

| Field | Type | Required | Constraints |
|-------|------|----------|-------------|
| `email` | string | Yes | Valid email, lowercased & trimmed |
| `password` | string | Yes | 8–128 chars, must have ≥1 uppercase + ≥1 lowercase + ≥1 digit |
| `timezone` | string | No | Default: `"Asia/Kolkata"` |

**Response 201:**
```json
{
  "user": {
    "id": "550e8400-e29b-41d4-a716-446655440000",
    "email": "trader@example.com",
    "plan": "free",
    "timezone": "Asia/Kolkata"
  },
  "accessToken": "eyJhbGciOiJIUzI1NiIs..."
}
```
*Also sets `refreshToken` httpOnly cookie.*

**Errors:** `409` (email exists), `422` (validation)

---

#### Login

```
POST /api/v1/auth/login
```

**Request:**
```json
{
  "email": "trader@example.com",
  "password": "MyPass123"
}
```

**Response 200:** Same shape as Register.

**Rate Limit:** 5 attempts per 15 minutes (per IP).

**Errors:** `401` (invalid credentials), `429` (rate limited)

---

#### Refresh Token

```
POST /api/v1/auth/refresh
```

No request body. The `refreshToken` cookie is sent automatically by the browser.

**Response 200:**
```json
{
  "accessToken": "eyJhbGciOiJIUzI1NiIs..."
}
```
*Old refresh token is invalidated. New one set via cookie (rotation).*

**Errors:** `401` (missing/invalid/expired refresh token)

---

#### Logout

```
POST /api/v1/auth/logout
```

No body needed.

**Response 200:**
```json
{ "message": "Logged out successfully" }
```
*Clears `refreshToken` cookie. Blocklists the token.*

---

#### Get Current User

```
GET /api/v1/auth/me
Authorization: Bearer <accessToken>
```

**Response 200:**
```json
{
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "email": "trader@example.com",
  "plan": "free",
  "timezone": "Asia/Kolkata",
  "broker_connected": false,
  "created_at": "2026-03-01T09:00:00.000Z"
}
```

---

### 2. Strategies

All endpoints require `Authorization: Bearer <token>`.

#### Create Strategy

```
POST /api/v1/strategies
```

**Request:**
```json
{
  "name": "Nifty Breakout Strategy",
  "raw_text": "Trade only between 9:30 AM and 2:30 PM IST. Only take breakout and reversal setups. Maximum 5 trades per day with a daily loss limit of 5000 rupees. Always use stop loss with minimum 1:2 risk-reward ratio. Stop trading after 3 consecutive losses."
}
```

| Field | Type | Required | Constraints |
|-------|------|----------|-------------|
| `name` | string | Yes | 3–100 chars |
| `raw_text` | string | Yes | 50–5000 chars (plain English trading rules) |

**Response 201:** `Strategy` object — the `rules_json` field contains the AI-parsed rules.

---

#### List Strategies

```
GET /api/v1/strategies?include_all=true
```

| Query Param | Type | Default | Description |
|-------------|------|---------|-------------|
| `include_all` | `"true"` / `"false"` | `"false"` | `false` returns only active strategies |

**Response 200:** `Strategy[]`

---

#### Get Active Strategy

```
GET /api/v1/strategies/active
```

**Response 200:** `Strategy` object.

**Errors:** `404` (no active strategy)

---

#### Parse Strategy (Dry Run)

```
POST /api/v1/strategies/parse
```

**Request:**
```json
{
  "raw_text": "Trade only between 9:30 AM and 2:30 PM..."
}
```

**Response 200:** `ParseResult` — shows what rules would be extracted without saving.

---

#### Update Strategy

```
PATCH /api/v1/strategies/:id
```

**Request:**
```json
{
  "name": "Updated Name",
  "raw_text": "Updated rules text..."
}
```
Both fields optional.

**Response 200:** Updated `Strategy` object.

**Errors:** `404`, `423` (locked during active session)

---

#### Activate Strategy

```
POST /api/v1/strategies/:id/activate
```

**Response 200:** Activated `Strategy` object. (Deactivates all other strategies.)

---

### 3. Trade Guardian

All endpoints require auth.

#### Evaluate Trade

```
POST /api/v1/guardian/evaluate
```

This is the **core endpoint** — call it before placing any trade. Target response time: **< 50ms**.

**Request:**
```json
{
  "instrument": "NIFTY24MARFUT",
  "direction": "long",
  "entry_price": 2250050,
  "stop_loss_price": 2240000,
  "target_price": 2270100,
  "quantity": 50,
  "setup_type": "breakout",
  "instrument_type": "equity"
}
```

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| `instrument` | string | Yes | 1–50 chars |
| `direction` | `"long"` \| `"short"` | Yes | |
| `entry_price` | int | Yes | In **paise** (positive) |
| `stop_loss_price` | int | Yes | In **paise** (≥ 0) |
| `target_price` | int | Yes | In **paise** (positive) |
| `quantity` | int | Yes | Positive |
| `setup_type` | enum | No | `breakout` / `breakdown` / `reversal` / `continuation` / `range` |
| `instrument_type` | `"equity"` \| `"option"` | No | If `option`, options-specific checks run |
| `options_context` | object | No | Required when `instrument_type` is `"option"` |

**Options Context (when `instrument_type === "option"`):**

```json
{
  "options_context": {
    "iv_rank": 65,
    "days_to_expiry": 5,
    "delta": 0.45,
    "theta": -25,
    "premium_paid_paise": 150000
  }
}
```

**Response 200:**
```json
{
  "verdict": "GO",
  "risk_score": 15,
  "checks": [
    {
      "check_type": "TIME_WINDOW",
      "passed": true,
      "severity": "block",
      "message": "Within trading hours (09:30-14:30 IST)",
      "metadata": { "current_time": "10:15" }
    },
    {
      "check_type": "DAILY_TRADE_COUNT",
      "passed": true,
      "severity": "block",
      "message": "Trade 2 of 5 allowed today",
      "metadata": { "current": 2, "max": 5 }
    },
    {
      "check_type": "REWARD_RATIO",
      "passed": true,
      "severity": "warning",
      "message": "R:R ratio 2.0 meets minimum 2.0",
      "metadata": { "ratio": 2.0, "minimum": 2.0 }
    }
  ],
  "blocking_check": null,
  "evaluated_at": "2026-03-08T10:15:00.000Z",
  "evaluation_time_ms": 12
}
```

**Verdict Logic:**
- Any `block`-severity check fails → `"BLOCK"` (do NOT place the trade)
- Any `warning`-severity check fails → `"WARN"` (proceed with caution)
- All checks pass → `"GO"` (safe to trade)

**Risk Score:** `block` = +20, `warning` = +8, `info` = +2 per failing check (capped at 100).

**Errors:** `404` (no active session — must call `/session/start` first)

---

#### Get Session

```
GET /api/v1/guardian/session
```

**Response 200:** `SessionContext` object with live session data.

**Errors:** `404` (no active session)

---

#### Start Session

```
POST /api/v1/guardian/session/start
```

Must be called before evaluating trades. Caches your active strategy in Redis for fast lookups.

**Response 201:**
```json
{
  "session_id": "a1b2c3d4-...",
  "message": "Trading session started"
}
```

**Errors:** `404` (no active strategy), `409` (session already active)

---

#### End Session

```
POST /api/v1/guardian/session/end
```

**Response 200:**
```json
{ "message": "Trading session ended" }
```

---

### 4. Trades

All endpoints require auth.

#### Log a Trade

```
POST /api/v1/trades
```

**Request:**
```json
{
  "session_id": "a1b2c3d4-...",
  "instrument": "NIFTY24MARFUT",
  "direction": "long",
  "entry_price": 2250050,
  "exit_price": 2270100,
  "quantity": 50,
  "entry_time": "2026-03-08T10:15:00.000Z",
  "exit_time": "2026-03-08T11:30:00.000Z",
  "pnl_paise": 100250,
  "setup_type": "breakout",
  "rule_violations": []
}
```

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| `session_id` | UUID string | Yes | From `/guardian/session/start` |
| `instrument` | string | Yes | 1–50 chars |
| `direction` | enum | Yes | `"long"` / `"short"` |
| `entry_price` | int | Yes | Paise |
| `exit_price` | int | No | Paise (null if trade still open) |
| `quantity` | int | Yes | Positive |
| `entry_time` | string | Yes | ISO 8601 |
| `exit_time` | string | No | ISO 8601 |
| `pnl_paise` | int | No | Profit/loss in paise (negative for loss) |
| `setup_type` | enum | No | |
| `rule_violations` | array | No | Default `[]` |

**Response 201:** Trade record.

---

#### List Trades (Paginated)

```
GET /api/v1/trades?page=1&limit=20&from_date=2026-03-01T00:00:00Z&to_date=2026-03-08T23:59:59Z
```

| Query | Type | Default | Range |
|-------|------|---------|-------|
| `page` | string | `"1"` | ≥ 1 |
| `limit` | string | `"20"` | 1–100 |
| `from_date` | string | — | ISO 8601 |
| `to_date` | string | — | ISO 8601 |

**Response 200:** Array of `Trade` objects.

---

#### Get Trade by ID

```
GET /api/v1/trades/:id
```

**Response 200:** `Trade` object with joined `rule_checks`.

---

#### Get Trades by Session

```
GET /api/v1/trades/session/:id
```

**Response 200:** Array of `Trade` objects for that session.

---

### 5. Backtester

#### Compute Backtest

```
POST /api/v1/backtester/setup
```

**Request:**
```json
{
  "instrument": "NIFTY",
  "setup_type": "breakout",
  "entry_hour": 10,
  "volume_bucket": "high"
}
```

**Response 200:** `BacktestResult` object.

**Note:** If `low_confidence` is `true` (< 20 samples), show a warning to the user.

---

#### Get by Fingerprint

```
GET /api/v1/backtester/:fingerprint
```

The `fingerprint` is a 64-character hex string returned from `/setup`.

**Response 200:** `BacktestResult` object.

---

### 6. Coaching

#### Trigger Coaching

```
POST /api/v1/coaching/trigger
```

**Request:**
```json
{
  "session_id": "a1b2c3d4-...",
  "trigger": "POST_LOSS_RUSH_WARNING",
  "context_data": {
    "consecutive_losses": 3,
    "time_since_last_loss_ms": 45000
  }
}
```

**Trigger types:**
| Trigger | When to fire |
|---------|-------------|
| `EARLY_EXIT_WARNING` | User closes trade before target hit |
| `LATE_ENTRY_WARNING` | Entry after optimal window |
| `STOP_LOSS_MODIFICATION_WARNING` | User moves stop loss |
| `FREQUENCY_SPIKE_WARNING` | Trading too fast |
| `POST_LOSS_RUSH_WARNING` | Trading immediately after a loss |
| `ESS_DROP_WARNING` | ESS score dropped significantly |
| `PERSONAL_BEST_ACHIEVED` | Positive reinforcement |

**Response 201:** Coaching message object. **Response 204:** No coaching message generated (suppressed or not applicable).

---

#### Get Session Messages

```
GET /api/v1/coaching/session/:session_id
```

**Response 200:** Array of `CoachingMessage` objects.

---

#### Acknowledge Message

```
PATCH /api/v1/coaching/:id/acknowledge
```

**Request:**
```json
{ "action_taken": "heeded" }
```

Values: `"ignored"` | `"heeded"` | `"overridden"`

**Response 204:** No content.

---

#### Effectiveness Summary

```
GET /api/v1/coaching/effectiveness
```

**Response 200:** Coaching effectiveness data for the last 30 days.

---

### 7. Pattern Detector

#### Get Detected Patterns

```
GET /api/v1/patterns
```

**Response 200:**
```json
[
  {
    "group_key": "time_of_day:14-15",
    "group_type": "time_of_day",
    "group_value": "14-15",
    "loss_rate": 0.72,
    "sample_count": 25,
    "description": "72% loss rate trading between 2-3 PM (25 trades)"
  }
]
```

---

#### Force Detection

```
POST /api/v1/patterns/detect
```

**Response 200:** Array of `DetectedPattern` objects (freshly computed).

---

### 8. ESS (Emotional Stability Score)

#### Get Current ESS

```
GET /api/v1/ess/:session_id
```

**Response 200:**
```json
{
  "ess_score": 72,
  "label": "GOOD",
  "breakdown": {
    "click_speed": 85,
    "trade_frequency": 70,
    "loss_recovery": 60,
    "stop_loss_movement": 90,
    "win_streak_oversize": 75,
    "consecutive_loss": 55
  },
  "computed_at": "2026-03-08T10:30:00.000Z"
}
```

**ESS Label Ranges (for UI color coding):**
| Label | Score Range | Suggested Color |
|-------|------------|-----------------|
| `PEAK` | 80–100 | Green |
| `GOOD` | 65–79 | Light Green |
| `CAUTION` | 50–64 | Yellow/Orange |
| `DANGER` | 35–49 | Red |
| `CRISIS` | 0–34 | Dark Red (auto-alerts) |

---

#### Recompute ESS

```
POST /api/v1/ess/:session_id/compute
```

**Response 200:** Fresh `EssResult` object.

---

#### ESS History

```
GET /api/v1/ess/:session_id/history?from=2026-03-08T09:00:00Z&to=2026-03-08T15:00:00Z
```

**Response 200:**
```json
{
  "history": [
    { "ess_score": 85, "label": "PEAK", "breakdown": {...}, "computed_at": "..." },
    { "ess_score": 72, "label": "GOOD", "breakdown": {...}, "computed_at": "..." }
  ]
}
```

Good for rendering a chart of ESS over the trading session.

---

#### ESS v2 — Check Eligibility

```
GET /api/v1/ess/v2/eligibility
```

**Response 200:** Whether the user has enough data for a personalized model.

---

#### ESS v2 — Train Model

```
POST /api/v1/ess/v2/train
```

**Response 202:** Training started (async — runs in background via BullMQ).

---

#### ESS v2 — Get Model Info

```
GET /api/v1/ess/v2/model
```

**Response 200:** Model accuracy, feature importance, training date.

**Errors:** `404` (no model trained yet)

---

### 9. Teams

#### Create Team

```
POST /api/v1/teams
```

**Request:**
```json
{ "name": "Alpha Trading Desk" }
```

**Response 201:** Team record with `invite_code`.

---

#### Join Team

```
POST /api/v1/teams/join
```

**Request:**
```json
{ "invite_code": "ABC123XY" }
```

**Response 200:** Join confirmation.

---

#### List My Teams

```
GET /api/v1/teams
```

**Response 200:** Array of team objects.

---

#### Team Dashboard (Manager Only)

```
GET /api/v1/teams/:teamId/dashboard
```

**Response 200:** `TeamDashboard` object.

**Errors:** `403` (not a manager)

---

#### Update Member Permissions (Manager Only)

```
PATCH /api/v1/teams/:teamId/members/:memberId
```

**Request:**
```json
{
  "can_view_trades": true,
  "can_view_ess": false
}
```

**Response 200:** `{ "message": "Member updated" }`

---

#### Remove Member (Manager Only)

```
DELETE /api/v1/teams/:teamId/members/:memberId
```

**Response 200:** `{ "message": "Member removed" }`

---

### 10. Mobile

Optimized read-only endpoints for mobile apps.

#### Recent Reports

```
GET /api/v1/mobile/reports?days=7
```

| Query | Default | Range |
|-------|---------|-------|
| `days` | 7 | 1–90 |

**Response 200:** Array of `DailyReport` objects.

---

#### Patterns

```
GET /api/v1/mobile/patterns?limit=10
```

| Query | Default | Range |
|-------|---------|-------|
| `limit` | 10 | 1–50 |

**Response 200:** Array of `DetectedPattern` objects.

---

#### Discipline Streak

```
GET /api/v1/mobile/streak
```

**Response 200:** Streak information (consecutive days of rule compliance).

---

#### Live Session

```
GET /api/v1/mobile/session
```

**Response 200:** Current live session summary (from Redis cache).

**Errors:** `404` (no active session)

---

### 11. Notifications

#### Register Device

```
POST /api/v1/notifications/devices
```

**Request:**
```json
{
  "fcm_token": "dGhpcyBpcyBhIHRlc3QgdG9rZW4...",
  "device_name": "iPhone 15 Pro"
}
```

**Response 201:** `{ "message": "Device registered" }`

---

#### Unregister Device

```
DELETE /api/v1/notifications/devices
```

**Request:**
```json
{ "fcm_token": "dGhpcyBpcyBhIHRlc3QgdG9rZW4..." }
```

**Response 200:** `{ "message": "Device unregistered" }`

---

#### Get Preferences

```
GET /api/v1/notifications/preferences
```

**Response 200:**
```json
{
  "ess_danger_push": true,
  "daily_report_push": true,
  "guardian_block_push": true,
  "daily_report_email": false
}
```

---

#### Update Preferences

```
PATCH /api/v1/notifications/preferences
```

**Request (partial update):**
```json
{
  "daily_report_email": true
}
```

**Response 200:** `{ "message": "Preferences updated" }`

---

### 12. Billing

#### Get Subscription

```
GET /api/v1/billing/subscription
```

**Response 200 (active):**
```json
{
  "plan": "pro",
  "subscription": { /* provider-specific subscription data */ }
}
```

**Response 200 (free):**
```json
{
  "plan": "free",
  "subscription": null
}
```

---

#### Subscribe

```
POST /api/v1/billing/subscribe
```

**Request:**
```json
{
  "plan": "pro",
  "provider": "razorpay"
}
```

| Field | Values |
|-------|--------|
| `plan` | `"pro"` or `"team"` |
| `provider` | `"razorpay"` or `"stripe"` |

**Response 201:** Subscription details (may include payment link/checkout URL depending on provider).

---

#### Cancel Subscription

```
POST /api/v1/billing/cancel
```

**Request:**
```json
{
  "reason": "Taking a break from trading"
}
```

`reason` is optional (max 500 chars).

**Response 200:** `{ "message": "Subscription cancelled" }`

---

## AI Service (Python Microservice)

The AI Service is a separate **Python/FastAPI** server that handles ML and NLP tasks. It runs on port **8000** by default.

> **Note:** The frontend does NOT call the AI service directly. The Node.js backend calls it internally. This section is for understanding the full architecture and for local development setup.

### AI Service Base URL

| Setting | Value |
|---------|-------|
| Base URL | `http://localhost:8000` |
| Framework | FastAPI (Python 3.12) |
| Auto-Docs | `http://localhost:8000/docs` (Swagger UI) |

### AI Service Structure

```
server/ai-service/
├── Dockerfile
├── requirements.txt          # fastapi, uvicorn, pydantic, openai
└── app/
    ├── main.py               # FastAPI app entry point
    ├── models/
    │   ├── ess_model.py      # ESS computation (weighted average)
    │   └── strategy_parser.py # GPT-4o strategy text parser
    ├── routers/
    │   ├── ess_router.py     # POST /compute-ess
    │   └── strategy_parser_router.py  # POST /parse-strategy
    └── schemas/
        └── schemas.py        # Pydantic request/response models
```

### Running the AI Service

```bash
cd server/ai-service

# Install dependencies
pip install -r requirements.txt

# Set OpenAI API key
export OPENAI_API_KEY=sk-...      # Linux/Mac
$env:OPENAI_API_KEY = "sk-..."    # PowerShell

# Start the server
uvicorn app.main:app --host 0.0.0.0 --port 8000

# Or with Docker
docker build -t second-brain-ai .
docker run -p 8000:8000 -e OPENAI_API_KEY=sk-... second-brain-ai
```

### AI Service Endpoints

#### Health

```
GET /health
```

**Response 200:**
```json
{ "status": "ok", "service": "ai-service" }
```

---

#### Compute ESS

```
POST /compute-ess
```

Called internally by the Node.js backend to compute Emotional Stability Score from 6 behavioral signals.

**Request:**
```json
{
  "signals": {
    "click_speed":        { "score": 0.8, "raw_value": 1.2 },
    "trade_frequency":    { "score": 0.7, "raw_value": 3.0 },
    "loss_recovery":      { "score": 0.5, "raw_value": 2.5 },
    "stop_loss_movement": { "score": 0.9, "raw_value": 0.0 },
    "win_streak_oversize":{ "score": 0.75, "raw_value": 1.1 },
    "consecutive_loss":   { "score": 0.6, "raw_value": 2.0 }
  }
}
```

| Field | Type | Constraints | Description |
|-------|------|-------------|-------------|
| `signals` | `Record<string, SignalInput>` | — | Dict of 6 signal keys |
| `signals.*.score` | float | 0–1 | Normalized score (0=bad, 1=good) |
| `signals.*.raw_value` | float | — | Raw metric value |

**Signal Weights (how ESS is computed):**

| Signal | Weight | What it measures |
|--------|--------|-----------------|
| `click_speed` | 15% | How frantic the user's clicking behavior is |
| `trade_frequency` | 20% | Trading speed / overtrading tendency |
| `loss_recovery` | 25% | Sizing behavior after losses (revenge trading) |
| `stop_loss_movement` | 20% | Whether user moves stop losses (discipline) |
| `win_streak_oversize` | 10% | Over-sizing after a winning streak |
| `consecutive_loss` | 10% | Impact of consecutive losses |

**Response 200:**
```json
{
  "ess_score": 72,
  "breakdown": {
    "click_speed": 0.8,
    "trade_frequency": 0.7,
    "loss_recovery": 0.5,
    "stop_loss_movement": 0.9,
    "win_streak_oversize": 0.75,
    "consecutive_loss": 0.6
  }
}
```

| Field | Type | Description |
|-------|------|-------------|
| `ess_score` | int (0–100) | Final emotional stability score |
| `breakdown` | `Record<string, float>` | Per-signal score (0–1) |

---

#### Parse Strategy

```
POST /parse-strategy
```

Called internally by the Node.js backend when a user creates/updates a strategy. Uses GPT-4o to extract structured rules from plain English.

**Request:**
```json
{
  "raw_text": "Trade only between 9:30 AM and 2:30 PM IST. Only take breakout and reversal setups. Maximum 5 trades per day with a daily loss limit of 5000 rupees. Always use stop loss with minimum 1:2 risk-reward ratio. Stop trading after 3 consecutive losses."
}
```

| Field | Type | Constraints |
|-------|------|-------------|
| `raw_text` | string | 10–5000 chars |

**Response 200:**
```json
{
  "rules_json": {
    "entry_conditions": {
      "allowed_start_time": "09:30",
      "allowed_end_time": "14:30",
      "setup_types": ["breakout", "reversal"],
      "volume_multiplier_min": 1.5
    },
    "exit_rules": {
      "stop_loss_pct": 1.0,
      "target_pct": 2.0,
      "trailing_stop": false,
      "stop_never_widen": true
    },
    "session_limits": {
      "max_trades_per_day": 5,
      "max_daily_loss_paise": 500000,
      "consecutive_loss_stop": 3
    },
    "skip_conditions": {
      "skip_days": [],
      "skip_if_vix_above": null
    }
  },
  "confidence": 0.85,
  "ambiguities": [
    "Volume multiplier not specified — defaulted to 1.5x",
    "Trailing stop not mentioned — defaulted to false"
  ]
}
```

| Response Field | Type | Description |
|----------------|------|-------------|
| `rules_json` | `StrategyRules` | Structured trading rules (see Types section) |
| `confidence` | float (0–1) | How certain the parser is about the extraction |
| `ambiguities` | `string[]` | Things not explicitly stated, with assumptions made |

**Errors:** `503` (OpenAI API key not set), `500` (parsing failed)

### How the Services Connect

```
┌──────────────┐         ┌─────────────────────┐         ┌──────────────────┐
│   Frontend   │  HTTP   │  Node.js API (3001)  │  HTTP   │ AI Service (8000)│
│  (React etc) │────────▶│  Fastify + Redis     │────────▶│  FastAPI + GPT-4o│
│              │◀────────│  PostgreSQL           │◀────────│                  │
└──────────────┘         └─────────────────────┘         └──────────────────┘
                              │         │
                              ▼         ▼
                         PostgreSQL    Redis
```

- **Frontend → Node.js API (port 3001):** All REST + WebSocket calls
- **Node.js → AI Service (port 8000):** Internal calls for strategy parsing and ESS computation
- **Frontend never calls AI service directly**

The `PYTHON_AI_URL` env var on the Node.js server controls the AI service URL (default: `http://localhost:8000`).

---

## WebSocket (Real-Time)

### Connection

```ts
import { io } from 'socket.io-client';

const socket = io('ws://localhost:3001', {
  auth: { token: accessToken },        // JWT access token
  transports: ['websocket', 'polling'],
});

socket.on('connect', () => {
  console.log('Connected:', socket.id);
});

socket.on('connect_error', (err) => {
  if (err.message === 'UNAUTHORIZED') {
    // Token expired — refresh and reconnect
  }
});
```

### Rooms

After connecting, join a trading session room to receive session-specific events:

```ts
// Join a session room
socket.emit('session:join', sessionId);

// Leave when done
socket.emit('session:leave', sessionId);
```

| Room | Auto-joined? | Events received |
|------|-------------|-----------------|
| `user:{userId}` | **Yes** (auto on connect) | Personal notifications, alerts |
| `session:{sessionId}` | **No** (manual join) | Guardian decisions, ESS updates, coaching |

### Server → Client Events

Listen to these events:

```ts
// Guardian evaluation result (real-time push after evaluate)
socket.on('guardian:decision', (data: GuardianDecision) => {
  // Show GO/WARN/BLOCK banner
});

// Session stats updated
socket.on('session:stats_update', (data) => {
  // Update P&L display, trade count, discipline metrics
});

// Behavioral anomaly detected
socket.on('behavioral:alert', (data) => {
  // Show warning (e.g., "Trading too fast")
});

// ESS dropped to danger zone
socket.on('ess:danger_alert', (data) => {
  // Flash red ESS indicator, maybe show modal
});

// New coaching message
socket.on('coaching:message', (data: CoachingMessage) => {
  // Show coaching popup/toast
});

// Heartbeat (every 10 seconds)
socket.on('system:heartbeat', (data: { timestamp: string }) => {
  // Track last heartbeat time
  // Show "Connection lost" if no heartbeat for 15+ seconds
});
```

### Reconnection

Socket.io handles reconnection automatically. On reconnect, re-join your session room:

```ts
socket.on('reconnect', () => {
  if (activeSessionId) {
    socket.emit('session:join', activeSessionId);
  }
});
```

---

## Rate Limiting

### Global Limit

| Setting | Value |
|---------|-------|
| Max requests | 100 per minute |
| Applies to | All endpoints (except `/health`) |

### Per-Endpoint Limits

| Endpoint | Max | Window | Why |
|----------|-----|--------|-----|
| `POST /auth/login` | 5 | 15 min | Brute-force protection |
| `POST /auth/register` | 5 | 15 min | Abuse prevention |
| Most API endpoints | 100 | 1 min | Standard |
| Read-only endpoints | 300 | 1 min | Relaxed for dashboards |

### Rate Limit Response

When rate limited, you get:

```
HTTP 429 Too Many Requests
```
```json
{
  "error": "Rate limit exceeded",
  "context": { "retryAfter": 45 }
}
```

**Response Headers on every request:**
```
X-RateLimit-Limit: 100
X-RateLimit-Remaining: 87
X-RateLimit-Reset: 1709900460
```

---

## Money / Price Convention

**All monetary values are in paise (1/100 of ₹)**. This avoids floating-point issues.

| Display | Paise Value | Conversion |
|---------|-------------|------------|
| ₹225.50 | `22550` | `paise / 100` |
| ₹2,250.05 | `225005` | `paise / 100` |
| ₹5,000 | `500000` | `paise / 100` |
| -₹1,500 | `-150000` | `paise / 100` |

**Frontend helper:**
```ts
function formatINR(paise: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
  }).format(paise / 100);
}

// formatINR(225005) → "₹2,250.05"
// formatINR(-150000) → "-₹1,500.00"
```

---

## Common Patterns & Tips

### Typical Trading Session Flow

```
1. Login                    POST /auth/login
2. Connect WebSocket        io('ws://...', { auth: { token } })
3. Start session            POST /guardian/session/start  → get session_id
4. Join WS room             socket.emit('session:join', session_id)
5. For each trade:
   a. Evaluate              POST /guardian/evaluate
   b. If GO → place trade via broker
   c. Log trade             POST /trades
   d. Check ESS             GET /ess/:session_id
   e. Listen for coaching   socket.on('coaching:message')
6. End session              POST /guardian/session/end
7. Leave WS room            socket.emit('session:leave', session_id)
```

### Polling vs WebSocket

| Data | Best approach |
|------|--------------|
| Guardian verdict | Call API + listen on WS for real-time push |
| ESS score | WebSocket (`ess:danger_alert`) + poll `GET /ess/:session_id` when needed |
| Session stats | WebSocket (`session:stats_update`) |
| Coaching | WebSocket (`coaching:message`) |
| Trade history | REST API (`GET /trades`) |
| Patterns | REST API (`GET /patterns`) |
| Daily reports | REST API (`GET /mobile/reports`) |

### Date/Time Format

All dates in request and response bodies use **ISO 8601** format:
```
"2026-03-08T10:30:00.000Z"
```

The server stores everything in **UTC**. The `timezone` field on the user profile (e.g., `"Asia/Kolkata"`) should be used by the frontend for display conversion.

### UUIDs

All IDs (user, session, trade, strategy, team, etc.) are **UUIDs v4**:
```
"550e8400-e29b-41d4-a716-446655440000"
```

### Trace ID for Debugging

You can pass a `X-Trace-ID` header with any request. It will be echoed back in the response. Useful for correlating frontend errors with backend logs:

```ts
fetch('/api/v1/guardian/evaluate', {
  headers: {
    Authorization: `Bearer ${token}`,
    'X-Trace-ID': crypto.randomUUID(),
  },
  // ...
});
```

### Token Refresh Strategy

Recommended: proactively refresh before expiry rather than waiting for 401.

```ts
// Parse JWT to get exp
function getTokenExpiry(token: string): number {
  const payload = JSON.parse(atob(token.split('.')[1]));
  return payload.exp * 1000; // convert to ms
}

// Refresh 1 minute before expiry
function scheduleTokenRefresh(token: string) {
  const expiresAt = getTokenExpiry(token);
  const refreshIn = expiresAt - Date.now() - 60_000; // 1 min buffer
  setTimeout(async () => {
    const res = await fetch('/api/v1/auth/refresh', {
      method: 'POST',
      credentials: 'include',
    });
    const { accessToken } = await res.json();
    localStorage.setItem('accessToken', accessToken);
    scheduleTokenRefresh(accessToken); // schedule next refresh
  }, Math.max(refreshIn, 0));
}
```

### ESS Color Mapping

```ts
const essColors: Record<EssLabel, string> = {
  PEAK:    '#22c55e', // green-500
  GOOD:    '#84cc16', // lime-500
  CAUTION: '#f59e0b', // amber-500
  DANGER:  '#ef4444', // red-500
  CRISIS:  '#991b1b', // red-800
};
```

### Guardian Verdict UI

```ts
const verdictConfig: Record<GuardianVerdict, { color: string; icon: string; action: string }> = {
  GO:    { color: '#22c55e', icon: '✅', action: 'Safe to trade' },
  WARN:  { color: '#f59e0b', icon: '⚠️', action: 'Proceed with caution' },
  BLOCK: { color: '#ef4444', icon: '🛑', action: 'Do NOT place this trade' },
};
```
