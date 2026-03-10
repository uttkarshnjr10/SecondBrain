import { z } from 'zod';

/**
 * Zod schemas for authentication endpoints.
 * These provide both compile-time types and runtime validation.
 */

/**
 * User registration schema
 */
export const registerSchema = z.object({
  email: z
    .string({
      required_error: 'Email is required'
    })
    .email('Invalid email format')
    .toLowerCase()
    .trim(),

  password: z
    .string({
      required_error: 'Password is required'
    })
    .min(8, 'Password must be at least 8 characters')
    .max(128, 'Password must be less than 128 characters')
    .regex(
      /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/,
      'Password must contain at least one uppercase letter, one lowercase letter, and one number'
    ),

  timezone: z
    .string()
    .optional()
    .default('Asia/Kolkata')
});

/**
 * User login schema
 */
export const loginSchema = z.object({
  email: z
    .string({
      required_error: 'Email is required'
    })
    .email('Invalid email format')
    .toLowerCase()
    .trim(),

  password: z
    .string({
      required_error: 'Password is required'
    })
    .min(1, 'Password is required')
});

/**
 * Refresh token schema (from cookie)
 */
export const refreshTokenSchema = z.object({
  refreshToken: z.string({
    required_error: 'Refresh token is required'
  })
});

/**
 * Types inferred from schemas
 */
export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type RefreshTokenInput = z.infer<typeof refreshTokenSchema>;

/**
 * Response types
 */
export interface AuthResponse {
  user: {
    id: string;
    email: string;
    plan: string;
    timezone: string;
  };
  accessToken: string;
  // Refresh token sent as httpOnly cookie, not in response body
}

export interface RefreshResponse {
  accessToken: string;
  // New refresh token sent as httpOnly cookie
}

export interface MeResponse {
  id: string;
  email: string;
  plan: string;
  timezone: string;
  broker_connected: boolean;
  created_at: string;
}
