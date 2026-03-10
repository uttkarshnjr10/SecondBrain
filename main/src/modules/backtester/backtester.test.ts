import { describe, it, expect } from 'vitest';
import { backtesterService } from './backtester.service.js';

describe('BacktesterService', () => {
  describe('computeFingerprint', () => {
    it('should return a 64-char hex string', async () => {
      const fp = await backtesterService.computeFingerprint(
        'RELIANCE',
        'breakout',
        10,
        'high'
      );
      expect(fp).toHaveLength(64);
      expect(fp).toMatch(/^[a-f0-9]+$/);
    });

    it('should return consistent fingerprints for same input', async () => {
      const fp1 = await backtesterService.computeFingerprint('RELIANCE', 'breakout', 10, 'high');
      const fp2 = await backtesterService.computeFingerprint('RELIANCE', 'breakout', 10, 'high');
      expect(fp1).toBe(fp2);
    });

    it('should return different fingerprints for different input', async () => {
      const fp1 = await backtesterService.computeFingerprint('RELIANCE', 'breakout', 10, 'high');
      const fp2 = await backtesterService.computeFingerprint('RELIANCE', 'breakdown', 10, 'high');
      expect(fp1).not.toBe(fp2);
    });
  });
});
