import argon2 from 'argon2';
import jwt from 'jsonwebtoken';
import { randomBytes } from 'crypto';
import { eq } from 'drizzle-orm';
import { db } from '../../config/database.js';
import { redis, REDIS_KEYS, REDIS_TTL } from '../../config/redis.js';
import { env } from '../../config/env.js';
import { users } from '../../db/schema/index.js';
import type { RegisterInput, LoginInput, AuthResponse, MeResponse, RefreshResponse } from './auth.schema.js';
import type { AccessTokenPayload, RefreshTokenPayload, UserPlan } from '../../shared/types/index.js';
import { UnauthorizedError, ConflictError, RateLimitError } from '../../shared/errors/app-error.js';

/**
 * Argon2id configuration.
 * These parameters provide strong security while maintaining reasonable performance.
 * 
 * - memoryCost: 64 MB (65536 KB)
 * - timeCost: 3 iterations
 * - parallelism: 4 threads
 */
const ARGON2_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 65536, // 64 MB
  timeCost: 3,
  parallelism: 4
};

/**
 * JWT expiration times
 */
const ACCESS_TOKEN_EXPIRY = '15m'; // 15 minutes
const REFRESH_TOKEN_EXPIRY = '7d'; // 7 days
const REFRESH_TOKEN_EXPIRY_SECONDS = 7 * 24 * 60 * 60; // 7 days in seconds

/**
 * Rate limiting configuration for login attempts
 */
const MAX_LOGIN_ATTEMPTS = 5;
const RATE_LIMIT_WINDOW_SECONDS = 15 * 60; // 15 minutes

/**
 * Authentication service.
 * Handles user registration, login, token management, and rate limiting.
 */
export class AuthService {
  /**
   * Hash password using argon2id.
   */
  private async hashPassword(password: string): Promise<string> {
    return argon2.hash(password, ARGON2_OPTIONS);
  }

  /**
   * Verify password against hash using argon2id.
   */
  private async verifyPassword(hash: string, password: string): Promise<boolean> {
    try {
      return await argon2.verify(hash, password);
    } catch {
      return false;
    }
  }

  /**
   * Generate access token (JWT).
   */
  private generateAccessToken(userId: string, email: string, plan: UserPlan): string {
    const payload: AccessTokenPayload = {
      sub: userId,
      email,
      plan,
      iat: Math.floor(Date.now() / 1000)
      // exp removed — expiresIn in options handles this
    };

    return jwt.sign(payload, env.JWT_SECRET, { expiresIn: ACCESS_TOKEN_EXPIRY });
  }

  /**
   * Generate refresh token (JWT with unique ID for blocklisting).
   */
  private generateRefreshToken(userId: string): string {
    const tokenId = randomBytes(16).toString('hex');

    const payload: RefreshTokenPayload = {
      sub: userId,
      jti: tokenId,
      iat: Math.floor(Date.now() / 1000)
      // exp removed — expiresIn in options handles this
    };

    return jwt.sign(payload, env.JWT_REFRESH_SECRET, { expiresIn: REFRESH_TOKEN_EXPIRY });
  }

  /**
   * Verify access token.
   */
  public verifyAccessToken(token: string): AccessTokenPayload {
    try {
      return jwt.verify(token, env.JWT_SECRET) as AccessTokenPayload;
    } catch (error) {
      throw new UnauthorizedError('Invalid or expired access token');
    }
  }

  /**
   * Verify refresh token and check blocklist.
   */
  private async verifyRefreshToken(token: string): Promise<RefreshTokenPayload> {
    try {
      const payload = jwt.verify(token, env.JWT_REFRESH_SECRET) as RefreshTokenPayload;

      // Check if token is blocklisted
      const isBlocklisted = await redis.exists(REDIS_KEYS.TOKEN_BLOCKLIST(payload.jti));
      if (isBlocklisted) {
        throw new UnauthorizedError('Token has been revoked');
      }

      return payload;
    } catch (error) {
      if (error instanceof UnauthorizedError) {
        throw error;
      }
      throw new UnauthorizedError('Invalid or expired refresh token');
    }
  }

  /**
   * Blocklist a refresh token (for logout).
   */
  private async blocklistRefreshToken(tokenId: string): Promise<void> {
    await redis.setex(
      REDIS_KEYS.TOKEN_BLOCKLIST(tokenId),
      REDIS_TTL.TOKEN_BLOCKLIST,
      '1'
    );
  }

  /**
   * Check and increment login rate limit for an IP address.
   * 
   * @throws {RateLimitError} If rate limit is exceeded
   */
  private async checkLoginRateLimit(ip: string): Promise<void> {
    const key = REDIS_KEYS.RATE_LIMIT_LOGIN(ip);
    const attempts = await redis.incr(key);

    // Set expiry on first attempt
    if (attempts === 1) {
      await redis.expire(key, RATE_LIMIT_WINDOW_SECONDS);
    }

    if (attempts > MAX_LOGIN_ATTEMPTS) {
      const ttl = await redis.ttl(key);
      throw new RateLimitError(
        `Too many login attempts. Please try again in ${Math.ceil(ttl / 60)} minutes.`,
        ttl
      );
    }
  }

