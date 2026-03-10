import { pgTable, uuid, varchar, text, timestamp, integer, real } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

/**
 * User ML models table — stores metadata about trained personalized ESS models.
 * The actual model artifact is stored in the Python AI service filesystem.
 */
export const user_ml_models = pgTable('user_ml_models', {
  id: uuid('id')
    .primaryKey()
    .default(sql`gen_random_uuid()`),

  user_id: uuid('user_id')
    .notNull(), // FK to users.id

  model_type: varchar('model_type', { length: 50 })
    .notNull()
    .default('ess_xgboost'), // 'ess_xgboost'

  version: integer('version')
    .notNull()
    .default(1),

  sessions_trained_on: integer('sessions_trained_on')
    .notNull(),

  accuracy: real('accuracy'), // model validation accuracy 0-1

  feature_importance_json: text('feature_importance_json'), // JSON stringified

  model_path: varchar('model_path', { length: 500 })
    .notNull(), // path in Python AI service

  status: varchar('status', { length: 20 })
    .notNull()
    .default('training'), // 'training' | 'ready' | 'failed'

  trained_at: timestamp('trained_at', { withTimezone: true }),

  created_at: timestamp('created_at', { withTimezone: true })
    .notNull()
    .default(sql`now()`)
});

/**
 * Indexes for user ML model queries.
 */
export const userMlModelsIndexes = [
  sql`CREATE INDEX IF NOT EXISTS idx_user_ml_models_user_id ON user_ml_models (user_id)`,
  sql`CREATE INDEX IF NOT EXISTS idx_user_ml_models_status ON user_ml_models (status)`
];
