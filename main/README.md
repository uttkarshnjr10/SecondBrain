# The Second Brain — AI-Powered Trading Co-Pilot API

An intelligent, real-time trading co-pilot backend that enforces your trading rules, monitors emotional state, detects behavioral patterns, and provides AI-driven coaching — all designed to help traders maintain discipline and improve performance.

---

## Table of Contents

- [Tech Stack](#tech-stack)
- [Project Structure](#project-structure)
- [Environment Setup](#environment-setup)
- [Running the Project](#running-the-project)
- [API Reference](#api-reference)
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
- [WebSocket Events](#websocket-events)
- [Background Jobs](#background-jobs)
- [Architecture Notes](#architecture-notes)

---

## Tech Stack

| Component | Technology |
|-----------|-----------|
| Runtime | Node.js ≥ 20 (TypeScript, ES2022, ESM) |
| Framework | Fastify 5 |
| Database | PostgreSQL + TimescaleDB (hypertables for time-series) |
| ORM | Drizzle ORM |
| Cache / Pub-Sub | Redis (ioredis) |
| Job Queues | BullMQ |
| WebSockets | Socket.io (with Redis adapter) |
| Auth | JWT (access + refresh tokens), Argon2 password hashing |
| Validation | Zod |
| Testing | Vitest |
| Logging | Pino |

---

## Project Structure

```
server/main/
├── .env                        # Environment variables (not committed)
├── drizzle.config.ts           # Drizzle ORM / migration config
├── package.json
├── tsconfig.json               # TypeScript config (NodeNext, strict)
├── vitest.config.ts            # Test runner config
│
└── src/
    ├── index.ts                # Entry point — starts server, graceful shutdown
    ├── app.ts                  # Fastify app factory — plugins, routes, error handler
    │
    ├── config/
    │   ├── env.ts              # Zod-validated environment config + .env file loader
    │   ├── database.ts         # Drizzle + PostgreSQL connection pool
    │   └── redis.ts            # 3 Redis clients (primary, pub/sub, BullMQ queue)
    │
    ├── db/
    │   ├── migrate.ts          # Run Drizzle migrations
    │   ├── migrations/         # SQL migration files
    │   └── schema/
    │       ├── index.ts        # Re-exports all tables, hypertables, indexes
    │       ├── users.table.ts
    │       ├── trades.table.ts
    │       ├── strategies.table.ts
    │       ├── rule-checks.table.ts
    │       ├── behavioral-events.table.ts
    │       ├── daily-reports.table.ts
    │       └── coaching-messages.table.ts
    │
    ├── integrations/
    │   ├── openai.client.ts    # OpenAI GPT-4o API wrapper
    │   └── python-ai.client.ts # Python AI microservice HTTP client
    │
    ├── jobs/
    │   ├── queue.ts            # BullMQ queues, workers, cron schedulers
    │   └── daily-report.job.ts # Daily report generation logic
    │
    ├── modules/
    │   ├── auth/               # Registration, login, JWT refresh, logout
    │   ├── strategy/           # Strategy CRUD, AI text parsing, activation
    │   ├── trade-guardian/     # Real-time trade evaluation engine (<50ms)
    │   ├── trade/              # Trade logging and history
    │   ├── backtester/         # Setup fingerprint & backtest results
    │   ├── coaching/           # AI-driven coaching messages & effectiveness
    │   ├── pattern-detector/   # Behavioral loss-pattern detection
    │   ├── ess/                # Emotional Stability Score (v1 + v2 personalized)
    │   ├── broker/             # Broker adapter interface (Zerodha)
    │   ├── options/            # Options-specific logic
    │   ├── team/               # Team management & dashboards
    │   ├── mobile/             # Mobile-optimized read endpoints
    │   ├── notifications/      # FCM push notifications & preferences
    │   └── billing/            # Subscription management (Razorpay + Stripe)
    │
    ├── realtime/
    │   ├── socket.server.ts    # Socket.io server setup with Redis adapter
    │   └── events.ts           # Event types and emitter helpers
    │
    └── shared/
        ├── errors/
        │   └── app-error.ts    # Custom AppError class
        ├── middleware/
        │   ├── authenticate.ts # JWT auth middleware (preHandler hook)
        │   └── rate-limit.ts   # Rate limiting config
        ├── types/
        │   └── index.ts        # Shared TypeScript types
        └── utils/
            ├── crypto.ts       # Encryption/decryption helpers (AES-256-GCM)
            └── time.ts         # Timezone and date utilities
```

---

## Environment Setup

### Prerequisites

- **Node.js** ≥ 20.x
- **PostgreSQL** ≥ 14 with the **TimescaleDB** extension
- **Redis** ≥ 7.x

### 1. Install Dependencies

```bash
cd server/main
npm install
```

### 2. Configure Environment Variables

Create a `.env` file in `server/main/`:

```env
# Server
PORT=3001
NODE_ENV=development                # development | production | test
LOG_LEVEL=debug                     # debug | info | warn | error

# Database
DATABASE_URL=postgresql://postgres:yourpassword@localhost:5432/secondbrain

# Redis
REDIS_URL=redis://localhost:6379

# Auth
JWT_SECRET=your-jwt-secret-at-least-32-chars
JWT_REFRESH_SECRET=your-refresh-secret-at-least-32-chars
ENCRYPTION_KEY=<64-hex-char-key>    # Generate: node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"

# External Services (optional — needed for full functionality)
OPENAI_API_KEY=sk-...               # OpenAI GPT-4o for strategy parsing & coaching
ZERODHA_API_KEY=...                 # Zerodha broker integration
ZERODHA_API_SECRET=...
PYTHON_AI_URL=http://localhost:8000 # Python AI microservice for ESS v2

# Push Notifications (optional)
FCM_PROJECT_ID=...
FCM_SERVICE_KEY=...

# Email (optional)
RESEND_API_KEY=...

# Billing (optional)
RAZORPAY_KEY_ID=...
RAZORPAY_KEY_SECRET=...
RAZORPAY_WEBHOOK_SECRET=...
STRIPE_SECRET_KEY=...
STRIPE_WEBHOOK_SECRET=...
```

### 3. Set Up the Database

```bash
# Create the database
psql -U postgres -c "CREATE DATABASE secondbrain;"

# Enable TimescaleDB extension
psql -U postgres -d secondbrain -c "CREATE EXTENSION IF NOT EXISTS timescaledb;"

# Run migrations
npm run db:migrate
```

---

## Running the Project

| Command | Description |
|---------|-------------|
| `npm run dev` | Start dev server with hot-reload (tsx watch) |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm start` | Run compiled output (`dist/index.js`) |
| `npm test` | Run tests with Vitest |
| `npm run test:watch` | Run tests in watch mode |
| `npm run test:coverage` | Run tests with coverage report |
| `npm run db:migrate` | Run database migrations |
| `npm run db:generate` | Generate new migration from schema changes |
| `npm run db:studio` | Open Drizzle Studio (visual DB browser) |

### Quick Start

```bash
# 1. Ensure PostgreSQL and Redis are running
# 2. Set up .env (see above)
# 3. Install & migrate
npm install
npm run db:migrate

# 4. Start development server
npm run dev
# Server starts at http://localhost:3001
```

---

## API Reference

**Base URL:** `http://localhost:3001`

All authenticated endpoints require an `Authorization: Bearer <access_token>` header.

### Health

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| `GET` | `/health` | No | Returns server health, uptime, and timestamp |

---

### 1. Auth

**Prefix:** `/api/v1/auth`

| # | Method | Path | Auth | Description |
|---|--------|------|------|-------------|
| 1 | `POST` | `/register` | No | Register a new user. Body: `email`, `password` (min 8, uppercase+lowercase+digit), `timezone` (optional, default `Asia/Kolkata`) |
| 2 | `POST` | `/login` | No | Login; returns access token and sets `refreshToken` httpOnly cookie |
| 3 | `POST` | `/refresh` | No | Refresh access token using the httpOnly cookie |
| 4 | `POST` | `/logout` | No | Logout; clears cookie and revokes refresh token |
| 5 | `GET` | `/me` | Yes | Get current user profile |

---

### 2. Strategies

**Prefix:** `/api/v1/strategies`

| # | Method | Path | Auth | Description |
|---|--------|------|------|-------------|
| 6 | `POST` | `/` | Yes | Create a strategy. Body: `name` (3-100 chars), `raw_text` (50-5000 chars). Triggers AI parsing. |
| 7 | `GET` | `/` | Yes | List user's strategies. Query: `include_all` (`"true"`/`"false"`) |
| 8 | `GET` | `/active` | Yes | Get the active strategy |
| 9 | `POST` | `/parse` | Yes | Dry-run parse strategy text (no save). Body: `raw_text` |
| 10 | `PATCH` | `/:id` | Yes | Update a strategy. Body: `name`, `raw_text` (both optional) |
| 11 | `POST` | `/:id/activate` | Yes | Activate a strategy (deactivates others) |

---

### 3. Trade Guardian

**Prefix:** `/api/v1/guardian`

The core engine that evaluates trade requests against your strategy rules in real-time (target < 50ms).

| # | Method | Path | Auth | Description |
|---|--------|------|------|-------------|
| 12 | `POST` | `/evaluate` | Yes | Evaluate a trade. Body: `instrument`, `direction` (`long`/`short`), `entry_price`, `stop_loss_price`, `target_price`, `quantity` (all prices in paise), optional: `setup_type`, `instrument_type`, `options_context` |
| 13 | `GET` | `/session` | Yes | Get current session state + today's stats |
| 14 | `POST` | `/session/start` | Yes | Start a trading session (caches strategy in Redis) |
| 15 | `POST` | `/session/end` | Yes | End trading session (clears Redis cache) |

---

### 4. Trades

**Prefix:** `/api/v1/trades`

| # | Method | Path | Auth | Description |
|---|--------|------|------|-------------|
| 16 | `POST` | `/` | Yes | Log a completed trade. Body: `session_id`, `instrument`, `direction`, `entry_price`, `quantity`, `entry_time`, optional: `exit_price`, `exit_time`, `pnl_paise`, `setup_type`, `rule_violations[]` |
| 17 | `GET` | `/` | Yes | Paginated trade history. Query: `page`, `limit` (1-100), `from_date`, `to_date` |
| 18 | `GET` | `/:id` | Yes | Get a trade with joined rule_checks |
| 19 | `GET` | `/session/:id` | Yes | Get all trades for a session |

---

### 5. Backtester

**Prefix:** `/api/v1/backtester`

| # | Method | Path | Auth | Description |
|---|--------|------|------|-------------|
| 20 | `POST` | `/setup` | Yes | Compute fingerprint & return backtest result. Body: `instrument`, `setup_type`, `entry_hour` (0-23), `volume_bucket` |
| 21 | `GET` | `/:fingerprint` | Yes | Get backtest result by fingerprint (64-char hex) |

---

### 6. Coaching

**Prefix:** `/api/v1/coaching`

AI-driven coaching that delivers contextual messages based on behavioral triggers.

| # | Method | Path | Auth | Description |
|---|--------|------|------|-------------|
| 22 | `POST` | `/trigger` | Yes | Trigger coaching evaluation. Body: `session_id`, `trigger` (enum), `context_data` |
| 23 | `GET` | `/session/:session_id` | Yes | Get coaching messages for a session |
| 24 | `PATCH` | `/:id/acknowledge` | Yes | Acknowledge a message. Body: `action_taken` (`ignored`/`heeded`/`overridden`) |
| 25 | `GET` | `/effectiveness` | Yes | Coaching effectiveness summary (last 30 days) |

**Trigger types:** `EARLY_EXIT_WARNING`, `LATE_ENTRY_WARNING`, `STOP_LOSS_MODIFICATION_WARNING`, `FREQUENCY_SPIKE_WARNING`, `POST_LOSS_RUSH_WARNING`, `ESS_DROP_WARNING`, `PERSONAL_BEST_ACHIEVED`

---

### 7. Pattern Detector

**Prefix:** `/api/v1/patterns`

Analyzes trade history to detect recurring behavioral loss patterns.

| # | Method | Path | Auth | Description |
|---|--------|------|------|-------------|
| 26 | `GET` | `/` | Yes | Get detected loss patterns |
| 27 | `POST` | `/detect` | Yes | Force re-run pattern detection |

---

### 8. ESS (Emotional Stability Score)

**Prefix:** `/api/v1/ess`

Computes and tracks a real-time emotional stability score during trading sessions. V2 adds personalized ML models trained on user-specific data.

| # | Method | Path | Auth | Description |
|---|--------|------|------|-------------|
| 28 | `GET` | `/:session_id` | Yes | Get current ESS for a session (Redis-cached) |
| 29 | `POST` | `/:session_id/compute` | Yes | Trigger ESS recomputation |
| 30 | `GET` | `/:session_id/history` | Yes | ESS history timeline. Query: `from`, `to` (ISO datetime) |
| 31 | `GET` | `/v2/eligibility` | Yes | Check if user qualifies for personalized ESS v2 model |
| 32 | `POST` | `/v2/train` | Yes | Trigger personalized model training |
| 33 | `GET` | `/v2/model` | Yes | Get ESS v2 model info |
| 34 | `POST` | `/v2/training-complete` | No | Webhook from Python AI service on training completion |

---

### 9. Teams

**Prefix:** `/api/v1/teams`

| # | Method | Path | Auth | Description |
|---|--------|------|------|-------------|
| 35 | `POST` | `/` | Yes | Create a team. Body: `name` (2-100 chars) |
| 36 | `POST` | `/join` | Yes | Join via invite code. Body: `invite_code` |
| 37 | `GET` | `/` | Yes | List teams the user belongs to |
| 38 | `GET` | `/:teamId/dashboard` | Yes | Team dashboard (manager only) |
| 39 | `PATCH` | `/:teamId/members/:memberId` | Yes | Update member permissions. Body: `can_view_trades`, `can_view_ess` |
| 40 | `DELETE` | `/:teamId/members/:memberId` | Yes | Remove a member (manager only) |

---

### 10. Mobile

**Prefix:** `/api/v1/mobile`

Optimized read-only endpoints for mobile clients.

| # | Method | Path | Auth | Description |
|---|--------|------|------|-------------|
| 41 | `GET` | `/reports` | Yes | Recent daily reports. Query: `days` (1-90, default 7) |
| 42 | `GET` | `/patterns` | Yes | Detected loss patterns. Query: `limit` (1-50, default 10) |
| 43 | `GET` | `/streak` | Yes | Discipline streak info |
| 44 | `GET` | `/session` | Yes | Live session summary (from Redis) |

---

### 11. Notifications

**Prefix:** `/api/v1/notifications`

| # | Method | Path | Auth | Description |
|---|--------|------|------|-------------|
| 45 | `POST` | `/devices` | Yes | Register FCM device token. Body: `fcm_token` (10-512 chars), `device_name` (optional) |
| 46 | `DELETE` | `/devices` | Yes | Unregister FCM token. Body: `fcm_token` |
| 47 | `GET` | `/preferences` | Yes | Get notification preferences |
| 48 | `PATCH` | `/preferences` | Yes | Update preferences. Body: `ess_danger_push`, `daily_report_push`, `guardian_block_push`, `daily_report_email` (all boolean, optional) |

---

### 12. Billing

**Prefix:** `/api/v1/billing`

Supports Razorpay and Stripe payment providers.

| # | Method | Path | Auth | Description |
|---|--------|------|------|-------------|
| 49 | `GET` | `/subscription` | Yes | Get current subscription status |
| 50 | `POST` | `/subscribe` | Yes | Create subscription. Body: `plan` (`pro`/`team`), `provider` (`razorpay`/`stripe`) |
| 51 | `POST` | `/cancel` | Yes | Cancel subscription. Body: `reason` (optional, max 500 chars) |
| 52 | `POST` | `/webhooks/razorpay` | No | Razorpay webhook (verifies `x-razorpay-signature`) |
| 53 | `POST` | `/webhooks/stripe` | No | Stripe webhook (verifies `stripe-signature`) |

---

### API Summary

| Stat | Count |
|------|-------|
| Total endpoints | 54 (53 API + 1 health) |
| Authenticated | 46 |
| Unauthenticated | 8 |
| GET | 24 |
| POST | 23 |
| PATCH | 4 |
| DELETE | 2 |
| Modules | 12 |

---

## WebSocket Events

The server uses Socket.io with Redis adapter for real-time communication.

**Connection:** `ws://localhost:3001` (authenticated via JWT token)

| Event | Direction | Description |
|-------|-----------|-------------|
| `ess:update` | Server → Client | ESS score updated for active session |
| `guardian:verdict` | Server → Client | Trade evaluation result |
| `coaching:message` | Server → Client | New coaching message triggered |
| `session:started` | Server → Client | Trading session started |
| `session:ended` | Server → Client | Trading session ended |

---

## Background Jobs

Powered by BullMQ with Redis-backed queues.

| Queue | Schedule | Description |
|-------|----------|-------------|
| `daily-report` | Cron (daily) | Generates end-of-day performance reports with stats, P&L, rule compliance |
| `pattern-detector` | Cron (periodic) | Analyzes trade history to detect behavioral loss patterns |
| `ess-model-training` | On-demand | Trains personalized ESS v2 models via Python AI microservice |

---

## Architecture Notes

- **Module-based architecture**: Each domain (auth, trades, guardian, etc.) is a self-contained module with its own routes, schema, service, and repository files.
- **Price handling**: All monetary values are stored in **paise** (1/100th of a rupee) as integers to avoid floating-point issues.
- **Session model**: Trading sessions are started/ended explicitly. The Guardian caches the active strategy in Redis for sub-50ms evaluation latency.
- **ESS v2**: After accumulating enough data, users can train a personalized emotional stability model. Training is offloaded to a Python AI microservice and runs asynchronously via BullMQ.
- **TimescaleDB hypertables**: Time-series data (trades, behavioral events, ESS snapshots) uses TimescaleDB hypertables for efficient time-range queries.
- **Authentication**: JWT access tokens (short-lived) + httpOnly refresh token cookies. Passwords hashed with Argon2.
- **Encryption**: Sensitive fields (broker API keys) are encrypted at rest with AES-256-GCM using the `ENCRYPTION_KEY`.
- **Rate limiting**: Global rate limit applied via `@fastify/rate-limit`. Request tracing via `x-trace-id` header.
- **Log redaction**: Sensitive fields (`password`, `token`, `authorization`) are automatically redacted in logs.
