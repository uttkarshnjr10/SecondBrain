import api from './client';
import type { BacktestResult } from '@/types';

export async function computeBacktest(params: {
  instrument: string;
  setup_type: string;
  entry_hour: number;
  volume_bucket: string;
}): Promise<BacktestResult> {
  const { data } = await api.post<BacktestResult>('/backtester/setup', params);
  return data;
}

export async function getBacktestByFingerprint(fingerprint: string): Promise<BacktestResult> {
  const { data } = await api.get<BacktestResult>(`/backtester/${fingerprint}`);
  return data;
}
