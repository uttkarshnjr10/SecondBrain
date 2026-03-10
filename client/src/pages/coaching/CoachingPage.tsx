import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { getSessionCoaching, acknowledgeCoaching, getCoachingEffectiveness } from '@/api/coaching';
import { useSessionStore } from '@/stores/sessionStore';
import { formatTime } from '@/lib/utils';
import {
  MessageCircle, Check, X, SkipForward, AlertTriangle, Zap,
  TrendingDown, Clock, Flame, Heart, Trophy,
} from 'lucide-react';
import { toast } from 'sonner';
import type { CoachingTrigger, CoachingAction } from '@/types';

const TRIGGER_CONFIG: Record<CoachingTrigger, { icon: React.ReactNode; color: string }> = {
  EARLY_EXIT_WARNING:             { icon: <Clock className="h-4 w-4" />,        color: 'var(--warn)' },
  LATE_ENTRY_WARNING:             { icon: <Clock className="h-4 w-4" />,        color: 'var(--warn)' },
  STOP_LOSS_MODIFICATION_WARNING: { icon: <AlertTriangle className="h-4 w-4" />,color: 'var(--loss)' },
  FREQUENCY_SPIKE_WARNING:        { icon: <Zap className="h-4 w-4" />,          color: 'var(--warn)' },
  POST_LOSS_RUSH_WARNING:         { icon: <Flame className="h-4 w-4" />,        color: 'var(--loss)' },
  ESS_DROP_WARNING:               { icon: <TrendingDown className="h-4 w-4" />, color: 'var(--loss)' },
  PERSONAL_BEST_ACHIEVED:         { icon: <Trophy className="h-4 w-4" />,       color: 'var(--profit)' },
};

export default function CoachingPage() {
  const queryClient = useQueryClient();
  const { session } = useSessionStore();

  const { data: messages, isLoading } = useQuery({
    queryKey: ['coaching', session?.session_id],
    queryFn: () => getSessionCoaching(session!.session_id),
    enabled: !!session?.session_id,
    refetchInterval: 10_000,
  });

  const { data: effectiveness } = useQuery({
    queryKey: ['coaching-effectiveness'],
    queryFn: getCoachingEffectiveness,
  });

  const ackMut = useMutation({
    mutationFn: ({ id, action }: { id: string; action: CoachingAction }) =>
      acknowledgeCoaching(id, action),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['coaching'] });
      toast.success('Response recorded');
    },
    onError: () => toast.error('Failed to acknowledge'),
  });

  const pending = messages?.filter((m) => !m.acknowledged_at) ?? [];
  const acknowledged = messages?.filter((m) => m.acknowledged_at) ?? [];

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h1 className="text-2xl font-semibold text-foreground flex items-center gap-2">
          <MessageCircle className="h-6 w-6" />
          Coaching
        </h1>
        <p className="text-sm text-muted-foreground">
          Real-time behavioral nudges to keep you disciplined during your session
        </p>
      </div>

      {!session ? (
        <Card>
          <CardContent className="flex flex-col items-center py-16">
            <MessageCircle className="h-12 w-12 text-muted-foreground/30 mb-4" />
            <p className="text-sm text-muted-foreground text-center">
              Start a trading session from the Guardian page to receive coaching messages
            </p>
          </CardContent>
        </Card>
      ) : isLoading ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
      ) : (
        <>
          {/* Effectiveness summary */}
          {effectiveness && typeof effectiveness === 'object' && (
            <Card>
              <CardContent className="py-3">
                <div className="flex items-center gap-2 text-sm">
                  <Heart className="h-4 w-4 text-profit" />
                  <span className="text-muted-foreground">Coaching effectiveness data available</span>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Pending messages */}
          {pending.length > 0 && (
            <div className="space-y-3">
              <h2 className="text-sm font-medium text-muted-foreground uppercase tracking-wider">
                Needs Your Response ({pending.length})
              </h2>
              {pending.map((msg) => {
                const config = TRIGGER_CONFIG[msg.trigger_type];
                return (
                  <Card key={msg.id} className="border-l-2" style={{ borderLeftColor: config.color }}>
                    <CardContent className="py-4">
                      <div className="flex items-start gap-3">
                        <div
                          className="mt-0.5 shrink-0 rounded-full p-2"
                          style={{ backgroundColor: config.color + '20', color: config.color }}
                        >
                          {config.icon}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-1">
                            <Badge variant="secondary" className="text-[10px]">
                              {msg.trigger_type.replace(/_/g, ' ')}
                            </Badge>
                            <span className="text-xs text-muted-foreground">
                              {formatTime(msg.shown_at)}
                            </span>
                          </div>
                          <p className="text-sm text-foreground">{msg.message}</p>
                          <div className="flex gap-2 mt-3">
                            <Button
                              size="sm"
                              variant="outline"
                              className="text-profit border-profit/30 hover:bg-profit/10"
                              onClick={() => ackMut.mutate({ id: msg.id, action: 'heeded' })}
                              disabled={ackMut.isPending}
                            >
                              <Check className="h-3.5 w-3.5" />
                              Heeded
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              className="text-loss border-loss/30 hover:bg-loss/10"
                              onClick={() => ackMut.mutate({ id: msg.id, action: 'overridden' })}
                              disabled={ackMut.isPending}
                            >
                              <X className="h-3.5 w-3.5" />
                              Override
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => ackMut.mutate({ id: msg.id, action: 'ignored' })}
                              disabled={ackMut.isPending}
                            >
                              <SkipForward className="h-3.5 w-3.5" />
                              Ignore
                            </Button>
                          </div>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}

          {/* Acknowledged messages */}
          {acknowledged.length > 0 && (
            <div className="space-y-3">
              <h2 className="text-sm font-medium text-muted-foreground uppercase tracking-wider">
                Previous ({acknowledged.length})
              </h2>
              {acknowledged.map((msg) => {
                const config = TRIGGER_CONFIG[msg.trigger_type];
                const actionLabel =
                  msg.action_taken === 'heeded' ? 'Heeded' :
                  msg.action_taken === 'overridden' ? 'Overridden' : 'Ignored';
                const actionColor =
                  msg.action_taken === 'heeded' ? 'profit' :
                  msg.action_taken === 'overridden' ? 'loss' : 'secondary';

                return (
                  <Card key={msg.id} className="opacity-70">
                    <CardContent className="py-3">
                      <div className="flex items-start gap-3">
                        <div
                          className="mt-0.5 shrink-0 rounded-full p-1.5"
                          style={{ backgroundColor: config.color + '15', color: config.color }}
                        >
                          {config.icon}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-0.5">
                            <span className="text-xs text-muted-foreground">
                              {msg.trigger_type.replace(/_/g, ' ')}
                            </span>
                            <Badge variant={actionColor as 'profit' | 'loss' | 'secondary'} className="text-[10px]">
                              {actionLabel}
                            </Badge>
                          </div>
                          <p className="text-sm text-muted-foreground">{msg.message}</p>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}

          {messages?.length === 0 && (
            <Card>
              <CardContent className="flex flex-col items-center py-16">
                <MessageCircle className="h-12 w-12 text-muted-foreground/30 mb-4" />
                <p className="text-sm text-muted-foreground text-center">
                  No coaching messages yet this session. They'll appear here when triggered.
                </p>
              </CardContent>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
