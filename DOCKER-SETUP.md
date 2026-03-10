# Second Brain Backend — Docker Setup Guide

> One command to boot your entire backend. No manual PostgreSQL, Redis, or Python setup.

---

## Architecture

```
┌─────────────────────────────────────────────────────────┐
│                   docker-compose.yml                     │
│                                                          │
│  ┌──────────────┐  ┌──────────┐  ┌──────────────────┐  │
│  │  PostgreSQL   │  │  Redis 7 │  │  AI Service      │  │
│  │  16 +         │  │  Alpine  │  │  (FastAPI/Python) │  │
│  │  TimescaleDB  │  │  :6379   │  │  :8000            │  │
│  │  :5432        │  │          │  │                    │  │
│  └──────┬───────┘  └────┬─────┘  └────────┬───────────┘  │
│         │               │                  │              │
│         └───────┬───────┘                  │              │
│                 │                          │              │
│          ┌──────┴──────────────────────────┴─────┐       │
│          │         Main API (Fastify/Node)        │       │
│          │         :3001                          │       │
│          └────────────────────────────────────────┘       │
│                                                          │
│              Network: backend (bridge)                    │
└─────────────────────────────────────────────────────────┘
```

| Service       | Image / Build               | Port  | Purpose                              |
|---------------|-----------------------------|-------|--------------------------------------|
| `postgres`    | `timescale/timescaledb:latest-pg16` | 5432  | Database with TimescaleDB extension  |
| `redis`       | `redis:7-alpine`            | 6379  | Caching, BullMQ queues, Socket.io    |
| `main-api`    | Built from `./main`         | 3001  | Fastify REST API + WebSocket         |
| `ai-service`  | Built from `./ai-service`   | 8000  | FastAPI ML/NLP microservice          |

---

## Prerequisites

| Tool            | Minimum Version | Check Command              |
|-----------------|-----------------|----------------------------|
| **Docker**      | 20.10+          | `docker --version`         |
| **Docker Compose** | v2.0+ (bundled with Docker Desktop) | `docker compose version` |

**Install Docker Desktop:** https://www.docker.com/products/docker-desktop/

> After installing Docker Desktop on Windows, make sure it's **running** (look for the whale icon in your system tray).

---

## Quick Start (3 Steps)

### Step 1 — Create your `.env` file

Open a terminal in the `server/` directory:

```powershell
# Windows PowerShell
cd C:\Users\NITRO V15\Desktop\Trading\server
copy .env.docker .env
```

```bash
# Mac / Linux
cd /path/to/Trading/server
cp .env.docker .env
```

Now open `.env` and fill in any values you need (the defaults work for local development).

### Step 2 — Build and start everything

```powershell
docker compose up --build -d
```

This will:
1. Pull `timescale/timescaledb:latest-pg16` and `redis:7-alpine` images
2. Build the `main-api` and `ai-service` containers
3. Create the `secondbrain` database with TimescaleDB extension enabled
4. Start all 4 services in the correct dependency order

### Step 3 — Run database migrations

Once all services are healthy, run migrations:

```powershell
docker compose exec main-api node -e "
  const { execSync } = require('child_process');
  // Migrations are handled by the app on first connection
"
```

Or run them from your host machine (if you have Node.js installed locally):

```powershell
cd main
npm install
npx tsx src/db/migrate.ts
```

> **Note:** The `DATABASE_URL` in your local `main/.env` needs to point to `localhost:5432` for this to work from the host. The Docker containers already use the internal `postgres:5432` hostname automatically.

---

## Verify Everything is Running

### Check container status

```powershell
docker compose ps
```

Expected output:
```
NAME                      STATUS          PORTS
secondbrain-postgres      Up (healthy)    0.0.0.0:5432->5432/tcp
secondbrain-redis         Up (healthy)    0.0.0.0:6379->6379/tcp
secondbrain-main-api      Up (healthy)    0.0.0.0:3001->3001/tcp
secondbrain-ai-service    Up (healthy)    0.0.0.0:8000->8000/tcp
```

### Health check endpoints

```powershell
# Main API
curl http://localhost:3001/health

# AI Service
curl http://localhost:8000/health
```

### Check logs

```powershell
# All services
docker compose logs -f

# Specific service
docker compose logs -f main-api
docker compose logs -f postgres
docker compose logs -f redis
docker compose logs -f ai-service
```

---

## Common Commands

