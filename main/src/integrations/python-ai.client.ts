import { env } from '../config/env.js';
import type { StrategyRules, EssSignalKey } from '../shared/types/index.js';
import { logger } from '../shared/utils/logger.js';

/**
 * HTTP client for the Python AI microservice.
 * Provides typed wrappers for the /parse-strategy and /compute-ess endpoints.
 * Falls back gracefully when the service is unavailable.
 */

export interface ParseStrategyAIResponse {
  rules_json: StrategyRules;
  confidence: number;
  ambiguities: string[];
}

export interface ComputeEssAIResponse {
  ess_score: number;
  breakdown: Record<EssSignalKey, number>;
}

export interface PythonAIError {
  available: false;
  error: string;
}

export class PythonAIClient {
  private readonly baseUrl: string;

  constructor() {
    this.baseUrl = env.PYTHON_AI_SERVICE_URL;
  }

  /**
   * Parse a strategy using GPT-4o via the Python service.
   * Returns null if the service is unavailable.
   */
  async parseStrategy(rawText: string): Promise<ParseStrategyAIResponse | null> {
    try {
      const response = await fetch(`${this.baseUrl}/parse-strategy`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ raw_text: rawText }),
        signal: AbortSignal.timeout(15_000) // 15s timeout
      });

      if (!response.ok) {
        logger.error({ status: response.status }, 'Python AI parse-strategy error');
        return null;
      }

      return await response.json() as ParseStrategyAIResponse;
    } catch (error) {
      logger.warn({ err: error instanceof Error ? error.message : 'Unknown error' }, 'Python AI parse-strategy unavailable');
      return null;
    }
  }

  /**
   * Compute ESS score via the Python service.
   * Returns null if the service is unavailable.
   */
  async computeEss(signals: Record<EssSignalKey, { score: number; raw_value: number }>): Promise<ComputeEssAIResponse | null> {
    try {
      const response = await fetch(`${this.baseUrl}/compute-ess`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ signals }),
        signal: AbortSignal.timeout(5_000) // 5s timeout — ESS must be fast
      });

      if (!response.ok) {
        logger.error({ status: response.status }, 'Python AI compute-ess error');
        return null;
      }

      return await response.json() as ComputeEssAIResponse;
    } catch (error) {
      logger.warn({ err: error instanceof Error ? error.message : 'Unknown error' }, 'Python AI compute-ess unavailable');
      return null;
    }
  }

  /**
   * Health check for the Python AI service.
   */
  async isHealthy(): Promise<boolean> {
    try {
      const response = await fetch(`${this.baseUrl}/health`, {
        signal: AbortSignal.timeout(3_000)
      });
      return response.ok;
    } catch {
      return false;
    }
  }
}

/** Singleton */
export const pythonAIClient = new PythonAIClient();
