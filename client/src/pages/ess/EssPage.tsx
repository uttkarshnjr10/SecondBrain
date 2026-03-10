import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import EssGauge from '@/components/shared/EssGauge';
import { getCurrentEss, computeEss, getEssHistory, checkEssV2Eligibility, trainEssV2Model } from '@/api/ess';
import { useSessionStore } from '@/stores/sessionStore';
import { ESS_COLORS, ESS_LABELS, ESS_RANGES } from '@/lib/constants';
import { formatTime } from '@/lib/utils';
import {
  Activity, RefreshCw, Brain, TrendingUp, BarChart3, Zap,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, ReferenceLine,
} from 'recharts';
import type { EssBreakdown } from '@/types';

const BREAKDOWN_LABELS: Record<keyof EssBreakdown, string> = {
  click_speed: 'Click Speed',
  trade_frequency: 'Trade Frequency',
  loss_recovery: 'Loss Recovery',
  stop_loss_movement: 'SL Movement',
  win_streak_oversize: 'Win Streak Oversize',
  consecutive_loss: 'Consecutive Loss',
};

export default function EssPage() {
  const queryClient = useQueryClient();
  const { session } = useSessionStore();
  const [showHistory, setShowHistory] = useState(false);

  const { data: ess, isLoading } = useQuery({
    queryKey: ['ess', session?.session_id],
    queryFn: () => getCurrentEss(session!.session_id),
    enabled: !!session?.session_id,
    refetchInterval: 15_000,
  });

  const { data: history } = useQuery({
    queryKey: ['ess-history', session?.session_id],
    queryFn: () => getEssHistory(session!.session_id),
    enabled: !!session?.session_id && showHistory,
  });

  const computeMut = useMutation({
    mutationFn: () => computeEss(session!.session_id),
    onSuccess: (data) => {
      queryClient.setQueryData(['ess', session?.session_id], data);
      toast.success('ESS recomputed');
    },
    onError: () => toast.error('Failed to compute ESS'),
  });

  // V2 Section
  const { data: v2Eligibility } = useQuery({
    queryKey: ['ess-v2-eligibility'],
    queryFn: checkEssV2Eligibility,
  });

  const trainMut = useMutation({
    mutationFn: trainEssV2Model,
    onSuccess: () => toast.success('V2 model training initiated'),
    onError: () => toast.error('Failed to start training'),
  });

  const historyChartData = history?.history.map((h) => ({
    time: formatTime(h.computed_at),
    score: h.ess_score,
    label: h.label,
  })) ?? [];

  if (!session) {
    return (
      <div className="space-y-6 animate-fade-in">
        <div>
          <h1 className="text-2xl font-semibold text-foreground flex items-center gap-2">
            <Activity className="h-6 w-6" />
            Emotional State Score
          </h1>
          <p className="text-sm text-muted-foreground">Track your trading psychology in real-time</p>
        </div>
        <Card>
          <CardContent className="flex flex-col items-center py-16">
            <Activity className="h-12 w-12 text-muted-foreground/30 mb-4" />
            <p className="text-sm text-muted-foreground text-center">
              Start a trading session from the Guardian page to view your ESS
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-foreground flex items-center gap-2">
            <Activity className="h-6 w-6" />
            Emotional State Score
          </h1>
          <p className="text-sm text-muted-foreground">Track your trading psychology in real-time</p>
        </div>
        <Button
          variant="outline"
          onClick={() => computeMut.mutate()}
          disabled={computeMut.isPending}
        >
          <RefreshCw className={`h-4 w-4 ${computeMut.isPending ? 'animate-spin' : ''}`} />
          Recompute
        </Button>
      </div>

      {isLoading ? (
        <div className="grid gap-4 md:grid-cols-2">
          <Skeleton className="h-64" />
          <Skeleton className="h-64" />
        </div>
      ) : ess ? (
        <>
          <div className="grid gap-6 lg:grid-cols-3">
            {/* Large Gauge */}
            <Card className="lg:col-span-1">
              <CardContent className="flex flex-col items-center py-8">
                <EssGauge score={ess.ess_score} label={ess.label} size="lg" />
                <p className="text-sm text-muted-foreground mt-4">
                  Computed at {formatTime(ess.computed_at)}
                </p>
              </CardContent>
            </Card>

            {/* Breakdown */}
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <BarChart3 className="h-4 w-4" />
                  Score Breakdown
                </CardTitle>
                <CardDescription>Individual factors contributing to your ESS</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-3">
                  {(Object.keys(ess.breakdown) as Array<keyof EssBreakdown>).map((key) => {
                    const value = ess.breakdown[key];
                    const getColor = (v: number) => {
                      if (v >= 80) return 'var(--profit)';
                      if (v >= 50) return 'var(--warn)';
                      return 'var(--loss)';
                    };

                    return (
                      <div key={key} className="space-y-1">
                        <div className="flex justify-between text-sm">
                          <span className="text-muted-foreground">{BREAKDOWN_LABELS[key]}</span>
                          <span className="font-medium">{value.toFixed(0)}</span>
                        </div>
                        <div className="h-2 rounded-full bg-muted overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-500"
                            style={{
                              width: `${Math.min(value, 100)}%`,
                              backgroundColor: getColor(value),
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </CardContent>
            </Card>
          </div>

          {/* ESS Range Legend */}
          <Card>
            <CardContent className="py-3">
              <div className="flex flex-wrap gap-3 justify-center">
                {ESS_RANGES.map((range) => (
                  <div key={range.label} className="flex items-center gap-1.5 text-xs">
                    <span
                      className="h-3 w-3 rounded-full"
                      style={{ backgroundColor: ESS_COLORS[range.label] }}
                    />
                    <span className="text-muted-foreground">
                      {ESS_LABELS[range.label]} ({range.min}-{range.max})
                    </span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* History Chart */}
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle className="text-base flex items-center gap-2">
                  <TrendingUp className="h-4 w-4" />
                  Session History
                </CardTitle>
                {!showHistory && (
                  <Button variant="outline" size="sm" onClick={() => setShowHistory(true)}>
                    Load History
                  </Button>
                )}
              </div>
            </CardHeader>
            {showHistory && (
              <CardContent>
                {historyChartData.length > 1 ? (
                  <ResponsiveContainer width="100%" height={260}>
                    <LineChart data={historyChartData}>
                      <XAxis dataKey="time" tick={{ fontSize: 11 }} stroke="var(--muted-foreground)" />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} stroke="var(--muted-foreground)" />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: 'var(--card)',
                          border: '1px solid var(--border)',
                          borderRadius: 8,
                          fontSize: 12,
                        }}
                      />
                      <ReferenceLine y={65} stroke="var(--profit)" strokeDasharray="3 3" />
                      <ReferenceLine y={35} stroke="var(--loss)" strokeDasharray="3 3" />
                      <Line
                        type="monotone"
                        dataKey="score"
                        stroke="var(--accent)"
                        strokeWidth={2}
                        dot={{ r: 3 }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                ) : (
                  <p className="text-sm text-muted-foreground text-center py-8">
                    Not enough data points for a chart yet
                  </p>
                )}
              </CardContent>
            )}
          </Card>

          {/* V2 Section */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Brain className="h-4 w-4" />
                ESS v2 — Personalized Model
              </CardTitle>
              <CardDescription>
                Train a personalized ML model based on your trading history for more accurate scoring
              </CardDescription>
            </CardHeader>
            <CardContent>
              {v2Eligibility && typeof v2Eligibility === 'object' && 'eligible' in v2Eligibility ? (
                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <Badge variant={(v2Eligibility as { eligible: boolean }).eligible ? 'profit' : 'secondary'}>
                      {(v2Eligibility as { eligible: boolean }).eligible ? 'Eligible' : 'Not Eligible'}
                    </Badge>
                  </div>
                  {(v2Eligibility as { eligible: boolean }).eligible ? (
                    <Button onClick={() => trainMut.mutate()} disabled={trainMut.isPending}>
                      <Zap className="h-4 w-4" />
                      {trainMut.isPending ? 'Training...' : 'Train V2 Model'}
                    </Button>
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      You need more trade history to train a personalized model.
                    </p>
                  )}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Checking eligibility...
                </p>
              )}
            </CardContent>
          </Card>
        </>
      ) : (
        <Card>
          <CardContent className="flex flex-col items-center py-16">
            <Activity className="h-12 w-12 text-muted-foreground/30 mb-4" />
            <p className="text-sm text-muted-foreground text-center mb-4">
              No ESS data yet. Compute your first score.
            </p>
            <Button onClick={() => computeMut.mutate()} disabled={computeMut.isPending}>
              <Zap className="h-4 w-4" />
              Compute Now
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