  /**
   * Reset login rate limit for an IP address (on successful login).
   */
  private async resetLoginRateLimit(ip: string): Promise<void> {
    await redis.del(REDIS_KEYS.RATE_LIMIT_LOGIN(ip));
  }

  /**
   * Register a new user.
   * 
   * @throws {ConflictError} If email already exists
   */
  public async register(input: RegisterInput): Promise<{ auth: AuthResponse; refreshToken: string }> {
    // Check if user already exists
    const existingUser = await db.query.users.findFirst({
      where: eq(users.email, input.email)
    });

    if (existingUser) {
      throw new ConflictError('Email already registered');
    }

    // Hash password
    const hashedPassword = await this.hashPassword(input.password);

    // Create user
    const [newUser] = await db
      .insert(users)
      .values({
        email: input.email,
        hashed_password: hashedPassword,
        timezone: input.timezone
      })
      .returning();

    if (!newUser) {
      throw new Error('Failed to create user');
    }

    // Generate tokens
    const accessToken = this.generateAccessToken(newUser.id, newUser.email, newUser.plan as UserPlan);
    const refreshToken = this.generateRefreshToken(newUser.id);

    return {
      auth: {
        user: {
          id: newUser.id,
          email: newUser.email,
          plan: newUser.plan,
          timezone: newUser.timezone
        },
        accessToken
      },
      refreshToken
    };
  }

  /**
   * Login a user.
   * 
   * @throws {UnauthorizedError} If credentials are invalid
   * @throws {RateLimitError} If too many failed attempts
   */
  public async login(input: LoginInput, ip: string): Promise<{ auth: AuthResponse; refreshToken: string }> {
    // Check rate limit
    await this.checkLoginRateLimit(ip);

    // Find user
    const user = await db.query.users.findFirst({
      where: eq(users.email, input.email)
    });

    if (!user) {
      throw new UnauthorizedError('Invalid email or password');
    }

    // Verify password
    const isPasswordValid = await this.verifyPassword(user.hashed_password, input.password);

    if (!isPasswordValid) {
      throw new UnauthorizedError('Invalid email or password');
    }

    // Reset rate limit on successful login
    await this.resetLoginRateLimit(ip);

    // Generate tokens
    const accessToken = this.generateAccessToken(user.id, user.email, user.plan as UserPlan);
    const refreshToken = this.generateRefreshToken(user.id);

    return {
      auth: {
        user: {
          id: user.id,
          email: user.email,
          plan: user.plan,
          timezone: user.timezone
        },
        accessToken
      },
      refreshToken
    };
  }

  /**
   * Refresh access token using refresh token.
   * Implements refresh token rotation for security.
   * 
   * @throws {UnauthorizedError} If refresh token is invalid or blocklisted
   */
  public async refresh(refreshToken: string): Promise<{ refresh: RefreshResponse; newRefreshToken: string }> {
    // Verify refresh token
    const payload = await this.verifyRefreshToken(refreshToken);

    // Blocklist old refresh token (rotation)
    await this.blocklistRefreshToken(payload.jti);

    // Get user
    const user = await db.query.users.findFirst({
      where: eq(users.id, payload.sub)
    });

    if (!user) {
      throw new UnauthorizedError('User not found');
    }

    // Generate new tokens
    const accessToken = this.generateAccessToken(user.id, user.email, user.plan as UserPlan);
    const newRefreshToken = this.generateRefreshToken(user.id);

    return {
      refresh: {
        accessToken
      },
      newRefreshToken
    };
  }

  /**
   * Logout a user by blocklisting their refresh token.
   */
  public async logout(refreshToken: string): Promise<void> {
    try {
      const payload = await this.verifyRefreshToken(refreshToken);
      await this.blocklistRefreshToken(payload.jti);
    } catch {
      // If token is already invalid, logout succeeds silently
    }
  }

  /**
   * Get user profile by ID.
   * 
   * @throws {UnauthorizedError} If user not found
   */
  public async getMe(userId: string): Promise<MeResponse> {
    const user = await db.query.users.findFirst({
      where: eq(users.id, userId)
    });

    if (!user) {
      throw new UnauthorizedError('User not found');
    }

    return {
      id: user.id,
      email: user.email,
      plan: user.plan,
      timezone: user.timezone,
      broker_connected: !!user.broker_config,
      created_at: user.created_at.toISOString()
    };
  }
}

/**
 * Singleton instance of AuthService.
 */
export const authService = new AuthService();
