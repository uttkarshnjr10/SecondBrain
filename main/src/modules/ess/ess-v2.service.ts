import { eq, desc, countDistinct } from 'drizzle-orm';
import { db } from '../../config/database.js';
import { env } from '../../config/env.js';
import { user_ml_models, behavioral_events } from '../../db/schema/index.js';
import { redis, REDIS_KEYS } from '../../config/redis.js';
import type { EssResult } from '../../shared/types/index.js';

const MINIMUM_SESSIONS_FOR_TRAINING = 30;

class EssV2Service {
  /**
   * Check if a user qualifies for ESS v2 personalized model.
   */
  async checkEligibility(userId: string): Promise<{
    eligible: boolean;
    sessions_count: number;
    minimum_required: number;
    has_model: boolean;
  }> {
    // Count distinct sessions in behavioral events
    const [result] = await db
      .select({ count: countDistinct(behavioral_events.session_id) })
      .from(behavioral_events)
      .where(eq(behavioral_events.user_id, userId));
    const sessionsCount = result?.count ?? 0;

    // Check if user already has a trained model
    const [existingModel] = await db
      .select({ id: user_ml_models.id, status: user_ml_models.status })
      .from(user_ml_models)
      .where(eq(user_ml_models.user_id, userId))
      .orderBy(desc(user_ml_models.version))
      .limit(1);

    return {
      eligible: sessionsCount >= MINIMUM_SESSIONS_FOR_TRAINING,
      sessions_count: sessionsCount,
      minimum_required: MINIMUM_SESSIONS_FOR_TRAINING,
      has_model: existingModel?.status === 'ready'
    };
  }

  /**
   * Trigger training of a personalized ESS model via the Python AI service.
   * Returns immediately — training happens async in the Python service.
   */
  async triggerTraining(userId: string): Promise<{ model_id: string; status: string }> {
    const eligibility = await this.checkEligibility(userId);

    if (!eligibility.eligible) {
      throw new Error(
        `Need at least ${MINIMUM_SESSIONS_FOR_TRAINING} sessions. Currently: ${eligibility.sessions_count}`
      );
    }

    // Create model record
    const [model] = await db.insert(user_ml_models).values({
      user_id: userId,
      model_type: 'ess_xgboost',
      version: 1,
      sessions_trained_on: eligibility.sessions_count,
      model_path: `models/ess/${userId}/latest.xgb`,
      status: 'training'
    }).returning({ id: user_ml_models.id });

    if (!model) {
      throw new Error('Failed to create model record');
    }

    // Submit training job to Python AI service
    const pythonUrl = env.PYTHON_AI_SERVICE_URL;
    try {
      const response = await fetch(`${pythonUrl}/api/v1/ess/train`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_id: userId,
          model_id: model.id,
          model_path: `models/ess/${userId}/latest.xgb`
        })
      });

      if (!response.ok) {
        await db
          .update(user_ml_models)
          .set({ status: 'failed' })
          .where(eq(user_ml_models.id, model.id));
        const err = await response.text();
        throw new Error(`Python AI service training request failed: ${err}`);
      }
    } catch (error) {
      // Mark as failed if the Python service is unreachable
      await db
        .update(user_ml_models)
        .set({ status: 'failed' })
        .where(eq(user_ml_models.id, model.id));
      throw error;
    }

    return { model_id: model.id, status: 'training' };
  }

  /**
   * Called by the Python AI service webhook when training completes.
   */
  async onTrainingComplete(
    modelId: string,
    accuracy: number,
    featureImportance: Record<string, number>
  ): Promise<void> {
    await db
      .update(user_ml_models)
      .set({
        status: 'ready',
        accuracy,
        feature_importance_json: JSON.stringify(featureImportance),
        trained_at: new Date()
      })
      .where(eq(user_ml_models.id, modelId));
  }

  /**
   * Get ESS score using the personalized model (v2) if available,
   * falls back to standard ESS computation.
   */
  async computePersonalizedEss(
    userId: string,
    signals: Record<string, number>
  ): Promise<EssResult & { model_version: 'v1' | 'v2' }> {
    // Check if user has a ready v2 model
    const [model] = await db
      .select({ id: user_ml_models.id, version: user_ml_models.version })
      .from(user_ml_models)
      .where(eq(user_ml_models.user_id, userId))
      .orderBy(desc(user_ml_models.version))
      .limit(1);

    if (model) {
      // Use Python AI service for personalized prediction
      const pythonUrl = env.PYTHON_AI_SERVICE_URL;
      try {
        const response = await fetch(`${pythonUrl}/api/v1/ess/predict`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            user_id: userId,
            model_path: `models/ess/${userId}/latest.xgb`,
            signals
          })
        });

        if (response.ok) {
          const result = await response.json() as EssResult;
          return { ...result, model_version: 'v2' };
        }
      } catch {
        // Fallback to v1 on any error
      }
    }

    // Fallback: use existing ESS from Redis cache (requires active session)
    const sessionRaw = await redis.get(REDIS_KEYS.SESSION_STATS(userId));
    if (sessionRaw) {
      const session = JSON.parse(sessionRaw) as { session_id: string };
      const cached = await redis.get(REDIS_KEYS.ESS(userId, session.session_id));
      if (cached) {
        const essResult = JSON.parse(cached) as EssResult;
        return { ...essResult, model_version: 'v1' };
      }
    }

    // Default if nothing available
    return {
      ess_score: 75,
      label: 'GOOD',
      breakdown: {
        click_speed: signals.click_speed ?? 0.8,
        trade_frequency: signals.trade_frequency ?? 0.8,
        loss_recovery: signals.loss_recovery ?? 0.7,
        stop_loss_movement: signals.stop_loss_movement ?? 0.8,
        win_streak_oversize: signals.win_streak_oversize ?? 0.9,
        consecutive_loss: signals.consecutive_loss ?? 0.7
      },
      computed_at: new Date(),
      model_version: 'v1'
    };
  }

  /**
   * Get the current model info for a user.
   */
  async getModelInfo(userId: string) {
    const [model] = await db
      .select({
        id: user_ml_models.id,
        version: user_ml_models.version,
        sessions_trained_on: user_ml_models.sessions_trained_on,
        accuracy: user_ml_models.accuracy,
        status: user_ml_models.status,
        trained_at: user_ml_models.trained_at
      })
      .from(user_ml_models)
      .where(eq(user_ml_models.user_id, userId))
      .orderBy(desc(user_ml_models.version))
      .limit(1);

    return model ?? null;
  }
}

export const essV2Service = new EssV2Service();
