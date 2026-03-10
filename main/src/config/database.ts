import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { env, isDevelopment } from './env.js';
import * as schema from '../db/schema/index.js';

/**
 * PostgreSQL connection pool configuration.
 * Configured for production reliability and performance.
 */
const poolConfig = {
  connectionString: env.DATABASE_URL,
  max: isDevelopment ? 5 : 20, // Maximum pool size
  idleTimeoutMillis: 30000, // Close idle connections after 30 seconds
  connectionTimeoutMillis: 10000, // Fail fast if connection takes > 10 seconds
  // Enable statement timeout to prevent long-running queries
  statement_timeout: 30000, // 30 seconds
  // Enable query timeout
  query_timeout: 30000
};

/**
 * PostgreSQL connection pool.
 * Reused across all database operations for connection pooling efficiency.
 */
export const pool = new Pool(poolConfig);

/**
 * Drizzle ORM instance with TimescaleDB support.
 * Type-safe database access with full schema inference.
 */
export const db = drizzle(pool, { schema });

/**
 * Health check for database connectivity.
 * Used during application startup and health check endpoints.
 * 
 * @throws {Error} If database connection fails
 */
export const checkDatabaseConnection = async (): Promise<void> => {
  try {
    const client = await pool.connect();
    try {
      // Verify connection and TimescaleDB extension
      const result = await client.query<{ version: string }>(
        "SELECT extversion as version FROM pg_extension WHERE extname = 'timescaledb'"
      );

      // Disabled TimescaleDB requirement for local development
      // if (result.rows.length === 0) {
      //   throw new Error(
      //     'TimescaleDB extension is not installed. Run: CREATE EXTENSION IF NOT EXISTS timescaledb;'
      //   );
      // }

      console.log(`[DATABASE] Connected to PostgreSQL`);
    } finally {
      client.release();
    }
  } catch (error) {
    console.error('[DATABASE] Connection failed:', error);
    throw new Error(
      `Failed to connect to database. Ensure PostgreSQL is running and DATABASE_URL is correct. Error: ${
        error instanceof Error ? error.message : 'Unknown error'
      }`
    );
  }
};

/**
 * Gracefully close all database connections.
 * Must be called during application shutdown.
 */
export const closeDatabaseConnection = async (): Promise<void> => {
  try {
    await pool.end();
    console.log('[DATABASE] Connection pool closed');
  } catch (error) {
    console.error('[DATABASE] Error closing connection pool:', error);
    throw error;
  }
};

/**
 * Execute raw SQL with TimescaleDB-specific functionality.
 * Use sparingly — prefer Drizzle ORM queries for type safety.
 */
export const executeRawSQL = async <T extends Record<string, unknown> = Record<string, unknown>>(
  query: string,
  params: unknown[] = []
): Promise<T[]> => {
  const client = await pool.connect();
  try {
    const result = await client.query<T>(query, params);
    return result.rows;
  } finally {
    client.release();
  }
};








//Original code 

// import { drizzle } from 'drizzle-orm/node-postgres';
// import { Pool } from 'pg';
// import { env, isDevelopment } from './env.js';
// import * as schema from '../db/schema/index.js';

// /**
//  * PostgreSQL connection pool configuration.
//  * Configured for production reliability and performance.
//  */
// const poolConfig = {
//   connectionString: env.DATABASE_URL,
//   max: isDevelopment ? 5 : 20, // Maximum pool size
//   idleTimeoutMillis: 30000, // Close idle connections after 30 seconds
//   connectionTimeoutMillis: 10000, // Fail fast if connection takes > 10 seconds
//   // Enable statement timeout to prevent long-running queries
//   statement_timeout: 30000, // 30 seconds
//   // Enable query timeout
//   query_timeout: 30000
// };

// /**
//  * PostgreSQL connection pool.
//  * Reused across all database operations for connection pooling efficiency.
//  */
// export const pool = new Pool(poolConfig);

// /**
//  * Drizzle ORM instance with TimescaleDB support.
//  * Type-safe database access with full schema inference.
//  */
// export const db = drizzle(pool, { schema });

// /**
//  * Health check for database connectivity.
//  * Used during application startup and health check endpoints.
//  * 
//  * @throws {Error} If database connection fails
//  */
// export const checkDatabaseConnection = async (): Promise<void> => {
//   try {
//     const client = await pool.connect();
//     try {
//       // Verify connection and TimescaleDB extension
//       const result = await client.query<{ version: string }>(
//         "SELECT extversion as version FROM pg_extension WHERE extname = 'timescaledb'"
//       );

//       if (result.rows.length === 0) {
//         throw new Error(
//           'TimescaleDB extension is not installed. Run: CREATE EXTENSION IF NOT EXISTS timescaledb;'
//         );
//       }

//       const timescaleVersion = result.rows[0]?.version;
//       console.log(`[DATABASE] Connected to PostgreSQL with TimescaleDB ${timescaleVersion}`);
//     } finally {
//       client.release();
//     }
//   } catch (error) {
//     console.error('[DATABASE] Connection failed:', error);
//     throw new Error(
//       `Failed to connect to database. Ensure PostgreSQL is running and DATABASE_URL is correct. Error: ${
//         error instanceof Error ? error.message : 'Unknown error'
//       }`
//     );
//   }
// };

// /**
//  * Gracefully close all database connections.
//  * Must be called during application shutdown.
//  */
// export const closeDatabaseConnection = async (): Promise<void> => {
//   try {
//     await pool.end();
//     console.log('[DATABASE] Connection pool closed');
//   } catch (error) {
//     console.error('[DATABASE] Error closing connection pool:', error);
//     throw error;
//   }
// };

// /**
//  * Execute raw SQL with TimescaleDB-specific functionality.
//  * Use sparingly — prefer Drizzle ORM queries for type safety.
//  */
// export const executeRawSQL = async <T extends Record<string, unknown> = Record<string, unknown>>(
//   query: string,
//   params: unknown[] = []
// ): Promise<T[]> => {
//   const client = await pool.connect();
//   try {
//     const result = await client.query<T>(query, params);
//     return result.rows;
//   } finally {
//     client.release();
//   }
// };
