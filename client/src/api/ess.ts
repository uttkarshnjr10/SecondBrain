import api from './client';
import type { EssResult } from '@/types';

export async function getCurrentEss(sessionId: string): Promise<EssResult> {
  const { data } = await api.get<EssResult>(`/ess/${sessionId}`);
  return data;
}

export async function computeEss(sessionId: string): Promise<EssResult> {
  const { data } = await api.post<EssResult>(`/ess/${sessionId}/compute`);
  return data;
}

export async function getEssHistory(sessionId: string, from?: string, to?: string): Promise<{ history: EssResult[] }> {
  const { data } = await api.get<{ history: EssResult[] }>(`/ess/${sessionId}/history`, { params: { from, to } });
  return data;
}

export async function checkEssV2Eligibility(): Promise<unknown> {
  const { data } = await api.get('/ess/v2/eligibility');
  return data;
}

export async function trainEssV2Model(): Promise<unknown> {
  const { data } = await api.post('/ess/v2/train');
  return data;
}

export async function getEssV2Model(): Promise<unknown> {
  const { data } = await api.get('/ess/v2/model');
  return data;
}
