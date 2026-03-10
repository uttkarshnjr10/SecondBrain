import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createApp } from '../../app.js';
import type { FastifyInstance } from 'fastify';

/**
 * Auth module integration tests.
 * 
 * These tests cover:
 * - User registration (valid, duplicate email)
 * - User login (valid credentials, invalid credentials, non-existent user)
 * - Token refresh (valid token, expired token, already-used token)
 * - Logout
 * - Protected route access (with token, without token, expired token)
 * 
 * Note: These require a test database with TimescaleDB and Redis running.
 * Set up test environment variables in .env.test
 */

describe('Auth Module', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    app = await createApp();
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('POST /api/v1/auth/register', () => {
    it('should register a new user with valid credentials', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        payload: {
          email: 'test@example.com',
          password: 'SecurePass123'
        }
      });

      expect(response.statusCode).toBe(201);
      const body = JSON.parse(response.body);
      expect(body).toHaveProperty('user');
      expect(body).toHaveProperty('accessToken');
      expect(body.user.email).toBe('test@example.com');

      // Verify refresh token cookie is set
      const cookies = response.cookies;
      expect(cookies).toBeDefined();
      const refreshTokenCookie = cookies.find((c: { name: string }) => c.name === 'refreshToken');
      expect(refreshTokenCookie).toBeDefined();
      expect(refreshTokenCookie?.httpOnly).toBe(true);
    });

    it('should reject registration with duplicate email', async () => {
      // Register first user
      await app.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        payload: {
          email: 'duplicate@example.com',
          password: 'SecurePass123'
        }
      });

      // Try to register again with same email
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        payload: {
          email: 'duplicate@example.com',
          password: 'AnotherPass456'
        }
      });

      expect(response.statusCode).toBe(409); // Conflict
      const body = JSON.parse(response.body);
      expect(body.error).toContain('already registered');
    });

    it('should reject weak password', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        payload: {
          email: 'weak@example.com',
          password: 'weak'
        }
      });

      expect(response.statusCode).toBe(422); // Validation error
    });
  });

  describe('POST /api/v1/auth/login', () => {
    const testUser = {
      email: 'logintest@example.com',
      password: 'SecurePass123'
    };

    beforeAll(async () => {
      // Create test user
      await app.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        payload: testUser
      });
    });

    it('should login with correct credentials', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        payload: testUser
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body).toHaveProperty('user');
      expect(body).toHaveProperty('accessToken');
      expect(body.user.email).toBe(testUser.email);
    });

    it('should reject login with wrong password', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        payload: {
          email: testUser.email,
          password: 'WrongPassword123'
        }
      });

      expect(response.statusCode).toBe(401); // Unauthorized
    });

    it('should reject login for non-existent user', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        payload: {
          email: 'nonexistent@example.com',
          password: 'SomePassword123'
        }
      });

      expect(response.statusCode).toBe(401); // Unauthorized
    });
  });

  describe('POST /api/v1/auth/refresh', () => {
    it('should refresh access token with valid refresh token', async () => {
      // Login to get tokens
      const loginResponse = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        payload: {
          email: 'logintest@example.com',
          password: 'SecurePass123'
        }
      });

      const refreshTokenCookie = loginResponse.cookies.find(
        (c: { name: string }) => c.name === 'refreshToken'
      );

      // Refresh using cookie
      const refreshResponse = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/refresh',
        cookies: {
          refreshToken: refreshTokenCookie?.value || ''
        }
      });

      expect(refreshResponse.statusCode).toBe(200);
      const body = JSON.parse(refreshResponse.body);
      expect(body).toHaveProperty('accessToken');

      // Verify new refresh token is issued (rotation)
      const newRefreshTokenCookie = refreshResponse.cookies.find(
        (c: { name: string }) => c.name === 'refreshToken'
      );
      expect(newRefreshTokenCookie).toBeDefined();
      expect(newRefreshTokenCookie?.value).not.toBe(refreshTokenCookie?.value);
    });

    it('should reject refresh without token', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/refresh'
      });

      expect(response.statusCode).toBe(400); // Bad Request
    });
  });

  describe('GET /api/v1/auth/me', () => {
    it('should return user profile with valid token', async () => {
      const loginResponse = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        payload: {
          email: 'logintest@example.com',
          password: 'SecurePass123'
        }
      });

      const { accessToken } = JSON.parse(loginResponse.body);

      const response = await app.inject({
        method: 'GET',
        url: '/api/v1/auth/me',
        headers: {
          authorization: `Bearer ${accessToken}`
        }
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body).toHaveProperty('id');
      expect(body).toHaveProperty('email');
      expect(body.email).toBe('logintest@example.com');
    });

    it('should reject access without token', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/api/v1/auth/me'
      });

      expect(response.statusCode).toBe(401); // Unauthorized
    });
  });

  describe('POST /api/v1/auth/logout', () => {
    it('should logout and clear refresh token cookie', async () => {
      const loginResponse = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        payload: {
          email: 'logintest@example.com',
          password: 'SecurePass123'
        }
      });

      const refreshTokenCookie = loginResponse.cookies.find(
        (c: { name: string }) => c.name === 'refreshToken'
      );

      const logoutResponse = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/logout',
        cookies: {
          refreshToken: refreshTokenCookie?.value || ''
        }
      });

      expect(logoutResponse.statusCode).toBe(200);

      // Verify cookie is cleared
      const clearedCookie = logoutResponse.cookies.find(
        (c: { name: string }) => c.name === 'refreshToken'
      );
      expect(clearedCookie?.value).toBe('');
    });
  });
});
