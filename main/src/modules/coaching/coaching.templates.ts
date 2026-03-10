import type { CoachingTriggerType } from '../../shared/types/index.js';

/**
 * Data-driven coaching message templates.
 * Every message references real trader numbers — no generic advice.
 *
 * Template variables (replaced at runtime):
 *   {pct}      — percentage value
 *   {count}    — count value
 *   {time}     — time string
 *   {avg}      — average value
 *   {winPct}   — win percentage of related data
 *   {target}   — a reference target value
 */

export interface CoachingTemplate {
  trigger: CoachingTriggerType;
  build: (data: Record<string, string | number>) => string;
}

export const COACHING_TEMPLATES: CoachingTemplate[] = [
  {
    trigger: 'EARLY_EXIT_WARNING',
    build: (d) =>
      `You are about to exit ${d.shortPct}% short of your target. Your data shows you exit early ${d.earlyExitPct}% of the time. In those cases, the trade continued to hit the full target ${d.hitTargetPct}% of the time. Let it run.`
  },
  {
    trigger: 'LATE_ENTRY_WARNING',
    build: (d) =>
      `It is ${d.currentTime}. Your win rate after ${d.cutoffTime} is ${d.winPct}%. You've violated this boundary ${d.violationCount} times this week.`
  },
  {
    trigger: 'STOP_LOSS_MODIFICATION_WARNING',
    build: (d) =>
      `You've moved your stop loss ${d.moveCount} time${Number(d.moveCount) === 1 ? '' : 's'} on this trade. When you widen your stop, you lose ${d.avgLossPct}% more on average. Your data from ${d.sampleCount} trades confirms this.`
  },
  {
    trigger: 'FREQUENCY_SPIKE_WARNING',
    build: (d) =>
      `You've placed ${d.recentCount} trades in ${d.windowMinutes} minutes. Your average setup analysis time is ${d.avgAnalysisMin} minutes. This pattern precedes a losing trade ${d.lossPct}% of the time in your history.`
  },
  {
    trigger: 'POST_LOSS_RUSH_WARNING',
    build: (d) =>
      `You just took a loss of ₹${d.lossAmount}. The next trade placed within ${d.windowMinutes} minutes of a loss has a ${d.lossPct}% loss rate in your data (${d.sampleCount} instances). Take a breath.`
  },
  {
    trigger: 'ESS_DROP_WARNING',
    build: (d) =>
      `Your emotional state has dropped from ${d.prevScore} to ${d.currentScore} in the last ${d.windowMinutes} minutes. In past sessions where this happened, your win rate for the rest of the day was ${d.winPct}%.`
  },
  {
    trigger: 'PERSONAL_BEST_ACHIEVED',
    build: (d) =>
      `Discipline streak: ${d.streakDays} days with zero rule violations. Your average discipline score this streak is ${d.avgScore}. Keep executing.`
  }
];

/**
 * Get the template for a specific trigger type.
 */
export function getTemplate(trigger: CoachingTriggerType): CoachingTemplate | undefined {
  return COACHING_TEMPLATES.find((t) => t.trigger === trigger);
}
