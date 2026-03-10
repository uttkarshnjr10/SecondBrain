/**
 * Socket.io event names — single source of truth.
 *
 * Every server-to-client and client-to-server event is defined here.
 * Import this file wherever events are emitted or listened to.
 */

/** Server → Client events */
export const SOCKET_EVENTS = {
  /** Guardian evaluation result pushed after POST /evaluate */
  GUARDIAN_DECISION: 'guardian:decision',

  /** Running session stats: P&L, trade count, discipline score */
  SESSION_STATS_UPDATE: 'session:stats_update',

  /** Behavioral anomaly detected by ESS engine */
  BEHAVIORAL_ALERT: 'behavioral:alert',

  /** ESS drops into danger zone (< 35) */
  ESS_DANGER_ALERT: 'ess:danger_alert',

  /** Coaching message pushed to client */
  COACHING_MESSAGE: 'coaching:message',

  /** Broker WebSocket connection lost */
  BROKER_CONNECTION_LOST: 'broker:connection_lost',

  /** Broker order update received */
  BROKER_ORDER_UPDATE: 'broker:order_update',

  /** Heartbeat every 10 seconds — client shows "Connection lost" after 15s without one */
  SYSTEM_HEARTBEAT: 'system:heartbeat'
} as const;

/** Client → Server events */
export const CLIENT_EVENTS = {
  /** Client subscribes to a session room */
  JOIN_SESSION: 'session:join',

  /** Client leaves a session room */
  LEAVE_SESSION: 'session:leave'
} as const;

/**
 * Heartbeat interval in milliseconds.
 */
export const HEARTBEAT_INTERVAL_MS = 10_000;
