import type {
  IBrokerAdapter,
  BrokerCredentials,
  Position,
  Order,
  Candle
} from '../broker.adapter.js';
import { BrokerError } from '../../../shared/errors/app-error.js';

/**
 * Angel One SmartAPI base URL.
 */
const ANGEL_API_BASE = 'https://apiconnect.angelone.in';

/**
 * Angel One session state after connect().
 */
interface AngelSession {
  jwtToken: string;
  apiKey: string;
  clientCode: string;
}

/**
 * Angel One (SmartAPI) broker adapter.
 *
 * Implements IBrokerAdapter with the Angel One SmartAPI REST endpoints.
 * All monetary values converted to paise (integer).
 */
export class AngelOneAdapter implements IBrokerAdapter {
  private session: AngelSession | null = null;
  private _orderUpdateCallback: ((order: Order) => void) | null = null;

  async connect(credentials: BrokerCredentials): Promise<void> {
    if (credentials.broker_type !== 'angel_one') {
      throw new BrokerError('Invalid broker type for AngelOneAdapter');
    }

    const jwtToken = credentials.metadata?.['jwt_token'] as string | undefined;
    const clientCode = credentials.metadata?.['client_code'] as string | undefined;

    if (!jwtToken || !clientCode) {
      throw new BrokerError(
        'Angel One jwt_token and client_code missing. Complete the SmartAPI login flow first.'
      );
    }

    this.session = {
      jwtToken,
      apiKey: credentials.api_key,
      clientCode
    };

    // Validate session
    await this.makeRequest<{ clientcode: string }>('/rest/secure/angelbroking/user/v1/getProfile', 'GET');
  }

  async getPositions(): Promise<Position[]> {
    const response = await this.makeRequest<Array<{
      symbolname: string;
      netqty: string;
      avgnetprice: string;
      ltp: string;
      unrealised: string;
      buyqty: string;
      sellqty: string;
    }>>('/rest/secure/angelbroking/order/v1/getPosition', 'GET');

    return response
      .filter((p) => Number(p.netqty) !== 0)
      .map((p) => {
        const qty = Number(p.netqty);
        return {
          instrument: p.symbolname,
          quantity: Math.abs(qty),
          average_price: Math.round(Number(p.avgnetprice) * 100),
          last_price: Math.round(Number(p.ltp) * 100),
          pnl_paise: Math.round(Number(p.unrealised) * 100),
          side: qty > 0 ? 'long' as const : 'short' as const
        };
      });
  }

  async getOrderBook(): Promise<Order[]> {
    const response = await this.makeRequest<Array<{
      orderid: string;
      tradingsymbol: string;
      ordertype: string;
      quantity: string;
      price: string;
      filledshares: string;
      orderstatus: string;
      updatetime: string;
    }>>('/rest/secure/angelbroking/order/v1/getOrderBook', 'GET');

    return response.map((o) => ({
      order_id: o.orderid,
      instrument: o.tradingsymbol,
      order_type: o.ordertype,
      quantity: Number(o.quantity),
      price: Math.round(Number(o.price) * 100),
      filled_quantity: Number(o.filledshares),
      status: o.orderstatus,
      timestamp: new Date(o.updatetime)
    }));
  }

  async getHistoricalOHLCV(
    instrument: string,
    interval: string,
    from: Date,
    to: Date
  ): Promise<Candle[]> {
    const body = {
      exchange: 'NSE',
      symboltoken: instrument,
      interval,
      fromdate: this.formatDateTime(from),
      todate: this.formatDateTime(to)
    };

    const response = await this.makeRequest<Array<[string, number, number, number, number, number]>>(
      '/rest/secure/angelbroking/apiservice/v1/getCandleData',
      'POST',
      body
    );

    return response.map((c) => ({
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
    if (this.session) {
      try {
        await this.makeRequest('/rest/secure/angelbroking/user/v1/logout', 'POST', {
          clientcode: this.session.clientCode
        });
      } catch {
        // Best-effort logout
      }
    }
    this.session = null;
    this._orderUpdateCallback = null;
  }

  // ─── Private helpers ───────────────────────────────────────────────────────

  private async makeRequest<T>(path: string, method: string = 'GET', body?: unknown): Promise<T> {
    if (!this.session) {
      throw new BrokerError('Not connected. Call connect() first.');
    }

    const url = `${ANGEL_API_BASE}${path}`;
    const headers: Record<string, string> = {
      'Authorization': `Bearer ${this.session.jwtToken}`,
      'X-PrivateKey': this.session.apiKey,
      'X-ClientLocalIP': '127.0.0.1',
      'X-ClientPublicIP': '127.0.0.1',
      'X-MACAddress': '00:00:00:00:00:00',
      'X-UserType': 'USER',
      'X-SourceID': 'WEB',
      'Content-Type': 'application/json',
      'Accept': 'application/json'
    };

    const init: RequestInit = { method, headers };

    if (body) {
      init.body = JSON.stringify(body);
    }

    try {
      const response = await fetch(url, init);

      if (!response.ok) {
        const errorBody = await response.text();
        throw new BrokerError(
          `Angel One API ${method} ${path} failed: ${response.status} — ${errorBody}`
        );
      }

      const json = (await response.json()) as { status: boolean; data: T; message?: string };

      if (!json.status) {
        throw new BrokerError(`Angel One API error: ${json.message ?? 'Unknown error'}`);
      }

      return json.data;
    } catch (error) {
      if (error instanceof BrokerError) throw error;
      throw new BrokerError(
        `Angel One API request failed: ${error instanceof Error ? error.message : 'Network error'}`
      );
    }
  }

  private formatDateTime(date: Date): string {
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }
}
