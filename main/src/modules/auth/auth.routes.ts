import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { authService } from './auth.service.js';
import { registerSchema, loginSchema, type RegisterInput, type LoginInput } from './auth.schema.js';
import { authenticate } from '../../shared/middleware/authenticate.js';
import { env } from '../../config/env.js';

const REFRESH_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: env.NODE_ENV === 'production',
  sameSite: 'strict' as const,
  maxAge: 7 * 24 * 60 * 60,
  path: '/'
};

export const authRoutes = async (app: FastifyInstance): Promise<void> => {

  app.post(
    '/register',
    {
      schema: {
        body: registerSchema
      }
    },
    async (request: FastifyRequest, reply: FastifyReply) => {

      const body = request.body as RegisterInput;

      const { auth, refreshToken } = await authService.register(body);

      reply.setCookie('refreshToken', refreshToken, REFRESH_COOKIE_OPTIONS);

      return reply.status(201).send(auth);
    }
  );

  app.post(
    '/login',
    {
      schema: {
        body: loginSchema
      }
    },
    async (request: FastifyRequest, reply: FastifyReply) => {

      const body = request.body as LoginInput;

      const { auth, refreshToken } = await authService.login(body, request.ip);

      reply.setCookie('refreshToken', refreshToken, REFRESH_COOKIE_OPTIONS);

      return reply.send(auth);
    }
  );

  app.post(
    '/refresh',
    async (request: FastifyRequest, reply: FastifyReply) => {
      const refreshToken = request.cookies.refreshToken;

      if (!refreshToken) {
        throw new (await import('../../shared/errors/app-error.js')).BadRequestError('Refresh token not found in cookie');
      }

      const { refresh, newRefreshToken } = await authService.refresh(refreshToken);

      reply.setCookie('refreshToken', newRefreshToken, REFRESH_COOKIE_OPTIONS);

      return reply.send(refresh);
    }
  );

  app.post(
    '/logout',
    async (request: FastifyRequest, reply: FastifyReply) => {
      const refreshToken = request.cookies.refreshToken;

      if (refreshToken) {
        await authService.logout(refreshToken);
      }

      reply.clearCookie('refreshToken', {
        path: '/'
      });

      return reply.send({ message: 'Logged out successfully' });
    }
  );

  app.get(
    '/me',
    {
      preHandler: authenticate
    },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const user = await authService.getMe(request.user.id);
      return reply.send(user);
    }
  );
};