import api from './client';
import type { CoachingMessage, CoachingAction, CoachingTrigger } from '@/types';

export async function triggerCoaching(sessionId: string, trigger: CoachingTrigger, contextData?: Record<string, unknown>): Promise<CoachingMessage | null> {
  const res = await api.post('/coaching/trigger', {
    session_id: sessionId,
    trigger,
    context_data: contextData,
  });
  return res.status === 204 ? null : res.data;
}

export async function getSessionCoaching(sessionId: string): Promise<CoachingMessage[]> {
  const { data } = await api.get<CoachingMessage[]>(`/coaching/session/${sessionId}`);
  return data;
}

export async function acknowledgeCoaching(id: string, action: CoachingAction): Promise<void> {
  await api.patch(`/coaching/${id}/acknowledge`, { action_taken: action });
}

export async function getCoachingEffectiveness(): Promise<unknown> {
  const { data } = await api.get('/coaching/effectiveness');
  return data;
}
