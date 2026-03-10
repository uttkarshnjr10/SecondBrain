import { createHmac, randomBytes } from 'crypto';
import { eq } from 'drizzle-orm';
import type { IBrokerAdapter, BrokerCredentials, BrokerType, Order } from '../../shared/types/index.js';
import { ZerodhaAdapter } from './zerodha.adapter.js';
import { UpstoxAdapter } from './adapters/upstox.adapter.js';
import { AngelOneAdapter } from './adapters/angel-one.adapter.js';
import {
  BadRequestError,
  BrokerError,
  NotFoundError
} from '../../shared/errors/app-error.js';
import { decryptFromStorage, encryptForStorage } from '../../shared/utils/crypto.js';
import { db } from '../../config/database.js';
import { users } from '../../db/schema/index.js';
import { env } from '../../config/env.js';
import { redis } from '../../config/redis.js';
import { emitToUser } from '../../realtime/socket.server.js';
import { SOCKET_EVENTS } from '../../realtime/events.js';
import type { AngelOneConnectInput } from './broker.schema.js';

// ─── Broker Availability ────────────────────────────────────────────────────

/**
 * Returns which brokers have their API keys configured in the environment.
 * This lets the frontend know which Connect buttons to enable.
 */
export function getAvailableBrokers(): Record<BrokerType, boolean> {
  return {
    zerodha: !!env.ZERODHA_API_KEY,
    upstox: !!(env.UPSTOX_API_KEY && env.UPSTOX_REDIRECT_URI),
    angel_one: !!env.ANGEL_ONE_API_KEY,
  };
}
/*
 * Adding a new broker is one line in the registry — zero changes to callers.
 */

type AdapterConstructor = new () => IBrokerAdapter;

const ADAPTER_REGISTRY: Record<BrokerType, AdapterConstructor> = {
  zerodha: ZerodhaAdapter,
  upstox: UpstoxAdapter,
  angel_one: AngelOneAdapter
};

/**
 * Create a connected broker adapter from encrypted user config.
 *
 * @param encryptedConfig - Encrypted JSON string from users.broker_config
 * @returns Connected broker adapter ready for use
 */
export const createBrokerAdapter = async (
  encryptedConfig: string
): Promise<IBrokerAdapter> => {
  const decrypted = decryptFromStorage(encryptedConfig);
  const credentials = JSON.parse(decrypted) as BrokerCredentials;

  const Constructor = ADAPTER_REGISTRY[credentials.broker_type];
  if (!Constructor) {
    throw new BadRequestError(`Unsupported broker type: ${credentials.broker_type}`);
  }

  const adapter = new Constructor();
  await adapter.connect(credentials);
  return adapter;
};

// ─── OAuth State Management ─────────────────────────────────────────────────

const OAUTH_STATE_TTL = 600; // 10 minutes
const OAUTH_STATE_PREFIX = 'broker:oauth_state:';

/** Active WebSocket connections per user */
const activeConnections = new Map<string, { adapter: IBrokerAdapter; cleanup: () => void }>();

async function generateOAuthState(userId: string): Promise<string> {
  const state = randomBytes(32).toString('hex');
  await redis.set(`${OAUTH_STATE_PREFIX}${state}`, userId, 'EX', OAUTH_STATE_TTL);
  return state;
}

async function validateOAuthState(state: string): Promise<string> {
  const key = `${OAUTH_STATE_PREFIX}${state}`;
  const userId = await redis.get(key);
  if (!userId) {
    throw new BadRequestError('Invalid or expired OAuth state parameter');
  }
  await redis.del(key);
  return userId;
}

// ─── Zerodha OAuth ──────────────────────────────────────────────────────────

export async function getZerodhaAuthUrl(userId: string): Promise<string> {
  const apiKey = env.ZERODHA_API_KEY;
  if (!apiKey) throw new BadRequestError('Zerodha broker not configured on this server');

  const state = await generateOAuthState(userId);
  return `https://kite.zerodha.com/connect/login?v=3&api_key=${encodeURIComponent(apiKey)}&redirect_params=state%3D${encodeURIComponent(state)}`;
}

/**
 * Zerodha callback: exchange request_token for access_token.
 * checksum = SHA256(api_key + request_token + api_secret)
 */
