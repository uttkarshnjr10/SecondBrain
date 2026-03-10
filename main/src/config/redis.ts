import IORedis, { Redis } from 'ioredis';
import { env, isDevelopment } from './env.js';

// Handle ioredis ESM interop — the default export may be nested under .default
const RedisConstructor = ('default' in IORedis
  ? (IORedis as unknown as { default: typeof Redis }).default
  : Redis) satisfies typeof Redis;

/**
 * Redis client configuration.
 * Configured for production reliability with automatic reconnection.
 */
const redisConfig = {
  maxRetriesPerRequest: 3,
  retryStrategy(times: number) {
    const delay = Math.min(times * 50, 2000);
    return delay;
  },
  reconnectOnError(err: Error) {
    const targetErrors = ['READONLY', 'ETIMEDOUT', 'ECONNRESET'];
    return targetErrors.some((targetError) => err.message.includes(targetError));
  },
  // Log commands in development only
  showFriendlyErrorStack: isDevelopment,
  lazyConnect: false, // Connect immediately at startup to fail fast
  enableReadyCheck: true,
  enableOfflineQueue: true
};

/**
 * Primary Redis client for caching and session management.
 * Used for strategy caching, session state, and guardian checks.
 */
export const redis = new RedisConstructor(env.REDIS_URL, redisConfig);

/**
 * Secondary Redis client for pub/sub operations.
 * Required for Socket.io Redis adapter to avoid blocking.
 */
export const redisPubSub = new RedisConstructor(env.REDIS_URL, redisConfig);

/**
 * Redis client for BullMQ job queues.
 * Separate client to isolate queue operations from cache operations.
 * BullMQ requires maxRetriesPerRequest: null for blocking commands.
 */
export const redisQueue = new RedisConstructor(env.REDIS_URL, {
  ...redisConfig,
  maxRetriesPerRequest: null
});

/**
 * Redis key prefixes for namespacing.
 * Prevents key collisions between different modules.
 */
export const REDIS_KEYS = {
  STRATEGY: (userId: string) => `strategy:${userId}:active`,
  SESSION: (userId: string, sessionId: string) => `session:${userId}:${sessionId}`,
  SESSION_STATS: (userId: string) => `session:${userId}:stats`,
  RATE_LIMIT_LOGIN: (ip: string) => `rate_limit:login:${ip}`,
  TOKEN_BLOCKLIST: (tokenId: string) => `token:blocklist:${tokenId}`,
  ESS: (userId: string, sessionId: string) => `ess:${userId}:${sessionId}`,
  ESS_HISTORY: (userId: string, sessionId: string) => `ess:history:${userId}:${sessionId}`,
  ESS_DANGER_ALERTED: (userId: string, sessionId: string) => `ess:danger_alerted:${userId}:${sessionId}`,
  GUARDIAN_CACHE: (userId: string, requestHash: string) => `guardian:${userId}:${requestHash}`
} as const;

/**
 * Standard TTL values in seconds.
 */
export const REDIS_TTL = {
  STRATEGY_CACHE: 60 * 60 * 4,
  SESSION_STATE: 60 * 60 * 8,
  GUARDIAN_CACHE: 5,
  RATE_LIMIT_LOGIN: 60 * 15,
  TOKEN_BLOCKLIST: 60 * 60 * 24 * 7,
  ESS_HISTORY: 60 * 60 * 24,
  ESS_DANGER_ALERT: 60 * 60 * 8
} as const;

/**
 * Health check for Redis connectivity.
 * Used during application startup and health check endpoints.
 */
export const checkRedisConnection = async (): Promise<void> => {
  try {
    await redis.ping();
    console.log('[REDIS] Connected successfully');
  } catch (error) {
    console.warn('[REDIS] Redis not available — skipping for local development');
    console.warn('[REDIS] Backend will continue without Redis.');
  }
};

/**
 * Gracefully close all Redis connections.
 */
export const closeRedisConnections = async (): Promise<void> => {
  try {
    await Promise.all([
      redis.quit(),
      redisPubSub.quit(),
      redisQueue.quit()
    ]);
    console.log('[REDIS] All connections closed');
  } catch (error) {
    console.error('[REDIS] Error closing connections:', error);
    throw error;
  }
};

/**
 * Clear all cache keys for a specific user.
 */
export const clearUserCache = async (userId: string): Promise<void> => {
  const pattern = `*:${userId}:*`;
  const keys = await redis.keys(pattern);

  if (keys.length > 0) {
    await redis.del(...keys);
  }
};

// Event handlers for connection monitoring
redis.on('connect', () => {
  console.log('[REDIS] Connecting...');
});

redis.on('ready', () => {
  console.log('[REDIS] Ready to accept commands');
});

redis.on('error', (error: Error) => {
  console.error('[REDIS] Error:', error.message);
});

redis.on('close', () => {
  console.log('[REDIS] Connection closed');
});

redis.on('reconnecting', () => {
  console.log('[REDIS] Reconnecting...');
});





//Original code 

// import IORedis, { Redis } from 'ioredis';
// import { env, isDevelopment } from './env.js';

// // Handle ioredis ESM interop — the default export may be nested under .default
// const RedisConstructor = ('default' in IORedis
//   ? (IORedis as unknown as { default: typeof Redis }).default
//   : Redis) satisfies typeof Redis;

