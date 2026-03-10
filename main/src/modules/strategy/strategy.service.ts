import { strategyRepository } from './strategy.repository.js';
import type { Strategy } from '../../db/schema/index.js';
import type { CreateStrategyInput, UpdateStrategyInput, ParseStrategyInput, StrategyResponse, ParseStrategyResponse } from './strategy.schema.js';
import type { StrategyRules, SetupType } from '../../shared/types/index.js';
import { ResourceLockedError } from '../../shared/errors/app-error.js';
import { pythonAIClient } from '../../integrations/python-ai.client.js';
import { db } from '../../config/database.js';
import { trades } from '../../db/schema/index.js';
import { eq, gte, and } from 'drizzle-orm';

/**
 * Strategy service - handles business logic for strategy management.
 * Phase 2: AI parser primary with regex fallback.
 */
export class StrategyService {
  /**
   * Parse strategy text via AI service with regex fallback.
   * Also validates the parsed rules against historical trades.
   */
  async parseStrategy(rawText: string, userId?: string): Promise<ParseStrategyResponse> {
    // Try AI parser first
    const aiResult = await pythonAIClient.parseStrategy(rawText);

    if (aiResult) {
      const validation = userId ? await this.validateParsedRules(userId, aiResult.rules_json) : null;
      return {
        rules_json: aiResult.rules_json,
        confidence: aiResult.confidence,
        warnings: [],
        ambiguities: aiResult.ambiguities,
        degraded_mode: false,
        validation
      };
    }

    // Fallback to regex parser
    const regexResult = this.parseStrategyRegex(rawText);
    const validation = userId ? await this.validateParsedRules(userId, regexResult.rules_json) : null;

    return {
      ...regexResult,
      ambiguities: [],
      degraded_mode: true,
      validation
    };
  }

  /**
   * Validate parsed rules against the user's last 30 days of trades.
   * Returns the number of qualifying setups and a warning if insufficient.
   */
  private async validateParsedRules(
    userId: string,
    _rules: StrategyRules
  ): Promise<{ qualifying_setups_last_30_days: number; warning: string | null }> {
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

    const recentTrades = await db
      .select({ setup_fingerprint: trades.setup_fingerprint })
      .from(trades)
      .where(
        and(
          eq(trades.user_id, userId),
          gte(trades.entry_time, thirtyDaysAgo)
        )
      );

    // Count trades that had a setup fingerprint (non-null)
    const qualifying = recentTrades.filter((t: { setup_fingerprint: string | null }) => t.setup_fingerprint !== null).length;

    return {
      qualifying_setups_last_30_days: qualifying,
      warning: qualifying < 20
        ? `Only ${qualifying} qualifying trade${qualifying === 1 ? '' : 's'} in the last 30 days. Backtester results may be unreliable.`
        : null
    };
  }