export async function handleZerodhaCallback(
  requestToken: string,
  state: string
): Promise<{ userId: string; brokerType: BrokerType }> {
  const userId = await validateOAuthState(state);

  const apiKey = env.ZERODHA_API_KEY;
  const apiSecret = env.ZERODHA_API_SECRET;
  if (!apiKey || !apiSecret) throw new BadRequestError('Zerodha broker not configured');

  const checksumInput = apiKey + requestToken + apiSecret;
  const checksum = createHmac('sha256', apiSecret)
    .update(checksumInput)
    .digest('hex');

  const response = await fetch('https://api.kite.trade/session/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      api_key: apiKey,
      request_token: requestToken,
      checksum
    }).toString()
  });

  if (!response.ok) {
    const body = await response.text();
    throw new BrokerError(`Token exchange failed: ${response.status} — ${sanitizeErrorMessage(body)}`);
  }

  const json = (await response.json()) as {
    status: string;
    data: { access_token: string; user_id: string };
  };

  if (json.status !== 'success' || !json.data?.access_token) {
    throw new BrokerError('Zerodha token exchange returned unexpected response');
  }

  const credentials: BrokerCredentials = {
    broker_type: 'zerodha',
    api_key: apiKey,
    api_secret: apiSecret,
    metadata: { access_token: json.data.access_token }
  };

  await saveBrokerCredentials(userId, credentials, 'zerodha');
  return { userId, brokerType: 'zerodha' };
}

// ─── Upstox OAuth ─────────────────────────────────────────────────────────────

export async function getUpstoxAuthUrl(userId: string): Promise<string> {
  const apiKey = env.UPSTOX_API_KEY;
  const redirectUri = env.UPSTOX_REDIRECT_URI;
  if (!apiKey || !redirectUri) throw new BadRequestError('Upstox broker not configured on this server');

  const state = await generateOAuthState(userId);
  return `https://api.upstox.com/v2/login/authorization/dialog?response_type=code&client_id=${encodeURIComponent(apiKey)}&redirect_uri=${encodeURIComponent(redirectUri)}&state=${encodeURIComponent(state)}`;
}

export async function handleUpstoxCallback(
  code: string,
  state: string
): Promise<{ userId: string; brokerType: BrokerType }> {
  const userId = await validateOAuthState(state);

  const apiKey = env.UPSTOX_API_KEY;
  const apiSecret = env.UPSTOX_API_SECRET;
  const redirectUri = env.UPSTOX_REDIRECT_URI;
  if (!apiKey || !apiSecret || !redirectUri) throw new BadRequestError('Upstox broker not configured');

  const response = await fetch('https://api.upstox.com/v2/login/authorization/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: apiKey,
      client_secret: apiSecret,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code'
    }).toString()
  });

  if (!response.ok) {
    const body = await response.text();
    throw new BrokerError(`Upstox token exchange failed: ${response.status} — ${sanitizeErrorMessage(body)}`);
  }

  const json = (await response.json()) as { access_token: string };

  if (!json.access_token) {
    throw new BrokerError('Upstox token exchange returned unexpected response');
  }

  const credentials: BrokerCredentials = {
    broker_type: 'upstox',
    api_key: apiKey,
    api_secret: apiSecret,
    metadata: { access_token: json.access_token }
  };

  await saveBrokerCredentials(userId, credentials, 'upstox');
  return { userId, brokerType: 'upstox' };
}

// ─── Angel One Direct Login ──────────────────────────────────────────────────

export async function connectAngelOne(
  userId: string,
  input: AngelOneConnectInput
): Promise<{ brokerType: BrokerType }> {
  const apiKey = env.ANGEL_ONE_API_KEY;
  if (!apiKey) throw new BadRequestError('Angel One broker not configured on this server');

  const response = await fetch(
    'https://apiconnect.angelone.in/rest/auth/angelbroking/user/v1/loginByPassword',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'X-UserType': 'USER',
        'X-SourceID': 'WEB',
        'X-ClientLocalIP': '127.0.0.1',
        'X-ClientPublicIP': '127.0.0.1',
        'X-MACAddress': '00:00:00:00:00:00',
        'X-PrivateKey': apiKey
      },
      body: JSON.stringify({
        clientcode: input.client_code,
        password: input.password,
        totp: input.totp
      })
    }
  );

  if (!response.ok) {
    const body = await response.text();
    throw new BrokerError(`Angel One login failed: ${response.status} — ${sanitizeErrorMessage(body)}`);
  }

  const json = (await response.json()) as {
    status: boolean;
    data: { jwtToken: string; refreshToken?: string; feedToken?: string };
    message?: string;
  };

  if (!json.status || !json.data?.jwtToken) {
    throw new BrokerError(`Angel One login failed: ${sanitizeErrorMessage(json.message ?? 'Unknown error')}`);
  }

  const credentials: BrokerCredentials = {
    broker_type: 'angel_one',
    api_key: apiKey,
    api_secret: env.ANGEL_ONE_API_SECRET ?? '',
    metadata: {
      jwt_token: json.data.jwtToken,
      client_code: input.client_code,
      feed_token: json.data.feedToken ?? ''
    }
  };

  await saveBrokerCredentials(userId, credentials, 'angel_one');
  return { brokerType: 'angel_one' };
}

