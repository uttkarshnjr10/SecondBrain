import { z } from 'zod';

/**
 * Schema for computing a fingerprint + requesting backtest.
 */
export const backtestSetupSchema = z.object({
  instrument: z.string().min(1).max(50),
  setup_type: z.enum(['breakout', 'breakdown', 'reversal', 'continuation', 'range']),
  entry_hour: z.number().int().min(0).max(23),
  volume_bucket: z.string().min(1).max(20) // e.g. 'low', 'normal', 'high'
});

export type BacktestSetupInput = z.infer<typeof backtestSetupSchema>;

/**
 * Schema for getting backtest by fingerprint directly.
 */
export const backtestFingerprintParamsSchema = z.object({
  fingerprint: z
    .string()
    .length(64, 'Fingerprint must be a 64-character hex string')
    .regex(/^[a-f0-9]+$/, 'Invalid fingerprint format')
});

export type BacktestFingerprintParams = z.infer<typeof backtestFingerprintParamsSchema>;
