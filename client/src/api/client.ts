import axios from 'axios';
import { toast } from 'sonner';
import { API_BASE_URL } from '@/lib/constants';

const api = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
});

// Attach access token to every request
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('accessToken');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Auto-refresh on 401, handle 402 & network errors
api.interceptors.response.use(
  (res) => res,
  async (error) => {
    const original = error.config;

    // Network / connection error (no response received)
    if (!error.response) {
      toast.error('Connection error', {
        description: 'Unable to reach the server. Check your internet connection.',
        id: 'network-error',
      });
      return Promise.reject(error);
    }

    // 401 — auto-refresh
    if (error.response.status === 401 && !original._retry) {
      original._retry = true;
      try {
        const { data } = await axios.post(
          `${API_BASE_URL}/auth/refresh`,
          {},
          { withCredentials: true },
        );
        localStorage.setItem('accessToken', data.accessToken);
        original.headers.Authorization = `Bearer ${data.accessToken}`;
        return api(original);
      } catch {
        localStorage.removeItem('accessToken');
        window.location.href = '/login';
        return Promise.reject(error);
      }
    }

    // 402 — plan limit reached
    if (error.response.status === 402) {
      toast.error('Plan limit reached', {
        description: error.response.data?.message ?? 'Upgrade your plan to continue.',
        action: {
          label: 'Upgrade',
          onClick: () => { window.location.href = '/settings?tab=billing'; },
        },
        duration: 8000,
        id: 'plan-limit',
      });
      return Promise.reject(error);
    }

    return Promise.reject(error);
  },
);

export default api;
