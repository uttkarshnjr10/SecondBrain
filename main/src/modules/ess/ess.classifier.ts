import { pythonAIClient } from '../../integrations/python-ai.client.js';
import type { EssSignalKey, SignalScore } from '../../shared/types/index.js';
import { DEFAULT_ESS_WEIGHTS } from '../../shared/types/index.js';

/**
 * ESS classifier — wraps Python AI service call with local fallback.
 * Phase 2: weighted average. Phase 3: XGBoost model (same interface).
 */

/**
 * Compute ESS score from 6 signal scores.
 * Tries Python service first, falls back to local weighted average.
 */
export const classifyEss = async (
  signals: Record<EssSignalKey, SignalScore>
): Promise<{ ess_score: number; breakdown: Record<EssSignalKey, number> }> => {
  // Try Python service
  const signalPayload = Object.fromEntries(
    Object.entries(signals).map(([key, val]) => [key, { score: val.score, raw_value: val.raw_value }])
  ) as Record<EssSignalKey, { score: number; raw_value: number }>;

  const aiResult = await pythonAIClient.computeEss(signalPayload);
  if (aiResult) {
    return aiResult;
  }

  // Local fallback: weighted average
  return computeEssLocal(signals);
};

/**
 * Local ESS computation — weighted average of signal scores.
 * Used when Python service is unavailable.
 */
export const computeEssLocal = (
  signals: Record<EssSignalKey, SignalScore>
): { ess_score: number; breakdown: Record<EssSignalKey, number> } => {
  const breakdown = {} as Record<EssSignalKey, number>;
  let weightedSum = 0;

  for (const [key, weight] of Object.entries(DEFAULT_ESS_WEIGHTS)) {
    const signal = signals[key as EssSignalKey];
    const score = signal?.score ?? 0.5;
    breakdown[key as EssSignalKey] = score;
    weightedSum += score * weight;
  }

  // ESS = weighted sum * 100, clamped 0-100
  const ess_score = Math.round(Math.min(100, Math.max(0, weightedSum * 100)));

  return { ess_score, breakdown };
};