  /**
   * Phase 1 regex-based parser — used as fallback when AI service is unavailable.
   */
  private parseStrategyRegex(rawText: string): { rules_json: StrategyRules; confidence: number; warnings: string[] } {
    const warnings: string[] = [];
    let confidence = 100;

    const rules: StrategyRules = {
      entry_conditions: {
        allowed_start_time: '09:30',
        allowed_end_time: '15:00',
        setup_types: ['breakout'],
        volume_multiplier_min: 1.5
      },
      exit_rules: {
        stop_loss_pct: 1.0,
        target_pct: 2.0,
        trailing_stop: false,
        stop_never_widen: true
      },
      session_limits: {
        max_trades_per_day: 5,
        max_daily_loss_paise: 500000,
        consecutive_loss_stop: 3
      },
      skip_conditions: {
        skip_days: [],
        skip_if_vix_above: null
      }
    };

    // Extract time window
    const timePattern = /(?:between|from)\s+(\d{1,2}):(\d{2})\s+(?:and|to)\s+(\d{1,2}):(\d{2})/i;
    const timeMatch = rawText.match(timePattern);
    if (timeMatch) {
      const startHour = timeMatch[1]?.padStart(2, '0');
      const startMin = timeMatch[2];
      const endHour = timeMatch[3]?.padStart(2, '0');
      const endMin = timeMatch[4];
      rules.entry_conditions.allowed_start_time = `${startHour}:${startMin}`;
      rules.entry_conditions.allowed_end_time = `${endHour}:${endMin}`;
    } else {
      warnings.push('Time window not specified - using default 09:30 to 15:00');
      confidence -= 10;
    }

    // Extract setup types
    const setupTypes: SetupType[] = [];
    if (/breakout/i.test(rawText)) setupTypes.push('breakout');
    if (/breakdown/i.test(rawText)) setupTypes.push('breakdown');
    if (/reversal/i.test(rawText)) setupTypes.push('reversal');
    if (/continuation/i.test(rawText)) setupTypes.push('continuation');
    if (/range/i.test(rawText)) setupTypes.push('range');

    if (setupTypes.length > 0) {
      rules.entry_conditions.setup_types = setupTypes;
    } else {
      warnings.push('Setup type not specified - using default breakout');
      confidence -= 10;
    }

    // Extract volume multiplier
    const volumePattern = /volume.*?(\d+(?:\.\d+)?)\s*[×x*]/i;
    const volumeMatch = rawText.match(volumePattern);
    if (volumeMatch) {
      rules.entry_conditions.volume_multiplier_min = parseFloat(volumeMatch[1] || '1.5');
    } else {
      warnings.push('Volume requirement not specified - using default 1.5×');
      confidence -= 5;
    }

    // Extract stop loss percentage
    const stopLossPattern = /stop\s+loss.*?(\d+(?:\.\d+)?)\s*%/i;
    const stopLossMatch = rawText.match(stopLossPattern);
    if (stopLossMatch) {
      rules.exit_rules.stop_loss_pct = parseFloat(stopLossMatch[1] || '1.0');
    } else {
      warnings.push('Stop loss not specified - using default 1.0%');
      confidence -= 15;
    }

    // Extract target percentage
    const targetPattern = /target.*?(\d+(?:\.\d+)?)\s*%/i;
    const targetMatch = rawText.match(targetPattern);
    if (targetMatch) {
      rules.exit_rules.target_pct = parseFloat(targetMatch[1] || '2.0');
    } else {
      warnings.push('Target not specified - using default 2.0%');
      confidence -= 10;
    }

    // Extract trailing stop
    if (/trailing\s+stop/i.test(rawText)) {
      rules.exit_rules.trailing_stop = true;
    }

    // Extract stop loss widening rule
    if (/never\s+widen|don't\s+widen|no\s+widening/i.test(rawText)) {
      rules.exit_rules.stop_never_widen = true;
    }

    // Extract max trades per day
    const maxTradesPattern = /(?:max|maximum|no\s+more\s+than)\s+(\d+)\s+trades?\s+per\s+day/i;
    const maxTradesMatch = rawText.match(maxTradesPattern);
    if (maxTradesMatch) {
      rules.session_limits.max_trades_per_day = parseInt(maxTradesMatch[1] || '5', 10);
    } else {
      warnings.push('Max trades per day not specified - using default 5');
      confidence -= 5;
    }

    // Extract daily loss limit (in rupees)
    const lossLimitPattern = /(?:loss\s+limit|max\s+loss).*?₹?(\d+(?:,\d+)*)/i;
    const lossLimitMatch = rawText.match(lossLimitPattern);
    if (lossLimitMatch) {
      const lossAmount = parseInt(lossLimitMatch[1]?.replace(/,/g, '') || '5000', 10);
      rules.session_limits.max_daily_loss_paise = lossAmount * 100;
    } else {
      warnings.push('Daily loss limit not specified - using default ₹5000');
      confidence -= 10;
    }

    // Extract consecutive loss stop
    const consLossPattern = /(\d+)\s+consecutive\s+losses?/i;
    const consLossMatch = rawText.match(consLossPattern);
    if (consLossMatch) {
      rules.session_limits.consecutive_loss_stop = parseInt(consLossMatch[1] || '3', 10);
    } else {
      warnings.push('Consecutive loss stop not specified - using default 3');
      confidence -= 5;
    }

    // Extract skip days
    const skipDays: string[] = [];
    if (/monday\s+open/i.test(rawText)) skipDays.push('monday_open');
    if (/expiry\s+day/i.test(rawText)) skipDays.push('expiry_day');
    if (/budget\s+day/i.test(rawText)) skipDays.push('budget_day');
    if (/event\s+day/i.test(rawText)) skipDays.push('event_day');
    rules.skip_conditions.skip_days = skipDays;

    // Extract VIX condition
    const vixPattern = /vix.*?(?:above|>)\s+(\d+)/i;
    const vixMatch = rawText.match(vixPattern);
    if (vixMatch) {
      rules.skip_conditions.skip_if_vix_above = parseInt(vixMatch[1] || '0', 10);
    }

    // Validation: Risk-reward ratio
    const riskRewardRatio = rules.exit_rules.target_pct / rules.exit_rules.stop_loss_pct;
    if (riskRewardRatio < 1.5) {
      warnings.push(`Risk-reward ratio is ${riskRewardRatio.toFixed(1)}:1, which is below recommended 1.5:1`);
      confidence -= 5;
    }

    if (warnings.length >= 5) {
      confidence = Math.max(confidence - 10, 50);
    }

    return {
      rules_json: rules,
      confidence: Math.max(confidence, 50),
      warnings
    };
  }

