import Fastify, { type FastifyInstance, type FastifyError } from 'fastify';
import fastifyCookie from '@fastify/cookie';
import fastifyCors from '@fastify/cors';
import fastifyRateLimit from '@fastify/rate-limit';
import { validatorCompiler, serializerCompiler } from 'fastify-type-provider-zod';
import { env, isDevelopment } from './config/env.js';
import { AppError, isOperationalError } from './shared/errors/app-error.js';
import { checkDatabaseConnection } from './config/database.js';
import { checkRedisConnection } from './config/redis.js';

/** Sensitive fields to redact from logs */
const REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["x-api-key"]',
  'req.body.password',
  'req.body.api_key',
  'req.body.api_secret',
  'req.body.fcm_token'
];

/**
 * Create and configure Fastify application instance.
 * This is a factory function that returns a configured Fastify instance.
 * Exported as a function for testing purposes.
 */
export const createApp = async (): Promise<FastifyInstance> => {
  const app = Fastify({
    logger: isDevelopment
      ? {
          level: env.LOG_LEVEL,
          transport: {
            target: 'pino-pretty',
            options: {
              colorize: true,
              translateTime: 'HH:MM:ss',
              ignore: 'pid,hostname'
            }
          },
          redact: REDACT_PATHS
        }
      : {
          level: env.LOG_LEVEL,
          redact: REDACT_PATHS
        },
    // Unique request ID for tracing — uses incoming X-Trace-ID if present
    requestIdHeader: 'x-trace-id',
    requestIdLogLabel: 'traceId',
    genReqId: (req) => {
      return (req.headers['x-trace-id'] as string) ?? crypto.randomUUID();
    },
    disableRequestLogging: false,
    // Trust proxy headers (important for rate limiting by IP)
    trustProxy: true
  });

  // Use Zod for request validation and response serialization
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  // Register plugins
  await app.register(fastifyCookie, {
    secret: env.JWT_REFRESH_SECRET, // Used for signed cookies
    parseOptions: {}
  });

  await app.register(fastifyCors, {
    origin: env.ALLOWED_ORIGINS,
    credentials: true, // Allow cookies
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']
  });

  await app.register(fastifyRateLimit, {
    global: true,
    max: 100, // 100 requests
    timeWindow: '1 minute',
    cache: 10000, // Cache 10k rate limit records in memory
    allowList: (req: { url: string }) => req.url === '/health'
  });

  // Propagate X-Trace-ID in every response
  app.addHook('onSend', async (request, reply) => {
    reply.header('x-trace-id', request.id);
  });

  // Enhanced health check endpoint with dependency status
  app.get('/health', async () => {
    let dbOk = false;
    let redisOk = false;

    try {
      await checkDatabaseConnection();
      dbOk = true;
    } catch { /* db down */ }

    try {
      await checkRedisConnection();
      redisOk = true;
    } catch { /* redis down */ }

    const status = dbOk && redisOk ? 'ok' : 'degraded';

    return {
      status,
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      dependencies: {
        database: dbOk ? 'ok' : 'down',
        redis: redisOk ? 'ok' : 'down'
      }
    };
  });

  // Global error handler
  app.setErrorHandler((error: FastifyError, request, reply) => {
    // Log error with request context
    request.log.error({
      err: error,
      reqId: request.id,
      url: request.url,
      method: request.method
    });

    // Handle Zod validation errors
    if (error.name === 'ZodError') {
      const zodError = error as unknown as { issues: Array<{ path: (string | number)[]; message: string }> };
      return reply.status(422).send({
        error: 'Validation failed',
        details: zodError.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message
        }))
      });
    }

    // Handle custom AppErrors
    if (error instanceof AppError) {
      return reply.status(error.statusCode).send({
        error: error.message,
        ...(error.context && { context: error.context })
      });
    }

    // Handle Fastify validation errors
    if (error.validation) {
      return reply.status(422).send({
        error: 'Validation failed',
        details: error.validation
      });
    }

    // Handle unknown errors
    if (isOperationalError(error)) {
      // Operational error - safe to send message to client
      return reply.status(500).send({
        error: error.message
      });
    }

    // Programmer error - don't leak details
    return reply.status(500).send({
      error: 'Internal server error'
    });
  });

  // 404 handler
  app.setNotFoundHandler((request, reply) => {
    reply.status(404).send({
      error: 'Route not found',
      path: request.url
    });
  });

  // Register module routes
  const { authRoutes } = await import('./modules/auth/auth.routes.js');
  const { strategyRoutes } = await import('./modules/strategy/strategy.routes.js');
  const { guardianRoutes } = await import('./modules/trade-guardian/guardian.routes.js');
  const { tradeRoutes } = await import('./modules/trade/trade.routes.js');
  const { backtesterRoutes } = await import('./modules/backtester/backtester.routes.js');
  const { coachingRoutes } = await import('./modules/coaching/coaching.routes.js');
  const { patternRoutes } = await import('./modules/pattern-detector/pattern-detector.routes.js');
  const { essRoutes } = await import('./modules/ess/ess.routes.js');
  const { teamRoutes } = await import('./modules/team/team.routes.js');
  const { mobileRoutes } = await import('./modules/mobile/mobile.routes.js');
  const { notificationRoutes } = await import('./modules/notifications/notification.routes.js');
  const { billingRoutes } = await import('./modules/billing/billing.routes.js');
  const { brokerRoutes } = await import('./modules/broker/broker.routes.js');
  
  await app.register(authRoutes, { prefix: '/api/v1/auth' });
  await app.register(strategyRoutes, { prefix: '/api/v1/strategies' });
  await app.register(guardianRoutes, { prefix: '/api/v1/guardian' });
  await app.register(tradeRoutes, { prefix: '/api/v1/trades' });
  await app.register(backtesterRoutes, { prefix: '/api/v1/backtester' });
  await app.register(coachingRoutes, { prefix: '/api/v1/coaching' });
  await app.register(patternRoutes, { prefix: '/api/v1/patterns' });
  await app.register(essRoutes, { prefix: '/api/v1/ess' });
  await app.register(teamRoutes, { prefix: '/api/v1/teams' });
  await app.register(mobileRoutes, { prefix: '/api/v1/mobile' });
  await app.register(notificationRoutes, { prefix: '/api/v1/notifications' });
  await app.register(billingRoutes, { prefix: '/api/v1/billing' });
  await app.register(brokerRoutes, { prefix: '/api/v1/broker' });

  return app;
};
