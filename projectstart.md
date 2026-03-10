# 🚀 Project Startup Guide (Without Docker)

> A beginner-friendly guide to running the **Second Brain Trading Backend** manually on your laptop.

---

## 📦 What You Need to Install First

Your backend has **two services** and **two databases**. Here's what powers what:

| Software         | Why You Need It                                   | Download Link                                                    |
| ---------------- | ------------------------------------------------- | ---------------------------------------------------------------- |
| **Node.js 20+**  | Runs the main API server (Fastify + TypeScript)   | https://nodejs.org (pick the LTS version)                        |
| **Python 3.10+** | Runs the AI microservice (FastAPI)                | https://www.python.org/downloads/                                |
| **PostgreSQL 16** | Your main database (stores users, trades, etc.)  | https://www.postgresql.org/download/windows/                     |
| **TimescaleDB**  | A PostgreSQL extension for time-series trade data  | https://docs.timescale.com/install/latest/self-hosted/installation-windows/ |
| **Redis**        | Used for caching, job queues, and real-time events | See [Redis section below](#3-install-redis)                      |
| **Git**          | (You probably already have this)                   | https://git-scm.com                                              |

---

## 🧠 Understanding the Architecture (Quick Overview)

```
┌─────────────────────┐        ┌─────────────────────┐
│   main/ (Node.js)   │──────▶│ ai-service/ (Python) │
│   Fastify API        │  HTTP  │  FastAPI ML Service   │
│   Port 3001          │        │  Port 8000            │
└────────┬────────────┘        └─────────────────────┘
         │
    ┌────┴────┐
    │         │
    ▼         ▼
┌────────┐ ┌───────┐
│Postgres│ │ Redis │
│  5432  │ │ 6379  │
└────────┘ └───────┘
```

- **main/** → The core backend API. Handles auth, trades, strategies, billing, etc.
- **ai-service/** → A small Python service that handles AI/ML tasks (ESS scoring, strategy parsing). The main service calls it over HTTP.
- **PostgreSQL** → Stores all your data (users, trades, strategies, etc.)
- **TimescaleDB** → A PostgreSQL extension that makes time-series queries fast (used for trade data).
- **Redis** → Used for caching, background job queues (BullMQ), and real-time WebSocket events (Socket.io).

---

## Step-by-Step Setup

### 1. Install Node.js

1. Go to https://nodejs.org
2. Download the **LTS** version (must be **v20 or higher**)
3. Run the installer (keep defaults, make sure "Add to PATH" is checked)
4. Verify in a new terminal:
   ```powershell
   node --version    # Should show v20.x.x or higher
   npm --version     # Should show 10.x.x or higher
   ```

---

### 2. Install PostgreSQL + TimescaleDB

#### Option A: Install PostgreSQL first, then TimescaleDB (Recommended)

1. Download **PostgreSQL 16** from https://www.postgresql.org/download/windows/
2. Run the installer:
   - Set the **password** to `root123` (this matches the default in your `.env` file)
   - Keep the default **port** as `5432`
   - Keep the default **username** as `postgres`
3. After PostgreSQL is installed, install **TimescaleDB**:
   - Follow: https://docs.timescale.com/install/latest/self-hosted/installation-windows/
   - TimescaleDB has a Windows installer (`.exe`) that auto-detects your PostgreSQL installation
4. After installation, **restart the PostgreSQL service** (the TimescaleDB installer usually does this for you)

#### Create the Database and Extensions

Open **pgAdmin** (installed with PostgreSQL) or use the `psql` command line:

```powershell
# Open psql (PostgreSQL terminal)
psql -U postgres
```

Then run these SQL commands:

```sql
-- Create the database
CREATE DATABASE secondbrain;

-- Connect to it
\c secondbrain

-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS timescaledb;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Verify TimescaleDB is working
SELECT extversion FROM pg_extension WHERE extname = 'timescaledb';
-- You should see a version number like "2.x.x"

-- Exit psql
\q
```

> **What just happened?** You created a database called `secondbrain` and turned on two superpowers:
> - `timescaledb` — makes the database handle time-series data (trades) very efficiently
> - `pgcrypto` — lets the database generate UUIDs (unique IDs)

---

### 3. Install Redis

Redis doesn't have an official Windows build. You have **two options**:

#### Option A: Memurai (Easiest for Windows) ✅ Recommended

1. Go to https://www.memurai.com/get-memurai
2. Download the **free Developer Edition**
3. Install it — it runs as a Windows service on port `6379` automatically
4. Verify:
   ```powershell
   # Memurai CLI works just like redis-cli
   memurai-cli ping
   # Should respond: PONG
   ```

#### Option B: Redis via WSL (Windows Subsystem for Linux)

If you already have WSL set up:
```bash
# Inside WSL terminal
sudo apt update
sudo apt install redis-server
sudo service redis-server start
redis-cli ping
# Should respond: PONG
```

> **Why Redis?** The app uses Redis for three things:
> 1. **Caching** — Store frequently accessed data (like strategies) in memory for fast reads
> 2. **Job Queues** — BullMQ uses Redis to schedule background tasks (like daily reports)
> 3. **Real-time Events** — Socket.io uses Redis so WebSocket messages work even with multiple server instances

---

### 4. Install Python

1. Go to https://www.python.org/downloads/
2. Download **Python 3.10 or higher**
3. During installation, **CHECK** the box that says **"Add Python to PATH"** (very important!)
4. Verify:
   ```powershell
   python --version   # Should show 3.10+ 
   pip --version      # Should show pip is available
   ```

---

### 5. Set Up the Main Service (Node.js)

```powershell
# Navigate to the main folder
cd c:\Users\NITRO V15\Desktop\server\main

# Install all Node.js dependencies
npm install
```

#### Check your `.env` file

The `.env` file is already present at `main/.env`. Open it and verify these values match your setup:

```env
DATABASE_URL=postgresql://postgres:root123@localhost:5432/secondbrain
REDIS_URL=redis://localhost:6379
NODE_ENV=development
PORT=3001
```

> **Key things in the .env file:**
> - `DATABASE_URL` — This tells the app where PostgreSQL is. The format is: `postgresql://USERNAME:PASSWORD@HOST:PORT/DATABASE_NAME`
> - `REDIS_URL` — Where Redis is running
> - `JWT_SECRET` / `JWT_REFRESH_SECRET` — Secret keys for user authentication tokens (already set)
> - `ENCRYPTION_KEY` — Used to encrypt sensitive broker credentials (already set)
> - `OPENAI_API_KEY` — Only needed if you want AI strategy parsing to work (you can leave the placeholder for now)

#### Run Database Migrations

This creates all the tables in your database:

```powershell
# Still inside the main/ folder
npm run db:migrate
```

> **What are migrations?** Think of them as a version control for your database structure. Instead of manually creating tables, the migration script reads schema files and creates all the tables, indexes, and TimescaleDB hypertables automatically.

#### Start the Main Service

```powershell
npm run dev
```

You should see output like:
```
[INFO] Server listening on http://localhost:3001
```

✅ **Test it:** Open your browser and go to `http://localhost:3001` — you should see a response (or try any health endpoint).

---

### 6. Set Up the AI Service (Python)

Open a **new terminal** (keep the main service running in the first one):

```powershell
# Navigate to the ai-service folder
cd c:\Users\NITRO V15\Desktop\server\ai-service

# Create a virtual environment (keeps dependencies isolated)
python -m venv venv

# Activate the virtual environment
.\venv\Scripts\activate

# You should see (venv) at the start of your terminal prompt now

# Install Python dependencies
pip install -r requirements.txt
```

> **What is a virtual environment?** It's like a sandbox for Python packages. Instead of installing packages globally (which can cause version conflicts between projects), a venv keeps everything inside this project's own folder.

#### Start the AI Service

```powershell
# Make sure venv is activated (you see (venv) in your prompt)
uvicorn app.main:app --reload --port 8000
```

You should see output like:
```
INFO:     Uvicorn running on http://127.0.0.1:8000
INFO:     Started reloader process
```

✅ **Test it:** Open your browser and go to `http://localhost:8000/health` — you should see:
```json
{"status": "ok", "service": "ai-service"}
```

---

## 🎯 Quick Start Summary (After First-Time Setup)

Once everything is installed, here's your daily startup routine:

### Terminal 1 — Main API
```powershell
cd c:\Users\NITRO V15\Desktop\server\main
npm run dev
```

### Terminal 2 — AI Service
```powershell
cd c:\Users\NITRO V15\Desktop\server\ai-service
.\venv\Scripts\activate
uvicorn app.main:app --reload --port 8000
```

> Make sure **PostgreSQL** and **Redis/Memurai** services are running before starting the apps.
> They usually start automatically on boot if you installed them as Windows services.

---

## 🛠 Troubleshooting

### "DATABASE_URL must be a valid PostgreSQL connection string"
→ Your `.env` file is missing or `DATABASE_URL` is wrong. Make sure PostgreSQL is running and the connection string matches your username/password.

### "TimescaleDB extension is not installed"
→ You installed PostgreSQL but forgot TimescaleDB. Install it and restart PostgreSQL, then run:
```sql
\c secondbrain
CREATE EXTENSION IF NOT EXISTS timescaledb;
```

### "ECONNREFUSED 127.0.0.1:6379"
→ Redis is not running. Start Memurai/Redis service:
```powershell
# If using Memurai, start the service
net start memurai
```

### "ECONNREFUSED 127.0.0.1:5432"
→ PostgreSQL is not running. Start it:
```powershell
net start postgresql-x64-16
# (Your service name may differ — check Windows Services app)
```

### Python: "uvicorn is not recognized"
→ You forgot to activate the virtual environment:
```powershell
cd c:\Users\NITRO V15\Desktop\server\ai-service
.\venv\Scripts\activate
```

### "npm run db:migrate" fails
→ Make sure:
1. PostgreSQL is running
2. The `secondbrain` database exists
3. TimescaleDB extension is enabled
4. Your `DATABASE_URL` in `.env` is correct

---

## 📁 Folder Recap

```
server/
├── main/               ← Node.js (Fastify) API — the main backend
│   ├── .env            ← Environment variables (DB url, secrets, etc.)
│   ├── package.json    ← Node.js dependencies
│   └── src/            ← All the source code
│       ├── config/     ← Database, Redis, environment configs
│       ├── db/         ← Schema definitions & migrations
│       └── modules/    ← Feature modules (auth, trade, strategy, etc.)
│
├── ai-service/         ← Python (FastAPI) AI microservice
│   ├── requirements.txt ← Python dependencies
│   └── app/            ← Source code (routers, models, schemas)
│
├── docker-compose.yml  ← (For Docker setup — you're skipping this)
└── init-db.sql         ← SQL that Docker would run (you ran it manually above)
```

---

## 💡 Good to Know

| Concept            | What It Means                                                                     |
| ------------------ | --------------------------------------------------------------------------------- |
| **Fastify**        | A fast Node.js web framework (like Express but faster). Runs your main API.       |
| **Drizzle ORM**    | A TypeScript tool that lets you interact with the database using code, not raw SQL.|
| **FastAPI**        | A modern Python web framework. Runs your AI service.                               |
| **Uvicorn**        | The Python server that runs FastAPI (like how Node runs Express).                  |
| **BullMQ**         | A job queue library. Schedules background tasks using Redis.                       |
| **Socket.io**      | Enables real-time communication (WebSockets) between server and client.            |
| **TimescaleDB**    | A PostgreSQL extension optimized for time-series data like trade history.           |
| **Pino**           | A fast logger for Node.js. You'll see structured JSON logs in the terminal.        |
