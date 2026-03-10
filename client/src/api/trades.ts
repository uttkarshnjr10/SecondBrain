import api from './client';
import type { Trade, LogTradeRequest } from '@/types';

export async function listTrades(params?: {
  page?: number;
  limit?: number;
  from_date?: string;
  to_date?: string;
}): Promise<Trade[]> {
  const { data } = await api.get<Trade[]>('/trades', { params });
  return data;
}

export async function getTradeById(id: string): Promise<Trade> {
  const { data } = await api.get<Trade>(`/trades/${id}`);
  return data;
}

export async function getTradesBySession(sessionId: string): Promise<Trade[]> {
  const { data } = await api.get<Trade[]>(`/trades/session/${sessionId}`);
  return data;
}

export async function logTrade(trade: LogTradeRequest): Promise<Trade> {
  const { data } = await api.post<Trade>('/trades', trade);
  return data;
}
