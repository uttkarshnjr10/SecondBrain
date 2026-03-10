import { createHash } from 'crypto';
import { tradeRepository } from './trade.repository.js';
import { guardianService } from '../trade-guardian/guardian.service.js';
import type { LogTradeInput, ListTradesQuery } from './trade.schema.js';
import type { Trade } from '../../db/schema/index.js';

/**
 * Volume bucket thresholds for setup fingerprint.
 */
const VOLUME_BUCKETS = {
  low: 0.5,
  normal: 1.5,
  high: 3.0
  // 'extreme' above 3.0
} as const;

/**
 * Compute the time bucket from entry time (IST, 30-minute windows).
 * e.g. 09:30-10:00, 10:00-10:30
 */
const getTimeBucket = (entryTime: Date): string => {
  // Convert UTC to IST hours/minutes
  const istOffset = 5.5 * 60 * 60 * 1000;
  const ist = new Date(entryTime.getTime() + istOffset);
  const hours = ist.getUTCHours();
  const minutes = ist.getUTCMinutes();
  const bucketStart = minutes < 30 ? '00' : '30';
  const bucketEnd = minutes < 30 ? '30' : '00';
  const endHour = minutes < 30 ? hours : hours + 1;
  return `${hours.toString().padStart(2, '0')}:${bucketStart}-${endHour.toString().padStart(2, '0')}:${bucketEnd}`;
};

/**
 * Compute the volume bucket label.
 */
const getVolumeBucket = (multiplier: number | undefined): string => {
  const m = multiplier ?? 1;
  if (m < VOLUME_BUCKETS.low) return 'low';
  if (m < VOLUME_BUCKETS.normal) return 'normal';
  if (m < VOLUME_BUCKETS.high) return 'high';
  return 'extreme';
};

/**
 * Compute the setup fingerprint — SHA-256 of canonical setup attributes.
 * Used by the backtester in Phase 2 to group similar setups.
 */
const computeFingerprint = (
  instrument: string,
  setupType: string | undefined,
  entryTime: Date,
  volumeMultiplier?: number
): string => {
  const timeBucket = getTimeBucket(entryTime);
  const volumeBucket = getVolumeBucket(volumeMultiplier);
  const input = `${instrument}:${setupType ?? 'unknown'}:${timeBucket}:${volumeBucket}`;
  return createHash('sha256').update(input).digest('hex');
};

/**
 * Trade service — business logic for trade logging.
 */
export class TradeService {
  /**
   * Log a completed trade.
   * Computes the setup fingerprint and optionally updates session stats.
   */
  async logTrade(userId: string, input: LogTradeInput): Promise<Trade> {
    const fingerprint = computeFingerprint(
      input.instrument,
      input.setup_type,
      new Date(input.entry_time)
    );

    const trade = await tradeRepository.create({
      user_id: userId,
      session_id: input.session_id,
      instrument: input.instrument,
      direction: input.direction,
      entry_price: input.entry_price,
      exit_price: input.exit_price ?? null,
      quantity: input.quantity,
      entry_time: new Date(input.entry_time),
      exit_time: input.exit_time ? new Date(input.exit_time) : null,
      pnl_paise: input.pnl_paise ?? null,
      setup_fingerprint: fingerprint,
      rule_violations_json: input.rule_violations
    });

    // Update session stats asynchronously if trade is closed (has P&L)
    if (input.pnl_paise != null) {
      const isLoss = input.pnl_paise < 0;
      guardianService.updateSessionStats(userId, input.pnl_paise, isLoss).catch((err) => {
        console.error('[TRADE] Failed to update session stats:', err);
      });
    }

    return trade;
  }

  /**
   * Get paginated trades for a user.
   */
  async getTrades(userId: string, query: ListTradesQuery) {
    return tradeRepository.findByUserId(userId, {
      page: query.page,
      limit: query.limit,
      ...(query.from_date != null && { fromDate: new Date(query.from_date) }),
      ...(query.to_date != null && { toDate: new Date(query.to_date) })
    });
  }

  /**
   * Get a single trade with all associated rule checks.
   */
  async getTradeById(tradeId: string, userId: string) {
    return tradeRepository.findByIdWithChecks(tradeId, userId);
  }

  /**
   * Get all trades for a specific session.
   */
  async getTradesBySession(sessionId: string, userId: string) {
    return tradeRepository.findBySessionId(sessionId, userId);
  }
}

/**
 * Singleton instance.
 */
export const tradeService = new TradeService();
