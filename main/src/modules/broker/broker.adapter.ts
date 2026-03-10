import type {
  IBrokerAdapter,
  BrokerCredentials,
  Position,
  Order,
  Candle
} from '../../shared/types/index.js';

/**
 * Re-export the IBrokerAdapter interface for consumers.
 * This file is the single import point for all broker-related types.
 *
 * Every broker implementation (Zerodha, Upstox, Angel One) implements
 * this same interface. Zero calling-code changes when new brokers are added.
 */
export type { IBrokerAdapter, BrokerCredentials, Position, Order, Candle };
