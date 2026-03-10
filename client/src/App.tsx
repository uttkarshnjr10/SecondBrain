import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useAuthStore } from '@/stores/authStore';
import { Toaster } from 'sonner';

import AppLayout from '@/components/layout/AppLayout';
import ProtectedRoute from '@/components/layout/ProtectedRoute';
import GuestRoute from '@/components/layout/GuestRoute';

import LoginPage from '@/pages/auth/LoginPage';
import RegisterPage from '@/pages/auth/RegisterPage';
import DashboardPage from '@/pages/dashboard/DashboardPage';
import StrategiesPage from '@/pages/strategies/StrategiesPage';
import CreateStrategyPage from '@/pages/strategies/CreateStrategyPage';
import GuardianPage from '@/pages/guardian/GuardianPage';
import TradesPage from '@/pages/trades/TradesPage';
import TradeDetailPage from '@/pages/trades/TradeDetailPage';
import BacktesterPage from '@/pages/backtester/BacktesterPage';
import PatternsPage from '@/pages/patterns/PatternsPage';
import CoachingPage from '@/pages/coaching/CoachingPage';
import EssPage from '@/pages/ess/EssPage';
import TeamsPage from '@/pages/teams/TeamsPage';
import SettingsPage from '@/pages/settings/SettingsPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function AppInitializer({ children }: { children: React.ReactNode }) {
  const initialize = useAuthStore((s) => s.initialize);
  useEffect(() => { initialize(); }, [initialize]);
  return <>{children}</>;
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AppInitializer>
          <Routes>
            {/* Public routes — redirect to dashboard if already logged in */}
            <Route path="/login" element={<GuestRoute><LoginPage /></GuestRoute>} />
            <Route path="/register" element={<GuestRoute><RegisterPage /></GuestRoute>} />

            {/* Protected routes */}
            <Route element={<ProtectedRoute><AppLayout /></ProtectedRoute>}>
              <Route index element={<DashboardPage />} />
              <Route path="strategies" element={<StrategiesPage />} />
              <Route path="strategies/new" element={<CreateStrategyPage />} />
              <Route path="guardian" element={<GuardianPage />} />
              <Route path="trades" element={<TradesPage />} />
              <Route path="trades/:id" element={<TradeDetailPage />} />
              <Route path="backtester" element={<BacktesterPage />} />
              <Route path="patterns" element={<PatternsPage />} />
              <Route path="coaching" element={<CoachingPage />} />
              <Route path="ess" element={<EssPage />} />
              <Route path="teams" element={<TeamsPage />} />
              <Route path="settings" element={<SettingsPage />} />
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
          <Toaster
            position="top-right"
            richColors
            toastOptions={{
              className: 'bg-card text-card-foreground border-border',
            }}
          />
        </AppInitializer>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
