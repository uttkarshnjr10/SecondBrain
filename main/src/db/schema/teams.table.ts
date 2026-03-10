import { pgTable, uuid, varchar, timestamp, boolean } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

/**
 * Teams table — a trading desk or team with a manager.
 */
export const teams = pgTable('teams', {
  id: uuid('id')
    .primaryKey()
    .default(sql`gen_random_uuid()`),

  name: varchar('name', { length: 100 })
    .notNull(),

  owner_id: uuid('owner_id')
    .notNull(), // FK to users.id — the desk manager

  invite_code: varchar('invite_code', { length: 32 })
    .notNull()
    .unique(),

  max_members: varchar('max_members', { length: 10 })
    .notNull()
    .default('10'),

  created_at: timestamp('created_at', { withTimezone: true })
    .notNull()
    .default(sql`now()`)
});

/**
 * Team members table — maps users to teams with roles.
 */
export const team_members = pgTable('team_members', {
  id: uuid('id')
    .primaryKey()
    .default(sql`gen_random_uuid()`),

  team_id: uuid('team_id')
    .notNull(), // FK to teams.id

  user_id: uuid('user_id')
    .notNull(), // FK to users.id

  role: varchar('role', { length: 20 })
    .notNull()
    .default('trader'), // 'manager' | 'trader'

  can_view_trades: boolean('can_view_trades')
    .notNull()
    .default(true),

  can_view_ess: boolean('can_view_ess')
    .notNull()
    .default(false),

  joined_at: timestamp('joined_at', { withTimezone: true })
    .notNull()
    .default(sql`now()`)
});

/**
 * Indexes for team queries.
 */
export const teamsIndexes = [
  sql`CREATE INDEX IF NOT EXISTS idx_teams_owner_id ON teams (owner_id)`,
  sql`CREATE UNIQUE INDEX IF NOT EXISTS idx_team_members_team_user ON team_members (team_id, user_id)`,
  sql`CREATE INDEX IF NOT EXISTS idx_team_members_user_id ON team_members (user_id)`
];