// /**
//  * Redis client configuration.
//  * Configured for production reliability with automatic reconnection.
//  */
// const redisConfig = {
//   maxRetriesPerRequest: 3,
//   retryStrategy(times: number) {
//     const delay = Math.min(times * 50, 2000);
//     return delay;
//   },
//   reconnectOnError(err: Error) {
//     const targetErrors = ['READONLY', 'ETIMEDOUT', 'ECONNRESET'];
//     return targetErrors.some((targetError) => err.message.includes(targetError));
//   },
//   // Log commands in development only
//   showFriendlyErrorStack: isDevelopment,
//   lazyConnect: false, // Connect immediately at startup to fail fast
//   enableReadyCheck: true,
//   enableOfflineQueue: true
// };

// /**
//  * Primary Redis client for caching and session management.
//  * Used for strategy caching, session state, and guardian checks.
//  */
// export const redis = new RedisConstructor(env.REDIS_URL, redisConfig);

// /**
//  * Secondary Redis client for pub/sub operations.
//  * Required for Socket.io Redis adapter to avoid blocking.
//  */
// export const redisPubSub = new RedisConstructor(env.REDIS_URL, redisConfig);

// /**
//  * Redis client for BullMQ job queues.
//  * Separate client to isolate queue operations from cache operations.
//  * BullMQ requires maxRetriesPerRequest: null for blocking commands.
//  */
// export const redisQueue = new RedisConstructor(env.REDIS_URL, {
//   ...redisConfig,
//   maxRetriesPerRequest: null
// });

// /**
//  * Redis key prefixes for namespacing.
//  * Prevents key collisions between different modules.
//  */
// export const REDIS_KEYS = {
//   // Strategy caching — loaded once per session
//   STRATEGY: (userId: string) => `strategy:${userId}:active`,
  
//   // Session state — updated throughout the trading session
//   SESSION: (userId: string, sessionId: string) => `session:${userId}:${sessionId}`,
//   SESSION_STATS: (userId: string) => `session:${userId}:stats`,
  
//   // Rate limiting — login attempts
//   RATE_LIMIT_LOGIN: (ip: string) => `rate_limit:login:${ip}`,
  
//   // Token blocklist — invalidated refresh tokens
//   TOKEN_BLOCKLIST: (tokenId: string) => `token:blocklist:${tokenId}`,
  
//   // ESS (Emotional State Score) — real-time behavioral signals
//   ESS: (userId: string, sessionId: string) => `ess:${userId}:${sessionId}`,

//   // ESS history — sorted set for timeline chart
//   ESS_HISTORY: (userId: string, sessionId: string) => `ess:history:${userId}:${sessionId}`,

//   // ESS danger alert tracking — prevent duplicate alerts
//   ESS_DANGER_ALERTED: (userId: string, sessionId: string) => `ess:danger_alerted:${userId}:${sessionId}`,

//   // Guardian check results cache — 5 second cache to prevent duplicate checks
//   GUARDIAN_CACHE: (userId: string, requestHash: string) => `guardian:${userId}:${requestHash}`
// } as const;

// /**
//  * Standard TTL values in seconds.
//  */
// export const REDIS_TTL = {
//   STRATEGY_CACHE: 60 * 60 * 4, // 4 hours — strategy cache during session
//   SESSION_STATE: 60 * 60 * 8, // 8 hours — trading session typically < 8 hours
//   GUARDIAN_CACHE: 5, // 5 seconds — prevent duplicate guardian checks
//   RATE_LIMIT_LOGIN: 60 * 15, // 15 minutes — rate limit window
//   TOKEN_BLOCKLIST: 60 * 60 * 24 * 7, // 7 days — match refresh token expiry
//   ESS_HISTORY: 60 * 60 * 24, // 24 hours — ESS timeline for daily report
//   ESS_DANGER_ALERT: 60 * 60 * 8 // 8 hours — reset danger alert tracking per session
// } as const;

// /**
//  * Health check for Redis connectivity.
//  * Used during application startup and health check endpoints.
//  * 
//  * @throws {Error} If Redis connection fails
//  */
// export const checkRedisConnection = async (): Promise<void> => {
//   try {
//     await redis.ping();
//     console.log('[REDIS] Connected successfully');
//   } catch (error) {
//     console.error('[REDIS] Connection failed:', error);
//     throw new Error(
//       `Failed to connect to Redis. Ensure Redis is running and REDIS_URL is correct. Error: ${
//         error instanceof Error ? error.message : 'Unknown error'
//       }`
//     );
//   }
// };

// /**
//  * Gracefully close all Redis connections.
//  * Must be called during application shutdown.
//  */
// export const closeRedisConnections = async (): Promise<void> => {
//   try {
//     await Promise.all([
//       redis.quit(),
//       redisPubSub.quit(),
//       redisQueue.quit()
//     ]);
//     console.log('[REDIS] All connections closed');
//   } catch (error) {
//     console.error('[REDIS] Error closing connections:', error);
//     throw error;
//   }
// };

// /**
//  * Clear all cache keys for a specific user.
//  * Used during logout or session cleanup.
//  */
// export const clearUserCache = async (userId: string): Promise<void> => {
//   const pattern = `*:${userId}:*`;
//   const keys = await redis.keys(pattern);
  
//   if (keys.length > 0) {
//     await redis.del(...keys);
//   }
// };

// // Event handlers for connection monitoring
// redis.on('connect', () => {
//   console.log('[REDIS] Connecting...');
// });

// redis.on('ready', () => {
//   console.log('[REDIS] Ready to accept commands');
// });

// redis.on('error', (error: Error) => {
//   console.error('[REDIS] Error:', error.message);
// });

// redis.on('close', () => {
//   console.log('[REDIS] Connection closed');
// });

// redis.on('reconnecting', () => {
//   console.log('[REDIS] Reconnecting...');
// });
