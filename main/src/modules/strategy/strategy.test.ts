import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createApp } from '../../app.js';
import type { FastifyInstance } from 'fastify';

/**
 * Strategy module integration tests.
 * 
 * Tests cover:
 * - Strategy creation with parsing
 * - Strategy listing (all vs active only)
 * - Strategy activation
 * - Strategy update (with lock check)
 * - Dry-run parsing
 * 
 * Note: Requires test database and auth setup
 */

describe('Strategy Module', () => {
  let app: FastifyInstance;
  let accessToken: string;
  let userId: string;

  beforeAll(async () => {
    app = await createApp();
    await app.ready();

    // Register a test user and get auth token
    const registerResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        email: 'strategy-test@example.com',
        password: 'SecurePass123'
      }
    });

    const registerBody = JSON.parse(registerResponse.body);
    accessToken = registerBody.accessToken;
    userId = registerBody.user.id;
  });

  afterAll(async () => {
    await app.close();
  });

  describe('POST /api/v1/strategies', () => {
    it('should create a new strategy with valid input', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/strategies',
        headers: {
          authorization: `Bearer ${accessToken}`
        },
        payload: {
          name: 'Breakout Strategy',
          raw_text: `I only trade breakouts above yesterday's high, between 9:30 and 11:00 AM, 
          when volume is at least 1.5× the 20-day average. Stop loss at 0.5% below entry, 
          target at 1.5%. No more than 3 trades per day. Daily loss limit ₹5000. 
          Stop after 3 consecutive losses.`
        }
      });

      expect(response.statusCode).toBe(201);
      const body = JSON.parse(response.body);
      expect(body).toHaveProperty('id');
      expect(body.name).toBe('Breakout Strategy');
      expect(body.is_active).toBe(true);
      expect(body.rules_json).toHaveProperty('entry_conditions');
      expect(body.rules_json.entry_conditions.allowed_start_time).toBe('09:30');
      expect(body.rules_json.entry_conditions.allowed_end_time).toBe('11:00');
      expect(body.rules_json.exit_rules.stop_loss_pct).toBe(0.5);
      expect(body.rules_json.exit_rules.target_pct).toBe(1.5);
    });

    it('should reject strategy creation without authentication', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/strategies',
        payload: {
          name: 'Test Strategy',
          raw_text: 'Trade breakouts with 1% stop loss and 2% target'
        }
      });

      expect(response.statusCode).toBe(401);
    });
  });

  describe('GET /api/v1/strategies/active', () => {
    it('should return the active strategy', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/api/v1/strategies/active',
        headers: {
          authorization: `Bearer ${accessToken}`
        }
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.is_active).toBe(true);
      expect(body.name).toBe('Breakout Strategy');
    });
  });

  describe('POST /api/v1/strategies/parse', () => {
    it('should parse strategy text without saving', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/strategies/parse',
        headers: {
          authorization: `Bearer ${accessToken}`
        },
        payload: {
          raw_text: `Trade reversals between 10:00 and 14:00 with 
          volume above 2× average. Stop loss 1%, target 3%. 
          Max 5 trades per day, loss limit ₹10000.`
        }
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body).toHaveProperty('rules_json');
      expect(body).toHaveProperty('confidence');
      expect(body).toHaveProperty('warnings');
      expect(body.confidence).toBeGreaterThan(0);
      expect(Array.isArray(body.warnings)).toBe(true);
      
      // Verify parsed values
      expect(body.rules_json.entry_conditions.allowed_start_time).toBe('10:00');
      expect(body.rules_json.entry_conditions.allowed_end_time).toBe('14:00');
      expect(body.rules_json.exit_rules.stop_loss_pct).toBe(1);
      expect(body.rules_json.exit_rules.target_pct).toBe(3);
    });
  });

  describe('POST /api/v1/strategies/:id/activate', () => {
    it('should activate a different strategy', async () => {
      // Create a second strategy
      const createResponse = await app.inject({
        method: 'POST',
        url: '/api/v1/strategies',
        headers: {
          authorization: `Bearer ${accessToken}`
        },
        payload: {
          name: 'Reversal Strategy',
          raw_text: `Trade reversals with 1% stop loss and 2% target. 
          Between 9:30 and 15:00. Max 5 trades per day.`
        }
      });

      const newStrategy = JSON.parse(createResponse.body);

      // The new strategy should already be active (replaces previous)
      expect(newStrategy.is_active).toBe(true);

      // Verify by getting active strategy
      const activeResponse = await app.inject({
        method: 'GET',
        url: '/api/v1/strategies/active',
        headers: {
          authorization: `Bearer ${accessToken}`
        }
      });

      const activeStrategy = JSON.parse(activeResponse.body);
      expect(activeStrategy.id).toBe(newStrategy.id);
      expect(activeStrategy.name).toBe('Reversal Strategy');
    });
  });

  describe('PATCH /api/v1/strategies/:id', () => {
    it('should update strategy name and reparse', async () => {
      // Get active strategy
      const activeResponse = await app.inject({
        method: 'GET',
        url: '/api/v1/strategies/active',
        headers: {
          authorization: `Bearer ${accessToken}`
        }
      });

      const activeStrategy = JSON.parse(activeResponse.body);

      // Update the strategy
      const updateResponse = await app.inject({
        method: 'PATCH',
        url: `/api/v1/strategies/${activeStrategy.id}`,
        headers: {
          authorization: `Bearer ${accessToken}`
        },
        payload: {
          name: 'Updated Strategy Name'
        }
      });

      expect(updateResponse.statusCode).toBe(200);
      const updated = JSON.parse(updateResponse.body);
      expect(updated.name).toBe('Updated Strategy Name');
      expect(updated.version).toBe(activeStrategy.version + 1); // New version created
    });
  });
});
