/**
 * Database migration utility.
 * 
 * Run this after generating Drizzle migrations to:
 * 1. Apply migrations (create tables)
 * 2. Create TimescaleDB hypertables
 * 3. Create performance indexes
 * 
 * Usage: tsx src/db/migrate.ts
 */

import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import { env } from '../config/env.js';
import { createHypertables, createIndexes } from './schema/index.js';

const runMigrations = async (): Promise<void> => {
  console.log('[MIGRATE] Starting database migrations...');
  
  const pool = new Pool({
    connectionString: env.DATABASE_URL
  });

  const db = drizzle(pool);

  try {
    // Step 1: Verify TimescaleDB extension exists
    console.log('[MIGRATE] Checking TimescaleDB extension...');
    const extensionResult = await pool.query(
      "SELECT extversion as version FROM pg_extension WHERE extname = 'timescaledb'"
    );

    if (extensionResult.rows.length === 0) {
      console.log('[MIGRATE] Creating TimescaleDB extension...');
      await pool.query('CREATE EXTENSION IF NOT EXISTS timescaledb;');
      console.log('[MIGRATE] TimescaleDB extension created ✓');
    } else {
      const version = extensionResult.rows[0]?.version;
      console.log(`[MIGRATE] TimescaleDB ${version} detected ✓`);
    }

    // Step 2: Run Drizzle migrations (create tables)
    console.log('[MIGRATE] Running Drizzle migrations...');
    await migrate(db, { migrationsFolder: './src/db/migrations' });
    console.log('[MIGRATE] Drizzle migrations completed ✓');

    // Step 3: Create TimescaleDB hypertables
    console.log('[MIGRATE] Creating TimescaleDB hypertables...');
    for (const hypertableSql of createHypertables) {
      await db.execute(hypertableSql);
    }
    console.log('[MIGRATE] Hypertables created ✓');

    // Step 4: Create indexes
    console.log('[MIGRATE] Creating performance indexes...');
    for (const indexSql of createIndexes) {
      await db.execute(indexSql);
    }
    console.log('[MIGRATE] Indexes created ✓');

    console.log('[MIGRATE] All migrations completed successfully ✓');
  } catch (error) {
    console.error('[MIGRATE] Migration failed:', error);
    throw error;
  } finally {
    await pool.end();
  }
};

// Always run when executed
runMigrations()
  .then(() => {
    console.log('[MIGRATE] Exiting with success');
    process.exit(0);
  })
  .catch((error) => {
    console.error('[MIGRATE] Exiting with error:', error);
    process.exit(1);
  });

export { runMigrations };