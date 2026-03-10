import { eq } from 'drizzle-orm';
import { db } from '../../config/database.js';
import { users } from '../../db/schema/index.js';
import { analyzePatterns } from './pattern.analyzer.js';
import type { DetectedPattern } from '../../shared/types/index.js';

/**
 * Pattern detector service — runs weekly to cluster losses
 * by time/day/ESS/setup and stores results in users.patterns_json.
 */
export class PatternDetectorService {
  /**
   * Run pattern detection for a single user and persist results.
   */
  async detectAndStore(userId: string): Promise<DetectedPattern[]> {
    const patterns = await analyzePatterns(userId, 4);

    await db
      .update(users)
      .set({ patterns_json: patterns })
      .where(eq(users.id, userId));

    return patterns;
  }

  /**
   * Run pattern detection for ALL users (used by weekly job).
   */
  async runForAllUsers(): Promise<number> {
    const allUsers = await db
      .select({ id: users.id })
      .from(users);

    let processed = 0;
    for (const user of allUsers) {
      try {
        await this.detectAndStore(user.id);
        processed++;
      } catch (error) {
        console.error(`[PATTERN-DETECTOR] Failed for user ${user.id}:`, error);
      }
    }

    return processed;
  }

  /**
   * Get stored patterns for a user.
   */
  async getPatterns(userId: string): Promise<DetectedPattern[]> {
    const [user] = await db
      .select({ patterns_json: users.patterns_json })
      .from(users)
      .where(eq(users.id, userId));

    return (user?.patterns_json as DetectedPattern[] | null) ?? [];
  }
}

/** Singleton */
export const patternDetectorService = new PatternDetectorService();
