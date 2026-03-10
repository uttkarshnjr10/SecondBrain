import { Server } from 'socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import type { Server as HttpServer } from 'http';
import jwt from 'jsonwebtoken';
import { redis, redisPubSub } from '../config/redis.js';
import { env } from '../config/env.js';
import { SOCKET_EVENTS, CLIENT_EVENTS, HEARTBEAT_INTERVAL_MS } from './events.js';
import type { AccessTokenPayload, AuthenticatedUser } from '../shared/types/index.js';

/**
 * Extend Socket type with authenticated user data.
 */
declare module 'socket.io' {
  interface Socket {
    user: AuthenticatedUser;
  }
}

let io: Server | null = null;
let heartbeatTimer: ReturnType<typeof setInterval> | null = null;

/**
 * Initialize Socket.io with Redis adapter for multi-instance readiness.
 *
 * Authentication: JWT verified during handshake.
 * Rejected connections receive Error('UNAUTHORIZED').
 */
export const initSocketServer = (httpServer: HttpServer): Server => {
  io = new Server(httpServer, {
    cors: {
      origin: env.ALLOWED_ORIGINS,
      credentials: true,
      methods: ['GET', 'POST']
    },
    transports: ['websocket', 'polling'],
    pingInterval: 25000,
    pingTimeout: 20000
  });

  // Redis adapter — required for horizontal scaling
  io.adapter(createAdapter(redis, redisPubSub));

  // ─── Authentication Middleware ──────────────────────────────────────────────
  io.use((socket, next) => {
    const token = socket.handshake.auth?.['token'] as string | undefined;

    if (!token) {
      return next(new Error('UNAUTHORIZED'));
    }

    try {
      const payload = jwt.verify(token, env.JWT_SECRET) as AccessTokenPayload;

      socket.user = {
        id: payload.sub,
        email: payload.email,
        plan: payload.plan,
        timezone: 'Asia/Kolkata'
      };

      next();
    } catch {
      next(new Error('UNAUTHORIZED'));
    }
  });

  // ─── Connection Handler ────────────────────────────────────────────────────
  io.on('connection', (socket) => {
    // Join user's personal room for targeted pushes
    const userRoom = `user:${socket.user.id}`;
    socket.join(userRoom);

    socket.on(CLIENT_EVENTS.JOIN_SESSION, (sessionId: string) => {
      if (typeof sessionId === 'string' && sessionId.length > 0) {
        socket.join(`session:${sessionId}`);
      }
    });

    socket.on(CLIENT_EVENTS.LEAVE_SESSION, (sessionId: string) => {
      if (typeof sessionId === 'string' && sessionId.length > 0) {
        socket.leave(`session:${sessionId}`);
      }
    });

    socket.on('disconnect', () => {
      // Cleanup is automatic — Socket.io removes from rooms on disconnect
    });
  });

  // ─── Heartbeat ─────────────────────────────────────────────────────────────
  heartbeatTimer = setInterval(() => {
    io?.emit(SOCKET_EVENTS.SYSTEM_HEARTBEAT, {
      timestamp: new Date().toISOString(),
      server_time_utc: Date.now()
    });
  }, HEARTBEAT_INTERVAL_MS);

  return io;
};

/**
 * Get the Socket.io server instance.
 * Returns null if not yet initialized.
 */
export const getIO = (): Server | null => io;

/**
 * Emit an event to a specific user's room.
 */
export const emitToUser = (userId: string, event: string, data: unknown): void => {
  io?.to(`user:${userId}`).emit(event, data);
};

/**
 * Emit an event to a session room.
 */
export const emitToSession = (sessionId: string, event: string, data: unknown): void => {
  io?.to(`session:${sessionId}`).emit(event, data);
};

/**
 * Gracefully close the Socket.io server.
 */
export const closeSocketServer = async (): Promise<void> => {
  if (heartbeatTimer) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
  if (io) {
    await new Promise<void>((resolve) => {
      io!.close(() => resolve());
    });
    io = null;
  }
};
