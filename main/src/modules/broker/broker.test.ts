import { describe, it, expect } from 'vitest';
import { UpstoxAdapter } from './adapters/upstox.adapter.js';
import { AngelOneAdapter } from './adapters/angel-one.adapter.js';
import { ZerodhaAdapter } from './zerodha.adapter.js';
import type { BrokerCredentials } from '../../shared/types/index.js';

describe('UpstoxAdapter', () => {
  it('should throw on connect without access_token', async () => {
    const adapter = new UpstoxAdapter();
    const creds: BrokerCredentials = {
      broker_type: 'upstox',
      api_key: 'test-key',
      api_secret: 'test-secret',
      metadata: {}
    };
    await expect(adapter.connect(creds)).rejects.toThrow('access_token missing');
  });

  it('should throw on wrong broker_type', async () => {
    const adapter = new UpstoxAdapter();
    const creds: BrokerCredentials = {
      broker_type: 'zerodha',
      api_key: 'test-key',
      api_secret: 'test-secret'
    };
    await expect(adapter.connect(creds)).rejects.toThrow('Invalid broker type');
  });

  it('should throw on getPositions when not connected', async () => {
    const adapter = new UpstoxAdapter();
    await expect(adapter.getPositions()).rejects.toThrow('Not connected');
  });

  it('should disconnect cleanly', async () => {
    const adapter = new UpstoxAdapter();
    await expect(adapter.disconnect()).resolves.toBeUndefined();
  });
});

describe('AngelOneAdapter', () => {
  it('should throw on connect without jwt_token', async () => {
    const adapter = new AngelOneAdapter();
    const creds: BrokerCredentials = {
      broker_type: 'angel_one',
      api_key: 'test-key',
      api_secret: 'test-secret',
      metadata: { client_code: 'C123' }
    };
    await expect(adapter.connect(creds)).rejects.toThrow('jwt_token and client_code missing');
  });

  it('should throw on connect without client_code', async () => {
    const adapter = new AngelOneAdapter();
    const creds: BrokerCredentials = {
      broker_type: 'angel_one',
      api_key: 'test-key',
      api_secret: 'test-secret',
      metadata: { jwt_token: 'tok' }
    };
    await expect(adapter.connect(creds)).rejects.toThrow('jwt_token and client_code missing');
  });

  it('should throw on wrong broker_type', async () => {
    const adapter = new AngelOneAdapter();
    const creds: BrokerCredentials = {
      broker_type: 'zerodha',
      api_key: 'test-key',
      api_secret: 'test-secret'
    };
    await expect(adapter.connect(creds)).rejects.toThrow('Invalid broker type');
  });

  it('should throw on getPositions when not connected', async () => {
    const adapter = new AngelOneAdapter();
    await expect(adapter.getPositions()).rejects.toThrow('Not connected');
  });

  it('should disconnect cleanly', async () => {
    const adapter = new AngelOneAdapter();
    await expect(adapter.disconnect()).resolves.toBeUndefined();
  });
});

describe('ZerodhaAdapter', () => {
  it('should throw on connect without access_token', async () => {
    const adapter = new ZerodhaAdapter();
    const creds: BrokerCredentials = {
      broker_type: 'zerodha',
      api_key: 'test-key',
      api_secret: 'test-secret',
      metadata: {}
    };
    await expect(adapter.connect(creds)).rejects.toThrow('access_token missing');
  });

  it('should throw on wrong broker_type', async () => {
    const adapter = new ZerodhaAdapter();
    const creds: BrokerCredentials = {
      broker_type: 'upstox',
      api_key: 'test-key',
      api_secret: 'test-secret'
    };
    await expect(adapter.connect(creds)).rejects.toThrow('Invalid broker type');
  });
});
