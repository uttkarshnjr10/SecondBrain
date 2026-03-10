import api from './client';
import type { DetectedPattern } from '@/types';

export async function getPatterns(): Promise<DetectedPattern[]> {
  const { data } = await api.get<DetectedPattern[]>('/patterns');
  return data;
}

export async function forceDetect(): Promise<DetectedPattern[]> {
  const { data } = await api.post<DetectedPattern[]>('/patterns/detect');
  return data;
}
