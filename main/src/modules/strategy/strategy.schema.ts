import { z } from 'zod';
import type { StrategyRules } from '../../shared/types/index.js';

/**
 * Zod schemas for strategy endpoints.
 */

/**
 * Setup type enum
 */
const setupTypeEnum = z.enum(['breakout', 'breakdown', 'reversal', 'continuation', 'range']);

/**
 * Day skip condition enum
 */
const skipDayEnum = z.enum(['monday_open', 'expiry_day', 'budget_day', 'event_day']);

/**
 * Strategy rules schema - matches StrategyRules type
 */
export const strategyRulesSchema = z.object({
  entry_conditions: z.object({
    allowed_start_time: z
      .string()
      .regex(/^([0-1][0-9]|2[0-3]):[0-5][0-9]$/, 'Invalid time format. Expected HH:MM'),
    allowed_end_time: z
      .string()
      .regex(/^([0-1][0-9]|2[0-3]):[0-5][0-9]$/, 'Invalid time format. Expected HH:MM'),
    setup_types: z.array(setupTypeEnum).min(1, 'At least one setup type is required'),
    volume_multiplier_min: z.number().min(0.1).max(10)
  }),
  exit_rules: z.object({
    stop_loss_pct: z.number().min(0.1).max(10),
    target_pct: z.number().min(0.1).max(20),
    trailing_stop: z.boolean(),
    stop_never_widen: z.boolean()
  }),
  session_limits: z.object({
    max_trades_per_day: z.number().int().min(1).max(50),
    max_daily_loss_paise: z.number().int().min(10000).max(10000000), // ₹100 to ₹1,00,000
    consecutive_loss_stop: z.number().int().min(1).max(10)
  }),
  skip_conditions: z.object({
    skip_days: z.array(skipDayEnum),
    skip_if_vix_above: z.number().min(10).max(100).nullable()
  })
});

/**
 * Create strategy schema
 */
export const createStrategySchema = z.object({
  name: z
    .string({
      required_error: 'Strategy name is required'
    })
    .min(3, 'Strategy name must be at least 3 characters')
    .max(100, 'Strategy name must be less than 100 characters')
    .trim(),

  raw_text: z
    .string({
      required_error: 'Strategy description is required'
    })
    .min(50, 'Strategy description must be at least 50 characters')
    .max(5000, 'Strategy description must be less than 5000 characters')
    .trim()
});

/**
 * Update strategy schema - partial update
 */
export const updateStrategySchema = z.object({
  name: z.string().min(3).max(100).trim().optional(),
  raw_text: z.string().min(50).max(5000).trim().optional()
});

/**
 * Parse strategy schema - dry run parsing
 */
export const parseStrategySchema = z.object({
  raw_text: z
    .string({
      required_error: 'Strategy text is required'
    })
    .min(50, 'Strategy text must be at least 50 characters')
    .max(5000, 'Strategy text must be less than 5000 characters')
    .trim()
});

/**
 * Query parameters for listing strategies
 */
export const listStrategiesQuerySchema = z.object({
  include_all: z
    .string()
    .optional()
    .transform((val) => val === 'true')
    .default('false') // By default, return only active strategy
});

/**
 * Type inference
 */
export type CreateStrategyInput = z.infer<typeof createStrategySchema>;
export type UpdateStrategyInput = z.infer<typeof updateStrategySchema>;
export type ParseStrategyInput = z.infer<typeof parseStrategySchema>;
export type ListStrategiesQuery = z.infer<typeof listStrategiesQuerySchema>;

/**
 * Response types
 */
export interface StrategyResponse {
  id: string;
  user_id: string;
  name: string;
  version: number;
  rules_json: StrategyRules;
  raw_text: string | null;
  is_active: boolean;
  is_locked: boolean;
  created_at: string;
}

export interface ParseStrategyResponse {
  rules_json: StrategyRules;
  confidence: number; // 0-100 - how confident the parser is
  warnings: string[]; // Potential issues detected
  ambiguities: string[]; // Phase 2: AI-detected ambiguities
  degraded_mode: boolean; // true if AI parser was unavailable
  validation: {
    qualifying_setups_last_30_days: number;
    warning: string | null;
  } | null;
}
