import { z } from 'zod';

/**
 * Zod schemas for Trade Guardian endpoints.
 */

const tradeDirectionEnum = z.enum(['long', 'short']);
const setupTypeEnum = z.enum(['breakout', 'breakdown', 'reversal', 'continuation', 'range']);
const instrumentTypeEnum = z.enum(['equity', 'option']);

/**
 * Options context for option trades
 */
const optionsContextSchema = z.object({
  iv_rank: z.number().min(0).max(100),
  iv_rank_min: z.number().min(0).max(100).optional(),
  iv_rank_max: z.number().min(0).max(100).optional(),
  days_to_expiry: z.number().nonnegative(),
  delta: z.number().min(-1).max(1),
  theta: z.number(),
  premium_paid_paise: z.number().int().positive()
});

/**
 * Trade evaluation request — submitted before every trade
 */
export const evaluateTradeSchema = z.object({
  instrument: z
    .string({ required_error: 'Instrument is required' })
    .min(1, 'Instrument cannot be empty')
    .max(50, 'Instrument name too long')
    .trim(),

  direction: tradeDirectionEnum,

  entry_price: z
    .number({ required_error: 'Entry price is required' })
    .int('Entry price must be an integer (paise)')
    .positive('Entry price must be positive'),

  stop_loss_price: z
    .number({ required_error: 'Stop loss price is required' })
    .int('Stop loss price must be an integer (paise)')
    .nonnegative('Stop loss price must be non-negative'),

  target_price: z
    .number({ required_error: 'Target price is required' })
    .int('Target price must be an integer (paise)')
    .positive('Target price must be positive'),

  quantity: z
    .number({ required_error: 'Quantity is required' })
    .int('Quantity must be an integer')
    .positive('Quantity must be positive'),

  setup_type: setupTypeEnum.optional(),

  instrument_type: instrumentTypeEnum.optional(),

  options_context: optionsContextSchema.optional()
});

/**
 * Session start request
 */
export const startSessionSchema = z.object({
  // No body required — session is tied to authenticated user
});

/**
 * Type inference
 */
export type EvaluateTradeInput = z.infer<typeof evaluateTradeSchema>;
