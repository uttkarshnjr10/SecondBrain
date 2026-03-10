import type { FastifyRequest, FastifyReply } from 'fastify';
import { redis } from '../../config/redis.js';
import { RateLimitError } from '../errors/app-error.js';

/**
 * Rate limit configuration
 */
interface RateLimitConfig {
  max: number; // Maximum requests
  windowSeconds: number; // Time window in seconds
  keyPrefix: string; // Redis key prefix
}

/**
 * Create a rate limiting middleware with custom configuration.
 * 
 * @param config - Rate limit configuration
 * @returns Fastify preHandler hook
 * 
 * @example
 * // Limit to 10 requests per minute
 * const limiter = createRateLimiter({
 *   max: 10,
 *   windowSeconds: 60,
 *   keyPrefix: 'rate_limit:api'
 * });
 * 
 * app.get('/api/endpoint', { preHandler: limiter }, handler);
 */
export const createRateLimiter = (config: RateLimitConfig) => {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    // Get client IP (respect X-Forwarded-For if behind proxy)
    const ip = request.ip;
    const key = `${config.keyPrefix}:${ip}`;

    try {
      // Increment counter
      const count = await redis.incr(key);

      // Set expiry on first request
      if (count === 1) {
        await redis.expire(key, config.windowSeconds);
      }

      // Check if limit exceeded
      if (count > config.max) {
        const ttl = await redis.ttl(key);
        throw new RateLimitError(
          `Rate limit exceeded. Try again in ${ttl} seconds.`,
          ttl
        );
      }

      // Add rate limit headers
      reply.header('X-RateLimit-Limit', config.max);
      reply.header('X-RateLimit-Remaining', Math.max(0, config.max - count));
      reply.header('X-RateLimit-Reset', Math.floor(Date.now() / 1000) + (await redis.ttl(key)));
    } catch (error) {
      // Re-throw RateLimitError
      if (error instanceof RateLimitError) {
        throw error;
      }

      // Log Redis errors but don't block requests if Redis is down
      request.log.error({ err: error }, 'Rate limiter Redis error');
    }
  };
};

/**
 * Pre-configured rate limiters for common use cases
 */

/**
 * Strict rate limiter for authentication endpoints.
 * 5 requests per 15 minutes per IP.
 */
export const strictRateLimiter = createRateLimiter({
  max: 5,
  windowSeconds: 15 * 60,
  keyPrefix: 'rate_limit:strict'
});

/**
 * Standard rate limiter for general API endpoints.
 * 100 requests per minute per IP.
 */
export const standardRateLimiter = createRateLimiter({
  max: 100,
  windowSeconds: 60,
  keyPrefix: 'rate_limit:standard'
});

/**
 * Relaxed rate limiter for read-only endpoints.
 * 300 requests per minute per IP.
 */
export const relaxedRateLimiter = createRateLimiter({
  max: 300,
  windowSeconds: 60,
  keyPrefix: 'rate_limit:relaxed'
});
