import { describe, it, expect } from 'vitest';
import { getTemplate, COACHING_TEMPLATES } from './coaching.templates.js';

describe('Coaching Templates', () => {
  it('should have 7 templates, one per trigger type', () => {
    expect(COACHING_TEMPLATES).toHaveLength(7);
  });

  it('should return the correct template for a trigger', () => {
    const tpl = getTemplate('EARLY_EXIT_WARNING');
    expect(tpl).toBeDefined();
    expect(tpl!.trigger).toBe('EARLY_EXIT_WARNING');
  });

  it('should return undefined for unknown trigger', () => {
    const tpl = getTemplate('NONEXISTENT' as never);
    expect(tpl).toBeUndefined();
  });

  describe('EARLY_EXIT_WARNING', () => {
    it('should build message with real numbers', () => {
      const tpl = getTemplate('EARLY_EXIT_WARNING')!;
      const msg = tpl.build({
        shortPct: 40,
        earlyExitPct: 71,
        hitTargetPct: 58
      });
      expect(msg).toContain('40%');
      expect(msg).toContain('71%');
      expect(msg).toContain('58%');
      expect(msg).toContain('Let it run');
    });
  });

  describe('LATE_ENTRY_WARNING', () => {
    it('should build message with time and win rate', () => {
      const tpl = getTemplate('LATE_ENTRY_WARNING')!;
      const msg = tpl.build({
        currentTime: '2:47 PM',
        cutoffTime: '2 PM',
        winPct: 21,
        violationCount: 4
      });
      expect(msg).toContain('2:47 PM');
      expect(msg).toContain('21%');
      expect(msg).toContain('4 times');
    });
  });

  describe('FREQUENCY_SPIKE_WARNING', () => {
    it('should build message with frequency data', () => {
      const tpl = getTemplate('FREQUENCY_SPIKE_WARNING')!;
      const msg = tpl.build({
        recentCount: 3,
        windowMinutes: 22,
        avgAnalysisMin: 48,
        lossPct: 72
      });
      expect(msg).toContain('3 trades');
      expect(msg).toContain('22 minutes');
      expect(msg).toContain('48 minutes');
      expect(msg).toContain('72%');
    });
  });

  describe('PERSONAL_BEST_ACHIEVED', () => {
    it('should build positive reinforcement message', () => {
      const tpl = getTemplate('PERSONAL_BEST_ACHIEVED')!;
      const msg = tpl.build({
        streakDays: 5,
        avgScore: 88
      });
      expect(msg).toContain('5 days');
      expect(msg).toContain('88');
      expect(msg).toContain('Keep executing');
    });
  });
});
