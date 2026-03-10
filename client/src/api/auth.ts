import api from './client';
import type { AuthResponse, User } from '@/types';

export async function register(email: string, password: string, timezone = 'Asia/Kolkata'): Promise<AuthResponse> {
  const { data } = await api.post<AuthResponse>('/auth/register', { email, password, timezone });
  return data;
}

export async function login(email: string, password: string): Promise<AuthResponse> {
  const { data } = await api.post<AuthResponse>('/auth/login', { email, password });
  return data;
}

export async function refreshToken(): Promise<{ accessToken: string }> {
  const { data } = await api.post<{ accessToken: string }>('/auth/refresh');
  return data;
}

export async function logout(): Promise<void> {
  await api.post('/auth/logout');
}

export async function getMe(): Promise<User> {
  const { data } = await api.get<User>('/auth/me');
  return data;
}
