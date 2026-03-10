import api from './client';
import type { NotificationPreferences } from '@/types';

export async function registerDevice(fcmToken: string, deviceName: string): Promise<void> {
  await api.post('/notifications/devices', { fcm_token: fcmToken, device_name: deviceName });
}

export async function unregisterDevice(fcmToken: string): Promise<void> {
  await api.delete('/notifications/devices', { data: { fcm_token: fcmToken } });
}

export async function getPreferences(): Promise<NotificationPreferences> {
  const { data } = await api.get<NotificationPreferences>('/notifications/preferences');
  return data;
}

export async function updatePreferences(prefs: Partial<NotificationPreferences>): Promise<void> {
  await api.patch('/notifications/preferences', prefs);
}
