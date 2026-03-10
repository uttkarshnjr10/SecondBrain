import { create } from 'zustand';
import type { SessionContext } from '@/types';

interface SessionState {
  session: SessionContext | null;
  isActive: boolean;
  setSession: (s: SessionContext | null) => void;
  updateSession: (partial: Partial<SessionContext>) => void;
  clearSession: () => void;
}

export const useSessionStore = create<SessionState>((set) => ({
  session: null,
  isActive: false,
  setSession: (session) => set({ session, isActive: !!session }),
  updateSession: (partial) =>
    set((state) => ({
      session: state.session ? { ...state.session, ...partial } : null,
    })),
  clearSession: () => set({ session: null, isActive: false }),
}));
