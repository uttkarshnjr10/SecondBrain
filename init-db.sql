-- ============================================================
--  Initialization script for Second Brain PostgreSQL database
--  Runs automatically on first container startup
-- ============================================================

-- Enable TimescaleDB extension (required by the application)
CREATE EXTENSION IF NOT EXISTS timescaledb;

-- Enable pgcrypto for UUID generation
CREATE EXTENSION IF NOT EXISTS pgcrypto;