// ─── Status & Disconnect ─────────────────────────────────────────────────────

export async function getBrokerStatus(userId: string): Promise<{
  connected: boolean;
  broker_type: string | null;
  connected_at: string | null;
}> {
  const [user] = await db
    .select({
      broker_config: users.broker_config,
      broker_type: users.broker_type,
      broker_connected_at: users.broker_connected_at
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  if (!user) throw new NotFoundError('User not found');

  return {
    connected: !!user.broker_config,
    broker_type: user.broker_type ?? null,
    connected_at: user.broker_connected_at?.toISOString() ?? null
  };
}

export async function disconnectBroker(userId: string): Promise<void> {
  const active = activeConnections.get(userId);
  if (active) {
    active.cleanup();
    try { await active.adapter.disconnect(); } catch { /* best effort */ }
    activeConnections.delete(userId);
  }

  await db
    .update(users)
    .set({
      broker_config: null,
      broker_type: null,
      broker_connected_at: null
    })
    .where(eq(users.id, userId));
}

// ─── Session Validation ──────────────────────────────────────────────────────

export async function validateBrokerSession(userId: string): Promise<{
  valid: boolean;
  reason?: 'TOKEN_EXPIRED' | 'NOT_CONNECTED' | 'API_ERROR';
}> {
  const [user] = await db
    .select({ broker_config: users.broker_config })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  if (!user?.broker_config) {
    return { valid: false, reason: 'NOT_CONNECTED' };
  }

  try {
    const adapter = await createBrokerAdapter(user.broker_config);
    await adapter.getPositions();
    await adapter.disconnect();
    return { valid: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (
      message.includes('403') ||
      message.includes('401') ||
      message.includes('Token') ||
      message.includes('expired') ||
      message.includes('UNAUTHORIZED')
    ) {
      return { valid: false, reason: 'TOKEN_EXPIRED' };
    }
    return { valid: false, reason: 'API_ERROR' };
  }
}

// ─── Order Update Subscription ───────────────────────────────────────────────

export async function startOrderUpdates(userId: string): Promise<void> {
  const existing = activeConnections.get(userId);
  if (existing) {
    existing.cleanup();
    try { await existing.adapter.disconnect(); } catch { /* best effort */ }
    activeConnections.delete(userId);
  }

  const [user] = await db
    .select({ broker_config: users.broker_config })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  if (!user?.broker_config) return;

  try {
    const adapter = await createBrokerAdapter(user.broker_config);
    let stopped = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    const cleanup = () => {
      stopped = true;
      if (retryTimer) clearTimeout(retryTimer);
    };

    const onOrderUpdate = (order: Order) => {
      emitToUser(userId, SOCKET_EVENTS.BROKER_ORDER_UPDATE, order);
    };

    adapter.subscribeToOrderUpdates(onOrderUpdate);
    activeConnections.set(userId, { adapter, cleanup });
  } catch {
    emitToUser(userId, SOCKET_EVENTS.BROKER_CONNECTION_LOST, {
      reason: 'Failed to establish order update connection',
      timestamp: new Date().toISOString()
    });
  }
}

// ─── Private Helpers ─────────────────────────────────────────────────────────

async function saveBrokerCredentials(
  userId: string,
  credentials: BrokerCredentials,
  brokerType: BrokerType
): Promise<void> {
  const encrypted = encryptForStorage(JSON.stringify(credentials));
  await db
    .update(users)
    .set({
      broker_config: encrypted,
      broker_type: brokerType,
      broker_connected_at: new Date()
    })
    .where(eq(users.id, userId));
}

function sanitizeErrorMessage(message: string): string {
  return message
    .replace(/password["\s:=]+[^\s,}]*/gi, 'password=***')
    .replace(/totp["\s:=]+[^\s,}]*/gi, 'totp=***')
    .replace(/token["\s:=]+[^\s,}]*/gi, 'token=***')
    .replace(/secret["\s:=]+[^\s,}]*/gi, 'secret=***')
    .slice(0, 200);
}