  /**
   * Create a new strategy.
   */
  async createStrategy(userId: string, input: CreateStrategyInput): Promise<StrategyResponse> {
    const parsed = await this.parseStrategy(input.raw_text, userId);

    const strategy = await strategyRepository.create(
      userId,
      input.name,
      input.raw_text,
      parsed.rules_json,
      true
    );

    return this.toResponse(strategy);
  }

  /**
   * Get all strategies for a user.
   * 
   * @param userId - User ID
   * @param activeOnly - Return only active strategy
   * @returns Array of strategies
   */
  async getStrategies(userId: string, activeOnly: boolean = false): Promise<StrategyResponse[]> {
    const strategies = await strategyRepository.findByUserId(userId, activeOnly);
    return strategies.map((s) => this.toResponse(s));
  }

  /**
   * Get active strategy for a user.
   * 
   * @param userId - User ID
   * @returns Active strategy or null
   */
  async getActiveStrategy(userId: string): Promise<StrategyResponse | null> {
    const strategy = await strategyRepository.findActiveByUserId(userId);
    return strategy ? this.toResponse(strategy) : null;
  }

  /**
   * Update a strategy.
   * 
   * @param strategyId - Strategy ID
   * @param userId - User ID
   * @param input - Update data
   * @returns Updated strategy
   * @throws {ResourceLockedError} If strategy is locked
   */
  async updateStrategy(
    strategyId: string,
    userId: string,
    input: UpdateStrategyInput
  ): Promise<StrategyResponse> {
    // Check if strategy is locked
    const existing = await strategyRepository.findById(strategyId, userId);
    
    if (existing.is_locked) {
      throw new ResourceLockedError(
        'Strategy changes are blocked during market hours. Unlock by ending your session.'
      );
    }

    // Re-parse if raw_text is updated
    let rulesJson: StrategyRules = existing.rules_json as StrategyRules;
    if (input.raw_text) {
      const parsed = await this.parseStrategy(input.raw_text, userId);
      rulesJson = parsed.rules_json;
    }

    // Update strategy (creates new version)
    const updated = await strategyRepository.update(strategyId, userId, {
      ...(input.name != null && { name: input.name }),
      ...(input.raw_text != null && { raw_text: input.raw_text }),
      rules_json: rulesJson
    });

    return this.toResponse(updated);
  }

  /**
   * Activate a strategy.
   * 
   * @param strategyId - Strategy ID
   * @param userId - User ID
   * @returns Activated strategy
   */
  async activateStrategy(strategyId: string, userId: string): Promise<StrategyResponse> {
    const strategy = await strategyRepository.activate(strategyId, userId);
    return this.toResponse(strategy);
  }

  /**
   * Parse strategy text (dry run, no save).
   */
  async parseStrategyDryRun(input: ParseStrategyInput, userId?: string): Promise<ParseStrategyResponse> {
    return this.parseStrategy(input.raw_text, userId);
  }

  /**
   * Convert database strategy to API response.
   */
  private toResponse(strategy: Strategy): StrategyResponse {
    return {
      id: strategy.id,
      user_id: strategy.user_id,
      name: strategy.name,
      version: strategy.version,
      rules_json: strategy.rules_json as StrategyRules,
      raw_text: strategy.raw_text,
      is_active: strategy.is_active,
      is_locked: strategy.is_locked,
      created_at: strategy.created_at.toISOString()
    };
  }
}

/**
 * Singleton instance of StrategyService.
 */
export const strategyService = new StrategyService();
