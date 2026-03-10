import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';

import { computeBacktest } from '@/api/backtester';
import { SETUP_TYPES } from '@/lib/constants';
import { percentDisplay } from '@/lib/utils';
import { FlaskConical, BarChart3, AlertTriangle, TrendingUp, TrendingDown, Clock } from 'lucide-react';
import { toast } from 'sonner';
import type { BacktestResult } from '@/types';

const VOLUME_BUCKETS = ['very_low', 'low', 'medium', 'high', 'very_high'] as const;

export default function BacktesterPage() {
  const [instrument, setInstrument] = useState('');
  const [setupType, setSetupType] = useState('breakout');
  const [entryHour, setEntryHour] = useState('10');
  const [volumeBucket, setVolumeBucket] = useState<string>('medium');
  const [result, setResult] = useState<BacktestResult | null>(null);

  const mutation = useMutation({
    mutationFn: () =>
      computeBacktest({
        instrument: instrument.trim().toUpperCase(),
        setup_type: setupType,
        entry_hour: parseInt(entryHour, 10),
        volume_bucket: volumeBucket,
      }),
    onSuccess: (data) => {
      setResult(data);
      toast.success('Backtest complete');
    },
    onError: () => toast.error('Backtest failed'),
  });

  const canSubmit = instrument.trim().length > 0;

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h1 className="text-2xl font-semibold text-foreground flex items-center gap-2">
          <FlaskConical className="h-6 w-6" />
          Backtester
        </h1>
        <p className="text-sm text-muted-foreground">
          Test your setup parameters against historical trade data
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Form */}
        <Card className="lg:col-span-1">
          <CardHeader>
            <CardTitle className="text-base">Parameters</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-col gap-1.5">
              <Label>Instrument</Label>
              <Input
                placeholder="e.g., NIFTY"
                value={instrument}
                onChange={(e) => setInstrument(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label>Setup Type</Label>
              <Select value={setupType} onChange={(e) => setSetupType(e.target.value)}>
                {SETUP_TYPES.map((t) => (
                  <option key={t} value={t}>{t.charAt(0).toUpperCase() + t.slice(1)}</option>
                ))}
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label>Entry Hour (IST)</Label>
              <Select value={entryHour} onChange={(e) => setEntryHour(e.target.value)}>
                {Array.from({ length: 7 }, (_, i) => i + 9).map((h) => (
                  <option key={h} value={h}>{h}:00</option>
                ))}
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label>Volume Bucket</Label>
              <Select value={volumeBucket} onChange={(e) => setVolumeBucket(e.target.value)}>
                {VOLUME_BUCKETS.map((v) => (
                  <option key={v} value={v}>{v.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())}</option>
                ))}
              </Select>
            </div>
            <Button
              className="w-full"
              onClick={() => mutation.mutate()}
              disabled={!canSubmit || mutation.isPending}
            >
              <FlaskConical className="h-4 w-4" />
              {mutation.isPending ? 'Running...' : 'Run Backtest'}
            </Button>
          </CardContent>
        </Card>

        {/* Results */}
        <div className="lg:col-span-2 space-y-4">
          {result ? (
            <>
              {result.low_confidence && (
                <Card className="border-warn/50 bg-warn/5">
                  <CardContent className="py-3 flex items-center gap-2 text-sm text-warn">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    Low confidence — only {result.sample_count} samples found. Results may not be reliable.
                  </CardContent>
                </Card>
              )}

              {/* Stat Grid */}
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <StatCard
                  icon={<BarChart3 className="h-4 w-4" />}
                  label="Win Rate"
                  value={percentDisplay(result.win_rate)}
                  accent={result.win_rate >= 0.5 ? 'profit' : 'loss'}
                />
                <StatCard
                  icon={<TrendingUp className="h-4 w-4" />}
                  label="Avg Win (R)"
                  value={result.avg_win_r.toFixed(2) + 'R'}
                  accent="profit"
                />
                <StatCard
                  icon={<TrendingDown className="h-4 w-4" />}
                  label="Avg Loss (R)"
                  value={result.avg_loss_r.toFixed(2) + 'R'}
                  accent="loss"
                />
                <StatCard
                  icon={<BarChart3 className="h-4 w-4" />}
                  label="Expected Value"
                  value={result.expected_value.toFixed(2) + 'R'}
                  accent={result.expected_value >= 0 ? 'profit' : 'loss'}
                />
                <StatCard
                  icon={<TrendingDown className="h-4 w-4" />}
                  label="Max Consec. Losses"
                  value={String(result.max_consecutive_losses)}
                  accent="default"
                />
                <StatCard
                  icon={<BarChart3 className="h-4 w-4" />}
                  label="Sample Count"
                  value={String(result.sample_count)}
                  accent="default"
                />
              </div>

              {/* Time Analysis */}
              <Card>
                <CardHeader>
                  <CardTitle className="text-base flex items-center gap-2">
                    <Clock className="h-4 w-4" />
                    Time Analysis
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="rounded-lg border border-profit/20 bg-profit/5 p-3">
                      <p className="text-xs text-muted-foreground mb-1">Best Time Bucket</p>
                      <p className="font-medium text-profit">{result.best_time_bucket}</p>
                    </div>
                    <div className="rounded-lg border border-loss/20 bg-loss/5 p-3">
                      <p className="text-xs text-muted-foreground mb-1">Worst Time Bucket</p>
                      <p className="font-medium text-loss">{result.worst_time_bucket}</p>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* Day Performance */}
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Performance by Day</CardTitle>
                  <CardDescription>Expected value (R) by day of week</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="space-y-2">
                    {Object.entries(result.performance_by_day).map(([day, ev]) => {
                      const maxAbs = Math.max(
                        ...Object.values(result.performance_by_day).map(Math.abs),
                        0.01,
                      );
                      const pct = Math.min((Math.abs(ev) / maxAbs) * 100, 100);
                      const isPositive = ev >= 0;

                      return (
                        <div key={day} className="flex items-center gap-3 text-sm">
                          <span className="w-12 text-muted-foreground font-medium">{day}</span>
                          <div className="flex-1 h-5 rounded bg-muted/50 relative overflow-hidden">
                            <div
                              className={`h-full rounded ${isPositive ? 'bg-profit/30' : 'bg-loss/30'}`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className={`w-16 text-right font-mono text-xs ${isPositive ? 'text-profit' : 'text-loss'}`}>
                            {isPositive ? '+' : ''}{ev.toFixed(2)}R
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </CardContent>
              </Card>
            </>
          ) : (
            <Card>
              <CardContent className="flex flex-col items-center justify-center py-20">
                <FlaskConical className="h-12 w-12 text-muted-foreground/30 mb-4" />
                <p className="text-sm text-muted-foreground text-center">
                  Configure parameters and run a backtest to see results
                </p>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

function StatCard({
  icon,
  label,
  value,
  accent,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  accent: 'profit' | 'loss' | 'default';
}) {
  return (
    <Card>
      <CardContent className="py-3">
        <div className="flex items-center gap-2 text-xs text-muted-foreground mb-1">
          {icon}
          {label}
        </div>
        <p
          className={`text-xl font-semibold ${
            accent === 'profit' ? 'text-profit' : accent === 'loss' ? 'text-loss' : 'text-foreground'
          }`}
        >
          {value}
        </p>
      </CardContent>
    </Card>
  );
}
