import { backtesterRepository } from './backtester.repository.js';
import type { BacktestResult } from '../../shared/types/index.js';

/**
 * Backtester service — instant backtesting via setup fingerprint.
 * Returns performance statistics for a specific setup in < 2 seconds.
 */
export class BacktesterService {
  /**
   * Get full backtest result for a setup fingerprint.
   */
  async getBacktestResult(userId: string, fingerprint: string): Promise<BacktestResult | null> {
    const [stats, timeBuckets, dayPerf] = await Promise.all([
      backtesterRepository.getStatsByFingerprint(userId, fingerprint),
      backtesterRepository.getTimeBucketPerformance(userId, fingerprint),
      backtesterRepository.getDayOfWeekPerformance(userId, fingerprint)
    ]);

    if (!stats) return null;

    // Compute R-multiples: avg_win / avg_loss and avg_loss / avg_loss = 1.0
    const avgLoss = stats.avg_loss_paise || 1; // avoid division by zero
    const avgWinR = stats.avg_win_paise / avgLoss;
    const avgLossR = 1.0; // by definition, 1R

    const winRate = stats.win_rate;
    const lossRate = 1 - winRate;
    const expectedValue = winRate * avgWinR - lossRate * avgLossR;

    // Find best and worst time buckets
    let bestTime = 'N/A';
    let worstTime = 'N/A';
    if (timeBuckets.length > 0) {
      const sorted = [...timeBuckets].sort((a, b) => b.win_rate - a.win_rate);
      bestTime = sorted[0]!.hour_bucket;
      worstTime = sorted[sorted.length - 1]!.hour_bucket;
    }

    // Build day-of-week record
    const performanceByDay: Record<string, number> = {};
    for (const row of dayPerf) {
      performanceByDay[row.day_of_week] = row.win_rate;
    }

    return {
      fingerprint,
      sample_count: stats.sample_count,
      low_confidence: stats.sample_count < 20,
      win_rate: winRate,
      avg_win_r: parseFloat(avgWinR.toFixed(2)),
      avg_loss_r: avgLossR,
      expected_value: parseFloat(expectedValue.toFixed(3)),
      max_consecutive_losses: stats.max_consecutive_losses,
      best_time_bucket: bestTime,
      worst_time_bucket: worstTime,
      performance_by_day: performanceByDay
    };
  }

  /**
   * Compute a setup fingerprint from trade attributes.
   * Format: sha256(`${instrument}:${setup_type}:${time_bucket}:${volume_bucket}`)
   */
  async computeFingerprint(
    instrument: string,
    setupType: string,
    entryHour: number,
    volumeBucket: string
  ): Promise<string> {
    const raw = `${instrument}:${setupType}:${entryHour}:${volumeBucket}`;
    const encoder = new TextEncoder();
    const data = encoder.encode(raw);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
  }
}

/** Singleton */
export const backtesterService = new BacktesterService();
