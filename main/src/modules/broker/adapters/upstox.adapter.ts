import type {
  IBrokerAdapter,
  BrokerCredentials,
  Position,
  Order,
  Candle
} from '../broker.adapter.js';
import { BrokerError } from '../../../shared/errors/app-error.js';

/**
 * Upstox API base URL (v2).
 */
const UPSTOX_API_BASE = 'https://api.upstox.com/v2';

/**
 * Upstox session state after connect().
 */
interface UpstoxSession {
  accessToken: string;
  apiKey: string;
}

/**
 * Upstox broker adapter.
 *
 * Implements IBrokerAdapter with the Upstox v2 REST API.
 * All monetary values are converted to paise (integer) for internal consistency.
 */
export class UpstoxAdapter implements IBrokerAdapter {
  private session: UpstoxSession | null = null;
  private _orderUpdateCallback: ((order: Order) => void) | null = null;

  async connect(credentials: BrokerCredentials): Promise<void> {
    if (credentials.broker_type !== 'upstox') {
      throw new BrokerError('Invalid broker type for UpstoxAdapter');
    }

    const accessToken = credentials.metadata?.['access_token'] as string | undefined;
    if (!accessToken) {
      throw new BrokerError(
        'Upstox access_token missing. Complete the OAuth login flow first.'
      );
    }

    this.session = {
      accessToken,
      apiKey: credentials.api_key
    };

    // Validate session
    await this.makeRequest<{ user_id: string }>('/user/profile');
  }

  async getPositions(): Promise<Position[]> {
    const response = await this.makeRequest<Array<{
      trading_symbol: string;
      quantity: number;
      average_price: number;
      last_price: number;
      pnl: number;
      buy_quantity: number;
      sell_quantity: number;
    }>>('/portfolio/short-term-positions');

    return response
      .filter((p) => p.quantity !== 0)
      .map((p) => ({
        instrument: p.trading_symbol,
        quantity: Math.abs(p.quantity),
        average_price: Math.round(p.average_price * 100),
        last_price: Math.round(p.last_price * 100),
        pnl_paise: Math.round(p.pnl * 100),
        side: p.quantity > 0 ? 'long' as const : 'short' as const
      }));
  }

  async getOrderBook(): Promise<Order[]> {
    const response = await this.makeRequest<Array<{
      order_id: string;
      trading_symbol: string;
      order_type: string;
      quantity: number;
      price: number;
      filled_quantity: number;
      status: string;
      order_timestamp: string;
    }>>('/order/retrieve-all');

    return response.map((o) => ({
      order_id: o.order_id,
      instrument: o.trading_symbol,
      order_type: o.order_type,
      quantity: o.quantity,
      price: Math.round(o.price * 100),
      filled_quantity: o.filled_quantity,
      status: o.status,
      timestamp: new Date(o.order_timestamp)
    }));
  }

  async getHistoricalOHLCV(
    instrument: string,
    interval: string,
    from: Date,
    to: Date
  ): Promise<Candle[]> {
    const fromStr = from.toISOString().slice(0, 10);
    const toStr = to.toISOString().slice(0, 10);

    const response = await this.makeRequest<{
      candles: Array<[string, number, number, number, number, number, number]>;
    }>(
      `/historical-candle/${encodeURIComponent(instrument)}/${encodeURIComponent(interval)}/${toStr}/${fromStr}`
    );

    return response.candles.map((c) => ({
      timestamp: new Date(c[0]!),
      open: Math.round(c[1]! * 100),
      high: Math.round(c[2]! * 100),
      low: Math.round(c[3]! * 100),
      close: Math.round(c[4]! * 100),
      volume: c[5]!
    }));
  }

  subscribeToOrderUpdates(callback: (order: Order) => void): void {
    this._orderUpdateCallback = callback;
  }

  getOrderUpdateCallback(): ((order: Order) => void) | null {
    return this._orderUpdateCallback;
  }

  async disconnect(): Promise<void> {
    this.session = null;
    this._orderUpdateCallback = null;
  }

  // ─── Private helpers ───────────────────────────────────────────────────────

  private async makeRequest<T>(path: string, method: string = 'GET', body?: unknown): Promise<T> {
    if (!this.session) {
      throw new BrokerError('Not connected. Call connect() first.');
    }

    const url = `${UPSTOX_API_BASE}${path}`;
    const headers: Record<string, string> = {
      'Authorization': `Bearer ${this.session.accessToken}`,
      'Api-Version': '2.0',
      'Accept': 'application/json'
    };

    const init: RequestInit = { method, headers };

    if (body) {
      headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(body);
    }

    try {
      const response = await fetch(url, init);

      if (!response.ok) {
        const errorBody = await response.text();
        throw new BrokerError(
          `Upstox API ${method} ${path} failed: ${response.status} — ${errorBody}`
        );
      }

      const json = (await response.json()) as { status: string; data: T };

      if (json.status !== 'success') {
        throw new BrokerError('Upstox API error: unexpected status');
      }

      return json.data;
    } catch (error) {
      if (error instanceof BrokerError) throw error;
      throw new BrokerError(
        `Upstox API request failed: ${error instanceof Error ? error.message : 'Network error'}`
      );
    }
  }
}
