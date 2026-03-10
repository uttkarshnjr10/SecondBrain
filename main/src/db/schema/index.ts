/**
 * Database schema exports.
 * Single source of truth for all table definitions.
 */

export * from './users.table.js';
export * from './strategies.table.js';
export * from './trades.table.js';
export * from './rule-checks.table.js';
export * from './behavioral-events.table.js';
export * from './daily-reports.table.js';
export * from './coaching-messages.table.js';
export * from './teams.table.js';
export * from './subscriptions.table.js';
export * from './user-ml-models.table.js';

import {
  createTradesHypertable,
  tradesIndexes
} from './trades.table.js';

import {
  createRuleChecksHypertable,
  ruleChecksIndexes
} from './rule-checks.table.js';

import {
  createBehavioralEventsHypertable,
  behavioralEventsIndexes
} from './behavioral-events.table.js';

import {
  dailyReportsIndexes
} from './daily-reports.table.js';

import {
  coachingMessagesIndexes
} from './coaching-messages.table.js';

import {
  teamsIndexes
} from './teams.table.js';

import {
  subscriptionsIndexes
} from './subscriptions.table.js';

import {
  userMlModelsIndexes
} from './user-ml-models.table.js';

export const createHypertables = [
  createTradesHypertable,
  createRuleChecksHypertable,
  createBehavioralEventsHypertable
];

export const createIndexes = [
  ...tradesIndexes,
  ...ruleChecksIndexes,
  ...behavioralEventsIndexes,
  ...dailyReportsIndexes,
  ...coachingMessagesIndexes,
  ...teamsIndexes,
  ...subscriptionsIndexes,
  ...userMlModelsIndexes
];