import api from './client';
import type { BillingPlan, BillingProvider } from '@/types';

export async function getSubscription(): Promise<{ plan: string; subscription: unknown }> {
  const { data } = await api.get('/billing/subscription');
  return data;
}

export async function subscribe(plan: BillingPlan, provider: BillingProvider): Promise<unknown> {
  const { data } = await api.post('/billing/subscribe', { plan, provider });
  return data;
}

export async function cancelSubscription(reason?: string): Promise<{ message: string }> {
  const { data } = await api.post<{ message: string }>('/billing/cancel', { reason });
  return data;
}
