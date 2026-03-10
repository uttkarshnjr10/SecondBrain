import type { FastifyRequest, FastifyReply } from 'fastify';
import { authService } from '../../modules/auth/auth.service.js';
import { UnauthorizedError } from '../errors/app-error.js';
import type { AuthenticatedUser } from '../types/index.js';

/**
 * Extend Fastify request type to include authenticated user.
 */
declare module 'fastify' {
  interface FastifyRequest {
    user: AuthenticatedUser;
  }
}

/**
 * Authentication middleware.
 * Verifies JWT access token from Authorization header.
 * Attaches authenticated user to request.user for downstream handlers.
 * 
 * @throws {UnauthorizedError} If token is missing or invalid
 */
export const authenticate = async (
  request: FastifyRequest,
  _reply: FastifyReply
): Promise<void> => {
  try {
    // Extract token from Authorization header
    const authHeader = request.headers.authorization;

    if (!authHeader) {
      throw new UnauthorizedError('Missing authorization header');
    }

    if (!authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedError('Invalid authorization header format. Expected: Bearer <token>');
    }

    const token = authHeader.substring(7); // Remove 'Bearer ' prefix

    if (!token) {
      throw new UnauthorizedError('Missing access token');
    }

    // Verify token
    const payload = authService.verifyAccessToken(token);

    // Attach user to request
    request.user = {
      id: payload.sub,
      email: payload.email,
      plan: payload.plan,
      timezone: 'Asia/Kolkata' // Default, can be fetched from DB if needed
    };
  } catch (error) {
    // Re-throw if already an UnauthorizedError
    if (error instanceof UnauthorizedError) {
      throw error;
    }

    // Wrap other errors
    throw new UnauthorizedError('Authentication failed');
  }
};
