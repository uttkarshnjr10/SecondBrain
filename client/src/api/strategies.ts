import api from './client';
import type { Strategy, ParseResult } from '@/types';

export async function listStrategies(includeAll = false): Promise<Strategy[]> {
  const { data } = await api.get<Strategy[]>('/strategies', { params: { include_all: String(includeAll) } });
  return data;
}

export async function getActiveStrategy(): Promise<Strategy> {
  const { data } = await api.get<Strategy>('/strategies/active');
  return data;
}

export async function createStrategy(name: string, rawText: string): Promise<Strategy> {
  const { data } = await api.post<Strategy>('/strategies', { name, raw_text: rawText });
  return data;
}

export async function parseStrategy(rawText: string): Promise<ParseResult> {
  const { data } = await api.post<ParseResult>('/strategies/parse', { raw_text: rawText });
  return data;
}

export async function updateStrategy(id: string, updates: { name?: string; raw_text?: string }): Promise<Strategy> {
  const { data } = await api.patch<Strategy>(`/strategies/${id}`, updates);
  return data;
}

export async function activateStrategy(id: string): Promise<Strategy> {
  const { data } = await api.post<Strategy>(`/strategies/${id}/activate`);
  return data;
}
