import type {
  IBrokerAdapter,
  BrokerCredentials,
  Position,
  Order,
  Candle
} from './broker.adapter.js';
import { BrokerError } from '../../shared/errors/app-error.js';

/**
 * Zerodha Kite Connect API base URL.
 * Production endpoint — no sandbox available.
 */
const KITE_API_BASE = 'https://api.kite.trade';
const KITE_API_VERSION = 3;

/**
 * Zerodha-specific credentials.
 */
interface ZerodhaSession {
  apiKey: string;
  accessToken: string;
}

/**
 * Zerodha Kite Connect adapter.
 *
 * Implements IBrokerAdapter with the Kite Connect v3 HTTP API.
 * All methods are async and throw BrokerError on failure.
 */
export class ZerodhaAdapter implements IBrokerAdapter {
  private session: ZerodhaSession | null = null;
  private _orderUpdateCallback: ((order: Order) => void) | null = null;

  /**
   * Connect to Zerodha using decrypted credentials.
   * The access_token must be obtained via Kite Connect login flow;
   * this adapter assumes it's already available in credentials.metadata.
   */
  async connect(credentials: BrokerCredentials): Promise<void> {
    if (credentials.broker_type !== 'zerodha') {
      throw new BrokerError('Invalid broker type for ZerodhaAdapter');
    }

    const accessToken = credentials.metadata?.['access_token'] as string | undefined;
    if (!accessToken) {
      throw new BrokerError(
        'Zerodha access_token missing. Complete the Kite Connect login flow first.'
      );
    }

    this.session = {
      apiKey: credentials.api_key,
      accessToken
    };

    // Validate session by fetching profile
    await this.makeRequest<{ user_id: string }>('/user/profile');
  }

  /**
   * Get current open positions.
   */
  async getPositions(): Promise<Position[]> {
    const response = await this.makeRequest<{
      net: Array<{
        tradingsymbol: string;
        quantity: number;
        average_price: number;
        last_price: number;
        pnl: number;
        buy_quantity: number;
        sell_quantity: number;
      }>;
    }>('/portfolio/positions');

    return response.net
      .filter((p) => p.quantity !== 0)
      .map((p) => ({
        instrument: p.tradingsymbol,
        quantity: Math.abs(p.quantity),
        average_price: Math.round(p.average_price * 100), // Convert to paise
        last_price: Math.round(p.last_price * 100),
        pnl_paise: Math.round(p.pnl * 100),
        side: p.quantity > 0 ? 'long' as const : 'short' as const
      }));
  }

  /**
   * Get today's order book.
   */
  async getOrderBook(): Promise<Order[]> {
    const response = await this.makeRequest<
      Array<{
        order_id: string;
        tradingsymbol: string;
        order_type: string;
        quantity: number;
        price: number;
        filled_quantity: number;
        status: string;
        order_timestamp: string;
      }>
    >('/orders');

    return response.map((o) => ({
      order_id: o.order_id,
      instrument: o.tradingsymbol,
      order_type: o.order_type,
      quantity: o.quantity,
      price: Math.round(o.price * 100), // Convert to paise
      filled_quantity: o.filled_quantity,
      status: o.status,
      timestamp: new Date(o.order_timestamp)
    }));
  }

  /**
   * Get historical OHLCV candle data.
   */
  async getHistoricalOHLCV(
    instrument: string,
    interval: string,
    from: Date,
    to: Date
  ): Promise<Candle[]> {
    const fromStr = this.formatDate(from);
    const toStr = this.formatDate(to);

    const response = await this.makeRequest<{
      candles: Array<[string, number, number, number, number, number]>;
    }>(
      `/instruments/historical/${encodeURIComponent(instrument)}/${encodeURIComponent(interval)}?from=${fromStr}&to=${toStr}`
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

  /**
   * Subscribe to order status updates.
   * Phase 1: polling-based. Phase 2: Kite WebSocket Streaming API.
   */
  subscribeToOrderUpdates(callback: (order: Order) => void): void {
    this._orderUpdateCallback = callback;
    // Phase 2: implement Kite WebSocket streaming for real-time order updates
    // Callback will be invoked by the WebSocket message handler
  }

  /** @internal Expose stored callback for WebSocket handler (Phase 2). */
  protected get orderCallback() {
    return this._orderUpdateCallback;
  }

  /**
   * Disconnect from broker and clear session.
   */
  async disconnect(): Promise<void> {
    this.session = null;
    this._orderUpdateCallback = null;
  }

  // ─── Private helpers ───────────────────────────────────────────────────────

  /**
   * Make an authenticated request to the Kite Connect API.
   */
  private async makeRequest<T>(path: string, method: string = 'GET', body?: unknown): Promise<T> {
    if (!this.session) {
      throw new BrokerError('Not connected. Call connect() first.');
    }

    const url = `${KITE_API_BASE}${path}`;
    const headers: Record<string, string> = {
      'X-Kite-Version': String(KITE_API_VERSION),
      'Authorization': `token ${this.session.apiKey}:${this.session.accessToken}`
    };

    const init: RequestInit = { method, headers };

    if (body) {
      headers['Content-Type'] = 'application/x-www-form-urlencoded';
      init.body = new URLSearchParams(body as Record<string, string>).toString();
    }

    try {
      const response = await fetch(url, init);

      if (!response.ok) {
        const errorBody = await response.text();
        throw new BrokerError(
          `Kite API ${method} ${path} failed: ${response.status} — ${errorBody}`
        );
      }

      const json = (await response.json()) as { status: string; data: T; message?: string };

      if (json.status !== 'success') {
        throw new BrokerError(`Kite API error: ${json.message ?? 'Unknown error'}`);
      }

      return json.data;
    } catch (error) {
      if (error instanceof BrokerError) throw error;
      throw new BrokerError(
        `Kite API request failed: ${error instanceof Error ? error.message : 'Network error'}`
      );
    }
  }

  /**
   * Format date for Kite API query parameters.
   */
  private formatDate(date: Date): string {
    return date.toISOString().slice(0, 10); // YYYY-MM-DD
  }
}