| Action                              | Command                                    |
|-------------------------------------|--------------------------------------------|
| **Start all services**              | `docker compose up -d`                     |
| **Start with rebuild**              | `docker compose up --build -d`             |
| **Stop all services**               | `docker compose down`                      |
| **Stop + delete all data (reset)**  | `docker compose down -v`                   |
| **Restart one service**             | `docker compose restart main-api`          |
| **View logs (follow)**              | `docker compose logs -f`                   |
| **View logs for one service**       | `docker compose logs -f main-api`          |
| **Shell into a container**          | `docker compose exec main-api sh`          |
| **Shell into Postgres**             | `docker compose exec postgres psql -U postgres -d secondbrain` |
| **Run DB migrations**               | See "Run database migrations" above        |
| **Check container resource usage**  | `docker stats`                             |

---

## Development Workflow

### Option A: Run everything in Docker (simplest)

```powershell
docker compose up --build -d
```

Every time you change code, rebuild the changed service:

```powershell
docker compose up --build -d main-api     # Rebuild only the main API
docker compose up --build -d ai-service   # Rebuild only the AI service
```

### Option B: Run only infra in Docker, code locally (recommended for dev)

Run only PostgreSQL and Redis in Docker, run the Node.js and Python apps locally with hot-reload:

```powershell
# Start only infra
docker compose up -d postgres redis

# Run main API locally (in server/main directory)
cd main
npm run dev

# Run AI service locally (in server/ai-service directory — separate terminal)
cd ai-service
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

For this option, your `main/.env` should use `localhost`:
```
DATABASE_URL=postgresql://postgres:root123@localhost:5432/secondbrain
REDIS_URL=redis://localhost:6379
PYTHON_AI_SERVICE_URL=http://localhost:8000
```

---

## Troubleshooting

### "TimescaleDB extension is not installed"

This means the `init-db.sql` script didn't run. This only runs on **first** database creation. Fix:

```powershell
# Option 1: Reset the database volume and recreate
docker compose down -v
docker compose up --build -d

# Option 2: Manually create the extension
docker compose exec postgres psql -U postgres -d secondbrain -c "CREATE EXTENSION IF NOT EXISTS timescaledb;"
```

### "ECONNREFUSED 127.0.0.1:6379" (Redis not found)

This means Redis isn't running. When using Docker, it should be handled by `docker compose up`. If running locally:

```powershell
# Check if Redis container is up
docker compose ps redis

# Restart Redis
docker compose restart redis
```

### "ECONNREFUSED" on PostgreSQL

```powershell
# Check if Postgres container is up
docker compose ps postgres

# Check Postgres logs
docker compose logs postgres
```

### Container keeps restarting

```powershell
# Check exit logs
docker compose logs main-api --tail 50

# Common causes:
# - Missing environment variables → check your .env file
# - Database not ready yet → the depends_on + healthcheck should handle this
# - Port already in use → change the port in .env (e.g., API_PORT=3002)
```

### Port already in use

If you have a local PostgreSQL, Redis, or other service using the same port:

Edit `.env` and change the port mappings:
```
POSTGRES_PORT=5433
REDIS_PORT=6380
API_PORT=3002
AI_SERVICE_PORT=8001
```

### Reset everything from scratch

```powershell
# Nuclear option: stop everything, delete volumes, remove images
docker compose down -v --rmi local
docker compose up --build -d
```

### Windows-specific: Docker Desktop not running

If you see `error during connect: ... Is the docker daemon running?`:
1. Open Docker Desktop from the Start Menu
2. Wait for it to show "Docker Desktop is running"
3. Try the command again

### Windows-specific: WSL2 memory

Docker Desktop on Windows uses WSL2. If it's using too much memory, create/edit `%USERPROFILE%\.wslconfig`:

```ini
[wsl2]
memory=4GB
processors=2
```

Then restart WSL: `wsl --shutdown`

---

## Connecting from your Frontend

The API will be available at:

| Service    | URL                          |
|------------|------------------------------|
| Main API   | `http://localhost:3001`       |
| AI Service | `http://localhost:8000`       |
| WebSocket  | `ws://localhost:3001`         |

Make sure your frontend's API base URL points to `http://localhost:3001`.

---

## File Reference

```
server/
├── docker-compose.yml        # Orchestrates all services
├── .env.docker               # Template — copy to .env
├── .env                      # Your actual config (git-ignored)
├── init-db.sql               # Auto-run on first Postgres startup
├── DOCKER-SETUP.md           # This file
│
├── main/
│   ├── Dockerfile            # Multi-stage Node.js build
│   ├── .dockerignore         # Excludes node_modules, .env, etc.
│   └── ...
│
└── ai-service/
    ├── Dockerfile            # Python FastAPI build
    ├── .dockerignore         # Excludes __pycache__, .env, etc.
    └── ...
```
