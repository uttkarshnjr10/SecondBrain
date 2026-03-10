import { z } from 'zod';

/**
 * Zod schemas for Trade Logging endpoints.
 */

const tradeDirectionEnum = z.enum(['long', 'short']);
const setupTypeEnum = z.enum(['breakout', 'breakdown', 'reversal', 'continuation', 'range']);

/**
 * Log a completed trade
 */
export const logTradeSchema = z.object({
  session_id: z
    .string({ required_error: 'Session ID is required' })
    .uuid('Session ID must be a valid UUID'),

  instrument: z
    .string({ required_error: 'Instrument is required' })
    .min(1)
    .max(50)
    .trim(),

  direction: tradeDirectionEnum,

  entry_price: z
    .number({ required_error: 'Entry price is required' })
    .int('Entry price must be an integer (paise)')
    .positive(),

  exit_price: z
    .number()
    .int('Exit price must be an integer (paise)')
    .positive()
    .nullable()
    .optional(),

  quantity: z
    .number({ required_error: 'Quantity is required' })
    .int()
    .positive(),

  entry_time: z
    .string({ required_error: 'Entry time is required' })
    .datetime('Entry time must be a valid ISO 8601 datetime'),

  exit_time: z
    .string()
    .datetime('Exit time must be a valid ISO 8601 datetime')
    .nullable()
    .optional(),

  pnl_paise: z
    .number()
    .int('P&L must be an integer (paise)')
    .nullable()
    .optional(),

  setup_type: setupTypeEnum.optional(),

  rule_violations: z
    .array(
      z.object({
        check_type: z.string(),
        passed: z.boolean(),
        severity: z.string(),
        message: z.string()
      })
    )
    .default([])
});

/**
 * Query params for listing trades
 */
export const listTradesQuerySchema = z.object({
  page: z
    .string()
    .optional()
    .transform((val) => parseInt(val ?? '1', 10))
    .pipe(z.number().int().positive()),
  limit: z
    .string()
    .optional()
    .transform((val) => parseInt(val ?? '20', 10))
    .pipe(z.number().int().min(1).max(100)),
  from_date: z.string().datetime().optional(),
  to_date: z.string().datetime().optional()
});

/**
 * Type inference
 */
export type LogTradeInput = z.infer<typeof logTradeSchema>;
export type ListTradesQuery = z.infer<typeof listTradesQuerySchema>;
