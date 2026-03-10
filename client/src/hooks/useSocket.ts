import { useEffect, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import { toast } from 'sonner';
import { WS_URL } from '@/lib/constants';
import { useAuthStore } from '@/stores/authStore';
import { useSessionStore } from '@/stores/sessionStore';

export type SocketStatus = 'connected' | 'connecting' | 'disconnected';

// ─── Event names (mirror backend events.ts) ─────────────────────────────────
const EVENTS = {
  GUARDIAN_DECISION: 'guardian:decision',
  SESSION_STATS_UPDATE: 'session:stats_update',
  BEHAVIORAL_ALERT: 'behavioral:alert',
  ESS_DANGER_ALERT: 'ess:danger_alert',
  COACHING_MESSAGE: 'coaching:message',
  BROKER_CONNECTION_LOST: 'broker:connection_lost',
  BROKER_ORDER_UPDATE: 'broker:order_update',
  SYSTEM_HEARTBEAT: 'system:heartbeat',
} as const;

const CLIENT_EVENTS = {
  JOIN_SESSION: 'session:join',
  LEAVE_SESSION: 'session:leave',
} as const;

const HEARTBEAT_TIMEOUT_MS = 15_000;

let globalSocket: Socket | null = null;

/**
 * Central WebSocket hook — call once at the app root (AppLayout).
 * Handles connection lifecycle, session room join/leave, and server events.
 */
export function useSocket() {
  const [status, setStatus] = useState<SocketStatus>('disconnected');
  const accessToken = useAuthStore((s) => s.accessToken);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const session = useSessionStore((s) => s.session);
  const updateSession = useSessionStore((s) => s.updateSession);
  const heartbeatRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevSessionIdRef = useRef<string | null>(null);

  // ─── Connect / Disconnect based on auth ────────────────────────────────────
  useEffect(() => {
    if (!isAuthenticated || !accessToken) {
      if (globalSocket) {
        globalSocket.disconnect();
        globalSocket = null;
      }
      setStatus('disconnected');
      return;
    }

    // Already connected with same token
    if (globalSocket?.connected) return;

    setStatus('connecting');

    const socket = io(WS_URL, {
      auth: { token: accessToken },
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 10000,
    });

    globalSocket = socket;

    socket.on('connect', () => setStatus('connected'));
    socket.on('disconnect', () => setStatus('disconnected'));
    socket.on('reconnect_attempt', () => setStatus('connecting'));

    // ─── Heartbeat watchdog ──────────────────────────────────────────────────
    const resetHeartbeat = () => {
      if (heartbeatRef.current) clearTimeout(heartbeatRef.current);
      heartbeatRef.current = setTimeout(() => {
        setStatus('disconnected');
      }, HEARTBEAT_TIMEOUT_MS);
    };

    socket.on(EVENTS.SYSTEM_HEARTBEAT, () => {
      setStatus('connected');
      resetHeartbeat();
    });

    // ─── Server events ───────────────────────────────────────────────────────
    socket.on(EVENTS.SESSION_STATS_UPDATE, (data) => {
      updateSession(data);
    });

    socket.on(EVENTS.GUARDIAN_DECISION, (data) => {
      const verdict = data?.verdict ?? 'UNKNOWN';
      if (verdict === 'REJECT') {
        toast.error('Guardian: Trade REJECTED', { description: data?.reason, duration: 6000 });
      } else if (verdict === 'WARN') {
        toast.warning('Guardian: Warning', { description: data?.reason, duration: 5000 });
      }
    });

    socket.on(EVENTS.ESS_DANGER_ALERT, (data) => {
      toast.error('ESS Danger Alert', {
        description: data?.message ?? 'Your emotional state score has dropped to a critical level. Consider pausing.',
        duration: 10000,
      });
    });

    socket.on(EVENTS.BEHAVIORAL_ALERT, (data) => {
      toast.warning('Behavioral Alert', {
        description: data?.message ?? 'Unusual trading behavior detected.',
        duration: 6000,
      });
    });

    socket.on(EVENTS.COACHING_MESSAGE, (data) => {
      toast.info('Coach', {
        description: data?.message ?? 'New coaching insight available.',
        duration: 5000,
      });
    });

    socket.on(EVENTS.BROKER_CONNECTION_LOST, () => {
      toast.error('Broker connection lost', {
        description: 'Your broker feed has disconnected. Reconnect in Settings.',
        duration: 0, // persistent
        id: 'broker-connection-lost',
      });
    });

    socket.on(EVENTS.BROKER_ORDER_UPDATE, (data) => {
      toast.info('Order update', {
        description: `${data?.tradingsymbol ?? 'Order'}: ${data?.status ?? 'updated'}`,
        duration: 4000,
      });
    });

    return () => {
      if (heartbeatRef.current) clearTimeout(heartbeatRef.current);
      socket.removeAllListeners();
      socket.disconnect();
      globalSocket = null;
      setStatus('disconnected');
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated, accessToken]);

  // ─── Session room join/leave ───────────────────────────────────────────────
  useEffect(() => {
    const socket = globalSocket;
    if (!socket?.connected) return;

    const prevId = prevSessionIdRef.current;
    const currentId = session?.session_id ?? null;

    if (prevId && prevId !== currentId) {
      socket.emit(CLIENT_EVENTS.LEAVE_SESSION, prevId);
    }

    if (currentId && currentId !== prevId) {
      socket.emit(CLIENT_EVENTS.JOIN_SESSION, currentId);
    }

    prevSessionIdRef.current = currentId;
  }, [session?.session_id, status]);

  return { status };
}

/** Get the raw socket instance for advanced use */
export function getSocket(): Socket | null {
  return globalSocket;
}

/**
 * Disconnect the global socket (call from logout).
 */
export function disconnectSocket(): void {
  if (globalSocket) {
    globalSocket.disconnect();
    globalSocket = null;
  }
}
