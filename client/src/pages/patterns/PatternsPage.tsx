import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { getPatterns, forceDetect } from '@/api/patterns';
import { TrendingDown, RefreshCw, BarChart3 } from 'lucide-react';
import { toast } from 'sonner';

const GROUP_TYPE_LABELS: Record<string, string> = {
  time_of_day: 'Time of Day',
  day_of_week: 'Day of Week',
  ess_range: 'ESS Range',
  setup_type: 'Setup Type',
};

export default function PatternsPage() {
  const queryClient = useQueryClient();

  const { data: patterns, isLoading } = useQuery({
    queryKey: ['patterns'],
    queryFn: getPatterns,
  });

  const detectMut = useMutation({
    mutationFn: forceDetect,
    onSuccess: (data) => {
      queryClient.setQueryData(['patterns'], data);
      toast.success(`Detected ${data.length} pattern(s)`);
    },
    onError: () => toast.error('Detection failed'),
  });

  // Sort by loss_rate descending
  const sorted = patterns ? [...patterns].sort((a, b) => b.loss_rate - a.loss_rate) : [];

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-foreground flex items-center gap-2">
            <TrendingDown className="h-6 w-6" />
            Loss Patterns
          </h1>
          <p className="text-sm text-muted-foreground">
            AI-detected recurring loss patterns in your trading history
          </p>
        </div>
        <Button
          variant="outline"
          onClick={() => detectMut.mutate()}
          disabled={detectMut.isPending}
        >
          <RefreshCw className={`h-4 w-4 ${detectMut.isPending ? 'animate-spin' : ''}`} />
          {detectMut.isPending ? 'Detecting...' : 'Force Detect'}
        </Button>
      </div>

      {isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-40" />
          ))}
        </div>
      ) : !sorted.length ? (
        <Card>
          <CardContent className="flex flex-col items-center py-16">
            <BarChart3 className="h-12 w-12 text-muted-foreground/30 mb-4" />
            <p className="text-sm text-muted-foreground text-center mb-4">
              No patterns detected yet. Build up trade history for the AI to find patterns.
            </p>
            <Button variant="outline" onClick={() => detectMut.mutate()} disabled={detectMut.isPending}>
              <RefreshCw className="h-4 w-4" />
              Run Detection
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {sorted.map((pattern) => {
            const lossPercent = Math.round(pattern.loss_rate * 100);
            const severity =
              lossPercent >= 70 ? 'destructive' :
              lossPercent >= 50 ? 'warn' :
              'secondary';

            return (
              <Card key={pattern.group_key} className="relative overflow-hidden">
                {/* Severity indicator bar */}
                <div
                  className="absolute top-0 left-0 right-0 h-1"
                  style={{
                    backgroundColor:
                      lossPercent >= 70 ? 'var(--loss)' :
                      lossPercent >= 50 ? 'var(--warn)' :
                      'var(--muted-foreground)',
                    opacity: 0.5,
                  }}
                />
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between">
                    <Badge variant="secondary" className="text-[10px]">
                      {GROUP_TYPE_LABELS[pattern.group_type] || pattern.group_type}
                    </Badge>
                    <Badge variant={severity as 'destructive' | 'warn' | 'secondary'} className="text-[10px]">
                      {lossPercent}% loss rate
                    </Badge>
                  </div>
                  <CardTitle className="text-base mt-1">{pattern.group_value}</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-sm text-muted-foreground mb-3">
                    {pattern.description}
                  </p>
                  <div className="space-y-2">
                    <div className="flex justify-between text-xs text-muted-foreground">
                      <span>Loss Rate</span>
                      <span>{lossPercent}%</span>
                    </div>
                    <div className="h-2 rounded-full bg-muted overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${lossPercent}%`,
                          backgroundColor:
                            lossPercent >= 70 ? 'var(--loss)' :
                            lossPercent >= 50 ? 'var(--warn)' :
                            'var(--muted-foreground)',
                        }}
                      />
                    </div>
                    <p className="text-xs text-muted-foreground text-right">
                      {pattern.sample_count} trades analyzed
                    </p>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
