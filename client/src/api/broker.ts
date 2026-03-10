import api from './client';
import type { BrokerStatus, BrokerAuthUrl, BrokerAvailability, AngelOneConnectInput } from '@/types';

export async function getAvailableBrokers(): Promise<BrokerAvailability> {
  const { data } = await api.get<BrokerAvailability>('/broker/available');
  return data;
}

export async function getBrokerStatus(): Promise<BrokerStatus> {
  const { data } = await api.get<BrokerStatus>('/broker/status');
  return data;
}

export async function getZerodhaAuthUrl(): Promise<BrokerAuthUrl> {
  const { data } = await api.get<BrokerAuthUrl>('/broker/zerodha/auth-url');
  return data;
}

export async function getUpstoxAuthUrl(): Promise<BrokerAuthUrl> {
  const { data } = await api.get<BrokerAuthUrl>('/broker/upstox/auth-url');
  return data;
}

export async function connectAngelOne(input: AngelOneConnectInput): Promise<{ message: string }> {
  const { data } = await api.post<{ message: string }>('/broker/angel-one/connect', input);
  return data;
}

export async function disconnectBroker(): Promise<{ message: string }> {
  const { data } = await api.delete<{ message: string }>('/broker/disconnect');
  return data;
}

export async function validateBrokerSession(): Promise<{ valid: boolean; broker_type: string }> {
  const { data } = await api.get<{ valid: boolean; broker_type: string }>('/broker/validate');
  return data;
}
