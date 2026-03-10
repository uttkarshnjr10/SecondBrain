import { z } from 'zod';
import { readFileSync } from 'fs';
import { resolve } from 'path';

// Load .env file into process.env (if it exists and vars aren't already set)
try {
  const envPath = resolve(process.cwd(), '.env');
  const envFile = readFileSync(envPath, 'utf-8');
  for (const line of envFile.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const value = trimmed.slice(eqIdx + 1).trim();
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
} catch {
  // .env file not found — rely on real environment variables
}

/**
 * Environment variable schema with strict validation.
 * All required variables must be present at startup or the app will crash with a clear error message.
 * This is intentional — the application must never start in a broken state.
 */
const envSchema = z.object({
  // Database
  DATABASE_URL: z
    .string({
      required_error: `[STARTUP ERROR] Missing required environment variable: DATABASE_URL
Description: PostgreSQL connection string (e.g. postgresql://user:pass@localhost:5432/secondbrain)`
    })
    .url('DATABASE_URL must be a valid PostgreSQL connection string')
    .startsWith('postgresql', 'DATABASE_URL must be a PostgreSQL connection string'),

  // Redis
  REDIS_URL: z
    .string({
      required_error: `[STARTUP ERROR] Missing required environment variable: REDIS_URL
Description: Redis connection string (e.g. redis://localhost:6379)`
    })
    .url('REDIS_URL must be a valid Redis connection string')
    .startsWith('redis', 'REDIS_URL must be a Redis connection string'),

  // JWT
  JWT_SECRET: z
    .string({
      required_error: `[STARTUP ERROR] Missing required environment variable: JWT_SECRET
Description: Min 32 chars — access token signing key
Generate with: node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`
    })
    .min(32, 'JWT_SECRET must be at least 32 characters for security'),

  JWT_REFRESH_SECRET: z
    .string({
      required_error: `[STARTUP ERROR] Missing required environment variable: JWT_REFRESH_SECRET
Description: Min 32 chars — must differ from JWT_SECRET
Generate with: node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`
    })
    .min(32, 'JWT_REFRESH_SECRET must be at least 32 characters for security'),

  // Encryption
  ENCRYPTION_KEY: z
    .string({
      required_error: `[STARTUP ERROR] Missing required environment variable: ENCRYPTION_KEY
Description: Exactly 32 bytes hex (64 hex characters) — for broker credential encryption
Generate with: node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`
    })
    .length(64, 'ENCRYPTION_KEY must be exactly 64 hex characters (32 bytes)')
    .regex(/^[0-9a-f]{64}$/, 'ENCRYPTION_KEY must be 64 lowercase hexadecimal characters'),

  // Application
  NODE_ENV: z
    .enum(['development', 'staging', 'production'], {
      required_error: `[STARTUP ERROR] Missing required environment variable: NODE_ENV
Description: Must be 'development' | 'staging' | 'production'`
    })
    .default('development'),

  PORT: z
    .string()
    .default('3001')
    .transform((val) => parseInt(val, 10))
    .pipe(z.number().int().positive().max(65535)),

  // CORS
  ALLOWED_ORIGINS: z
    .string({
      required_error: `[STARTUP ERROR] Missing required environment variable: ALLOWED_ORIGINS
Description: Comma-separated CORS origins (e.g. http://localhost:3000,http://localhost:5173)`
    })
    .transform((val) => val.split(',').map((origin) => origin.trim())),

  // Optional
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace'])
    .default('info'),

  // Frontend URL for broker OAuth redirects
  FRONTEND_URL: z
    .string()
    .url()
    .default('http://localhost:5173'),

  // Broker: Zerodha Kite Connect v3
  ZERODHA_API_KEY: z.string().optional(),
  ZERODHA_API_SECRET: z.string().optional(),

  // Broker: Upstox v2
  UPSTOX_API_KEY: z.string().optional(),
  UPSTOX_API_SECRET: z.string().optional(),
  UPSTOX_REDIRECT_URI: z.string().url().optional(),

  // Broker: Angel One SmartAPI
  ANGEL_ONE_API_KEY: z.string().optional(),
  ANGEL_ONE_API_SECRET: z.string().optional(),

  // Phase 2: AI Service
  OPENAI_API_KEY: z
    .string()
    .optional(),

  PYTHON_AI_SERVICE_URL: z
    .string()
    .url()
    .default('http://localhost:8000'),

  // Phase 3: Push Notifications (FCM)
  FCM_PROJECT_ID: z
    .string()
    .optional(),

  FCM_SERVICE_KEY: z
    .string()
    .optional(),

  // Phase 3: Transactional Email (Resend)
  RESEND_API_KEY: z
    .string()
    .optional(),

  // Phase 3: Billing
  RAZORPAY_KEY_ID: z
    .string()
    .optional(),

  RAZORPAY_KEY_SECRET: z
    .string()
    .optional(),

  STRIPE_SECRET_KEY: z
    .string()
    .optional(),

  STRIPE_WEBHOOK_SECRET: z
    .string()
    .optional(),

  RAZORPAY_WEBHOOK_SECRET: z
    .string()
    .optional()
});

/**
 * Parse and validate environment variables.
 * If any required variable is missing or invalid, this will throw immediately with a clear error.
 */
const parseEnv = () => {
  try {
    const parsed = envSchema.parse(process.env);

    // Additional validation: JWT secrets must be different
    if (parsed.JWT_SECRET === parsed.JWT_REFRESH_SECRET) {
      throw new Error(
        '[STARTUP ERROR] JWT_SECRET and JWT_REFRESH_SECRET must be different for security'
      );
    }

    return parsed;
  } catch (error) {
    if (error instanceof z.ZodError) {
      // Format Zod errors clearly
      const messages = error.issues.map((issue) => {
        if (issue.message.startsWith('[STARTUP ERROR]')) {
          return issue.message;
        }
        return `[STARTUP ERROR] ${issue.path.join('.')}: ${issue.message}`;
      });
      console.error(messages.join('\n\n'));
      process.exit(1);
    }
    throw error;
  }
};

/**
 * Validated and typed environment configuration.
 * This is the single source of truth for all configuration.
 * Never access process.env directly outside of this file.
 */
export const env = parseEnv();

/**
 * Type-safe environment configuration type.
 */
export type Env = z.infer<typeof envSchema>;

/**
 * Check if running in production.
 */
export const isProduction = env.NODE_ENV === 'production';

/**
 * Check if running in development.
 */
export const isDevelopment = env.NODE_ENV === 'development';

/**
 * Check if running in staging.
 */
export const isStaging = env.NODE_ENV === 'staging';
