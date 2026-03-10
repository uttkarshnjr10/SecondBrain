import api from './client';
import type { GuardianDecision, SessionContext, EvaluateRequest } from '@/types';

export async function evaluateTrade(req: EvaluateRequest): Promise<GuardianDecision> {
  const { data } = await api.post<GuardianDecision>('/guardian/evaluate', req);
  return data;
}

export async function getSession(): Promise<SessionContext> {
  const { data } = await api.get<SessionContext>('/guardian/session');
  return data;
}

export async function startSession(): Promise<{ session_id: string; message: string }> {
  const { data } = await api.post<{ session_id: string; message: string }>('/guardian/session/start');
  return data;
}

export async function endSession(): Promise<{ message: string }> {
  const { data } = await api.post<{ message: string }>('/guardian/session/end');
  return data;
}
