import { eq, and, desc } from 'drizzle-orm';
import { db } from '../../config/database.js';
import { strategies, type Strategy } from '../../db/schema/index.js';
import { NotFoundError } from '../../shared/errors/app-error.js';
import type { StrategyRules } from '../../shared/types/index.js';

/**
 * Strategy repository - handles all database operations for strategies.
 * Enforces invariants: only one active strategy per user, versioning, locking.
 */
export class StrategyRepository {
  /**
   * Create a new strategy.
   * Automatically deactivates the previous active strategy.
   * 
   * @param userId - User ID
   * @param name - Strategy name
   * @param rawText - Original plain English text
   * @param rulesJson - Parsed strategy rules
   * @param setActive - Whether to set this strategy as active
   * @returns Created strategy
   */
  async create(
    userId: string,
    name: string,
    rawText: string,
    rulesJson: StrategyRules,
    setActive: boolean = true
  ): Promise<Strategy> {
    return await db.transaction(async (tx) => {
      // If setting as active, deactivate all other strategies for this user
      if (setActive) {
        await tx
          .update(strategies)
          .set({ is_active: false })
          .where(and(eq(strategies.user_id, userId), eq(strategies.is_active, true)));
      }

      // Determine version number
      // Find max version for strategies with the same name
      const existingStrategies = await tx
        .select()
        .from(strategies)
        .where(and(eq(strategies.user_id, userId), eq(strategies.name, name)))
        .orderBy(desc(strategies.version));

      const maxVersion = existingStrategies[0]?.version ?? 0;

      // Create new strategy
      const [newStrategy] = await tx
        .insert(strategies)
        .values({
          user_id: userId,
          name,
          version: maxVersion + 1,
          rules_json: rulesJson,
          raw_text: rawText,
          is_active: setActive,
          is_locked: false
        })
        .returning();

      if (!newStrategy) {
        throw new Error('Failed to create strategy');
      }

      return newStrategy;
    });
  }

  /**
   * Get all strategies for a user.
   * 
   * @param userId - User ID
   * @param activeOnly - If true, return only the active strategy
   * @returns Array of strategies
   */
  async findByUserId(userId: string, activeOnly: boolean = false): Promise<Strategy[]> {
    const conditions = [eq(strategies.user_id, userId)];

    if (activeOnly) {
      conditions.push(eq(strategies.is_active, true));
    }

    return await db
      .select()
      .from(strategies)
      .where(and(...conditions))
      .orderBy(desc(strategies.created_at));
  }

  /**
   * Get active strategy for a user.
   * 
   * @param userId - User ID
   * @returns Active strategy or null if none
   */
  async findActiveByUserId(userId: string): Promise<Strategy | null> {
    const [strategy] = await this.findByUserId(userId, true);
    return strategy ?? null;
  }

  /**
   * Get a strategy by ID.
   * Verifies the strategy belongs to the specified user.
   * 
   * @param strategyId - Strategy ID
   * @param userId - User ID (for authorization)
   * @throws {NotFoundError} If strategy not found or doesn't belong to user
   */
  async findById(strategyId: string, userId: string): Promise<Strategy> {
    const [strategy] = await db
      .select()
      .from(strategies)
      .where(and(eq(strategies.id, strategyId), eq(strategies.user_id, userId)));

    if (!strategy) {
      throw new NotFoundError('Strategy not found');
    }

    return strategy;
  }

  /**
   * Update a strategy.
   * Only name and raw_text can be updated. rules_json is re-parsed.
   * Creates a new version instead of mutating the existing one.
   * 
   * @param strategyId - Strategy ID to update
   * @param userId - User ID (for authorization)
   * @param updates - Fields to update
   * @returns Updated strategy (new version)
   * @throws {NotFoundError} If strategy not found
   */
  async update(
    strategyId: string,
    userId: string,
    updates: {
      name?: string;
      raw_text?: string;
      rules_json?: StrategyRules;
    }
  ): Promise<Strategy> {
    // Get existing strategy
    const existing = await this.findById(strategyId, userId);

    // Create new version with updates
    return await this.create(
      userId,
      updates.name ?? existing.name,
      updates.raw_text ?? existing.raw_text ?? '',
      updates.rules_json ?? existing.rules_json as StrategyRules,
      existing.is_active // Maintain active status
    );
  }

  /**
   * Activate a strategy.
   * Automatically deactivates the previous active strategy.
   * 
   * @param strategyId - Strategy ID to activate
   * @param userId - User ID (for authorization)
   * @throws {NotFoundError} If strategy not found
   */
  async activate(strategyId: string, userId: string): Promise<Strategy> {
    return await db.transaction(async (tx) => {
      // Verify strategy exists and belongs to user
      await this.findById(strategyId, userId);

      // Deactivate all strategies for this user
      await tx
        .update(strategies)
        .set({ is_active: false })
        .where(and(eq(strategies.user_id, userId), eq(strategies.is_active, true)));

      // Activate the specified strategy
      const [updated] = await tx
        .update(strategies)
        .set({ is_active: true })
        .where(and(eq(strategies.id, strategyId), eq(strategies.user_id, userId)))
        .returning();

      if (!updated) {
        throw new Error('Failed to activate strategy');
      }

      return updated;
    });
  }

  /**
   * Lock a strategy (called when trading session starts).
   * Locked strategies cannot be updated or deactivated.
   * 
   * @param userId - User ID
   */
  async lockActiveStrategy(userId: string): Promise<void> {
    await db
      .update(strategies)
      .set({ is_locked: true })
      .where(and(eq(strategies.user_id, userId), eq(strategies.is_active, true)));
  }

  /**
   * Unlock a strategy (called when trading session ends).
   * 
   * @param userId - User ID
   */
  async unlockActiveStrategy(userId: string): Promise<void> {
    await db
      .update(strategies)
      .set({ is_locked: false })
      .where(and(eq(strategies.user_id, userId), eq(strategies.is_active, true)));
  }

  /**
   * Check if the active strategy is locked.
   * 
   * @param userId - User ID
   * @returns true if locked, false otherwise
   */
  async isActiveLocked(userId: string): Promise<boolean> {
    const activeStrategy = await this.findActiveByUserId(userId);
    return activeStrategy?.is_locked ?? false;
  }

  /**
   * Delete a strategy.
   * Cannot delete if it's the active strategy or if it's locked.
   * 
   * @param strategyId - Strategy ID
   * @param userId - User ID (for authorization)
   * @throws {NotFoundError} If strategy not found
   * @throws {Error} If strategy is active or locked
   */
  async delete(strategyId: string, userId: string): Promise<void> {
    const strategy = await this.findById(strategyId, userId);

    if (strategy.is_active) {
      throw new Error('Cannot delete active strategy');
    }

    if (strategy.is_locked) {
      throw new Error('Cannot delete locked strategy');
    }

    await db.delete(strategies).where(eq(strategies.id, strategyId));
  }
}

/**
 * Singleton instance of StrategyRepository.
 */
export const strategyRepository = new StrategyRepository();
