import { createApp } from './app.js';
import { env } from './config/env.js';
import { checkDatabaseConnection, closeDatabaseConnection } from './config/database.js';
import { checkRedisConnection, closeRedisConnections } from './config/redis.js';
import { initSocketServer, closeSocketServer } from './realtime/socket.server.js';
import { scheduleDailyReportCron, schedulePatternDetectorCron, closeJobQueue } from './jobs/queue.js';

/**
 * Application entry point.
 * 
 * Startup sequence:
 * 1. Validate environment variables (done in env.ts)
 * 2. Check database connectivity
 * 3. Check Redis connectivity
 * 4. Create Fastify app
 * 5. Start HTTP server
 * 
 * Shutdown sequence (on SIGTERM/SIGINT):
 * 1. Stop accepting new requests
 * 2. Close HTTP server
 * 3. Close database connections
 * 4. Close Redis connections
 * 5. Exit process
 */

let app: Awaited<ReturnType<typeof createApp>> | null = null;

/**
 * Start the application server.
 */
const start = async (): Promise<void> => {
  try {
    console.log('[STARTUP] The Second Brain API starting...');
    console.log(`[STARTUP] Environment: ${env.NODE_ENV}`);
    console.log(`[STARTUP] Port: ${env.PORT}`);

    // Check database connectivity
    console.log('[STARTUP] Checking database connection...');
    await checkDatabaseConnection();

    // Check Redis connectivity
    console.log('[STARTUP] Checking Redis connection...');
    await checkRedisConnection();

    // Create and start Fastify app
    console.log('[STARTUP] Creating Fastify application...');
    app = await createApp();

    await app.listen({
      port: env.PORT,
      host: '0.0.0.0' // Listen on all network interfaces
    });

    // Attach Socket.io to the underlying HTTP server
    const httpServer = app.server;
    initSocketServer(httpServer);
    console.log('[STARTUP] Socket.io server attached');

    // Schedule BullMQ cron jobs
    await scheduleDailyReportCron();
    await schedulePatternDetectorCron();

    console.log(`[STARTUP] Server listening on http://0.0.0.0:${env.PORT}`);
    console.log('[STARTUP] The Second Brain API started successfully ✓');
  } catch (error) {
    console.error('[STARTUP] Failed to start application:', error);
    console.error('[STARTUP] Exiting with code 1');
    process.exit(1);
  }
};

/**
 * Graceful shutdown handler.
 * Ensures all connections are closed properly before process exit.
 * 10-second drain period for in-flight requests, then force-exit.
 */
const gracefulShutdown = async (signal: string): Promise<void> => {
  console.log(`\n[SHUTDOWN] Received ${signal}, starting graceful shutdown...`);

  // Force-exit safety net — 10 seconds max
  const forceExitTimer = setTimeout(() => {
    console.error('[SHUTDOWN] Graceful shutdown timed out after 10s, forcing exit');
    process.exit(1);
  }, 10_000);
  forceExitTimer.unref();

  try {
    if (app) {
      console.log('[SHUTDOWN] Closing job queue...');
      await closeJobQueue();

      console.log('[SHUTDOWN] Closing Socket.io server...');
      await closeSocketServer();

      console.log('[SHUTDOWN] Draining in-flight requests and closing HTTP server...');
      await app.close();
      console.log('[SHUTDOWN] HTTP server closed');
    }

    console.log('[SHUTDOWN] Closing database connections...');
    await closeDatabaseConnection();

    console.log('[SHUTDOWN] Closing Redis connections...');
    await closeRedisConnections();

    console.log('[SHUTDOWN] Graceful shutdown completed');
    clearTimeout(forceExitTimer);
    process.exit(0);
  } catch (error) {
    console.error('[SHUTDOWN] Error during shutdown:', error);
    clearTimeout(forceExitTimer);
    process.exit(1);
  }
};

// Register shutdown handlers
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

// Handle uncaught errors
process.on('uncaughtException', (error) => {
  console.error('[FATAL] Uncaught exception:', error);
  process.exit(1);
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('[FATAL] Unhandled rejection at:', promise, 'reason:', reason);
  process.exit(1);
});

// Start the application
start();
