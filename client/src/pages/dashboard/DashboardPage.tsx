import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { useSessionStore } from '@/stores/sessionStore';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import PnlDisplay from '@/components/shared/PnlDisplay';
import EssGauge from '@/components/shared/EssGauge';
import { listTrades } from '@/api/trades';
import { getPatterns } from '@/api/patterns';
import { getSession } from '@/api/guardian';
import { getCurrentEss } from '@/api/ess';
import { formatTime } from '@/lib/utils';
import {
  Shield, ArrowLeftRight, Brain, Activity,
  TrendingUp, TrendingDown, Play, BarChart3,
} from 'lucide-react';

export default function DashboardPage() {
  const navigate = useNavigate();
  const { session, isActive, setSession } = useSessionStore();

  const { data: sessionData } = useQuery({
    queryKey: ['session'],
    queryFn: getSession,
    retry: false,
    meta: { silent: true },
  });

  // Sync session data to store
  if (sessionData && !isActive) {
    setSession(sessionData);
  }

  const { data: trades, isLoading: tradesLoading } = useQuery({
    queryKey: ['trades', { page: 1, limit: 5 }],
    queryFn: () => listTrades({ page: 1, limit: 5 }),
  });

  const { data: patterns } = useQuery({
    queryKey: ['patterns'],
    queryFn: getPatterns,
  });

  const { data: essData } = useQuery({
    queryKey: ['ess', session?.session_id],
    queryFn: () => getCurrentEss(session!.session_id),
    enabled: !!session?.session_id,
    refetchInterval: 15_000,
  });

  const todayPnl = session?.running_pnl_paise ?? 0;
  const tradesToday = session?.trades_today ?? 0;

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Page header */}
      <div>
        <h1 className="text-2xl font-semibold text-foreground">Dashboard</h1>
        <p className="text-sm text-muted-foreground">Your trading overview at a glance</p>
      </div>

      {/* Stats row */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {/* Session Status */}
        <Card>
          <CardContent className="flex items-center gap-4 p-5">
            <div className={`flex h-10 w-10 items-center justify-center rounded-lg ${isActive ? 'bg-profit/10' : 'bg-muted'}`}>
              <Play className={`h-5 w-5 ${isActive ? 'text-profit' : 'text-muted-foreground'}`} />
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Session</p>
              <p className="text-lg font-semibold">
                {isActive ? (
                  <span className="text-profit">Live</span>
                ) : (
                  <span className="text-muted-foreground">Inactive</span>
                )}
              </p>
            </div>
          </CardContent>
        </Card>

        {/* Today's P&L */}
        <Card>
          <CardContent className="flex items-center gap-4 p-5">
            <div className={`flex h-10 w-10 items-center justify-center rounded-lg ${todayPnl >= 0 ? 'bg-profit/10' : 'bg-loss/10'}`}>
              {todayPnl >= 0 ? <TrendingUp className="h-5 w-5 text-profit" /> : <TrendingDown className="h-5 w-5 text-loss" />}
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Today&apos;s P&L</p>
              <PnlDisplay paise={todayPnl} size="lg" />
            </div>
          </CardContent>
        </Card>

        {/* Trades Today */}
        <Card>
          <CardContent className="flex items-center gap-4 p-5">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10">
              <ArrowLeftRight className="h-5 w-5 text-primary" />
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Trades Today</p>
              <p className="text-lg font-semibold font-mono">{tradesToday}</p>
            </div>
          </CardContent>
        </Card>

        {/* Consecutive Losses */}
        <Card>
          <CardContent className="flex items-center gap-4 p-5">
            <div className={`flex h-10 w-10 items-center justify-center rounded-lg ${(session?.consecutive_losses ?? 0) > 0 ? 'bg-warn/10' : 'bg-muted'}`}>
              <BarChart3 className={`h-5 w-5 ${(session?.consecutive_losses ?? 0) > 0 ? 'text-warn' : 'text-muted-foreground'}`} />
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Consecutive Losses</p>
              <p className="text-lg font-semibold font-mono">{session?.consecutive_losses ?? 0}</p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Quick actions + ESS */}
      <div className="grid gap-4 lg:grid-cols-3">
        {/* Quick Actions */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">Quick Actions</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Button variant="outline" className="h-auto flex-col gap-2 py-4" onClick={() => navigate('/guardian')}>
                <Shield className="h-5 w-5 text-primary" />
                <span className="text-xs">Evaluate Trade</span>
              </Button>
              <Button variant="outline" className="h-auto flex-col gap-2 py-4" onClick={() => navigate('/strategies')}>
                <Brain className="h-5 w-5 text-primary" />
                <span className="text-xs">Strategies</span>
              </Button>
              <Button variant="outline" className="h-auto flex-col gap-2 py-4" onClick={() => navigate('/trades')}>
                <ArrowLeftRight className="h-5 w-5 text-primary" />
                <span className="text-xs">Trade History</span>
              </Button>
              <Button variant="outline" className="h-auto flex-col gap-2 py-4" onClick={() => navigate('/ess')}>
                <Activity className="h-5 w-5 text-primary" />
                <span className="text-xs">ESS Score</span>
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* ESS Card */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Emotional Stability</CardTitle>
          </CardHeader>
          <CardContent className="flex items-center justify-center pb-6">
            {isActive && essData ? (
              <EssGauge score={essData.ess_score} label={essData.label} size="md" />
            ) : isActive ? (
              <div className="text-center text-sm text-muted-foreground">
                <Skeleton className="h-24 w-24 rounded-full mx-auto mb-2" />
                <p>Computing ESS...</p>
              </div>
            ) : (
              <div className="text-center text-sm text-muted-foreground">
                <Activity className="mx-auto mb-2 h-8 w-8 opacity-30" />
                <p>Start a session to track ESS</p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Recent Trades + Patterns */}
      <div className="grid gap-4 lg:grid-cols-2">
        {/* Recent Trades */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-base">Recent Trades</CardTitle>
            <Button variant="ghost" size="sm" onClick={() => navigate('/trades')}>
              View all
            </Button>
          </CardHeader>
          <CardContent>
            {tradesLoading ? (
              <div className="space-y-3">
                {[...Array(3)].map((_, i) => <Skeleton key={i} className="h-12 w-full" />)}
              </div>
            ) : trades && trades.length > 0 ? (
              <div className="space-y-2">
                {trades.map((trade) => (
                  <div
                    key={trade.id}
                    className="flex items-center justify-between rounded-md border border-border px-3 py-2.5 hover:bg-accent/50 cursor-pointer transition-colors"
                    onClick={() => navigate(`/trades/${trade.id}`)}
                  >
                    <div className="flex items-center gap-3">
                      <Badge variant={trade.direction === 'long' ? 'profit' : 'loss'} className="text-[10px] w-12 justify-center">
                        {trade.direction.toUpperCase()}
                      </Badge>
                      <div>
                        <p className="text-sm font-medium">{trade.instrument}</p>
                        <p className="text-xs text-muted-foreground">{formatTime(trade.entry_time)}</p>
                      </div>
                    </div>
                    {trade.pnl_paise != null && (
                      <PnlDisplay paise={trade.pnl_paise} size="sm" />
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="py-8 text-center text-sm text-muted-foreground">
                <ArrowLeftRight className="mx-auto mb-2 h-8 w-8 opacity-30" />
                <p>No trades yet</p>
                <p className="text-xs">Start a session and evaluate your first trade</p>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Loss Patterns */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-base">Loss Patterns</CardTitle>
            <Button variant="ghost" size="sm" onClick={() => navigate('/patterns')}>
              View all
            </Button>
          </CardHeader>
          <CardContent>
            {patterns && patterns.length > 0 ? (
              <div className="space-y-2">
                {patterns.slice(0, 4).map((p) => (
                  <div key={p.group_key} className="rounded-md border border-border px-3 py-2.5">
                    <div className="flex items-center justify-between">
                      <p className="text-sm">{p.description}</p>
                      <span className="ml-2 shrink-0 font-mono text-sm text-loss">
                        {(p.loss_rate * 100).toFixed(0)}%
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full rounded-full bg-muted overflow-hidden">
                      <div
                        className="h-full rounded-full bg-loss transition-all"
                        style={{ width: `${p.loss_rate * 100}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="py-8 text-center text-sm text-muted-foreground">
                <TrendingDown className="mx-auto mb-2 h-8 w-8 opacity-30" />
                <p>No patterns detected yet</p>
                <p className="text-xs">Patterns will appear after enough trades</p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
