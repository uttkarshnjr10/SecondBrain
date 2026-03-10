import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import RulesPreview from '@/components/shared/RulesPreview';
import { listStrategies, activateStrategy } from '@/api/strategies';
import { formatDate } from '@/lib/utils';
import { Plus, Brain, ChevronDown, ChevronUp, Zap } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

export default function StrategiesPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const { data: strategies, isLoading } = useQuery({
    queryKey: ['strategies'],
    queryFn: () => listStrategies(true),
  });

  const activateMut = useMutation({
    mutationFn: activateStrategy,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['strategies'] });
      toast.success('Strategy activated');
    },
    onError: () => toast.error('Failed to activate strategy'),
  });

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">Strategies</h1>
          <p className="text-sm text-muted-foreground">Manage your trading strategies</p>
        </div>
        <Button onClick={() => navigate('/strategies/new')}>
          <Plus className="h-4 w-4" />
          New Strategy
        </Button>
      </div>

      {isLoading ? (
        <div className="space-y-4">
          {[...Array(3)].map((_, i) => <Skeleton key={i} className="h-24 w-full" />)}
        </div>
      ) : strategies && strategies.length > 0 ? (
        <div className="space-y-3">
          {strategies.map((s) => (
            <Card key={s.id} className="overflow-hidden">
              <div
                className="flex items-center justify-between p-5 cursor-pointer hover:bg-accent/30 transition-colors"
                onClick={() => setExpandedId(expandedId === s.id ? null : s.id)}
              >
                <div className="flex items-center gap-3">
                  <div className={`flex h-10 w-10 items-center justify-center rounded-lg ${s.is_active ? 'bg-profit/10' : 'bg-muted'}`}>
                    <Brain className={`h-5 w-5 ${s.is_active ? 'text-profit' : 'text-muted-foreground'}`} />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="font-medium text-foreground">{s.name}</p>
                      {s.is_active && <Badge variant="profit">Active</Badge>}
                      {s.is_locked && <Badge variant="warn">Locked</Badge>}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      v{s.version} &middot; Created {formatDate(s.created_at)}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {!s.is_active && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={(e) => { e.stopPropagation(); activateMut.mutate(s.id); }}
                      disabled={activateMut.isPending}
                    >
                      <Zap className="h-3 w-3" />
                      Activate
                    </Button>
                  )}
                  {expandedId === s.id ? <ChevronUp className="h-4 w-4 text-muted-foreground" /> : <ChevronDown className="h-4 w-4 text-muted-foreground" />}
                </div>
              </div>
              {expandedId === s.id && (
                <CardContent className="border-t border-border animate-fade-in pt-5">
                  <RulesPreview rules={s.rules_json} />
                  {s.raw_text && (
                    <div className="mt-4 rounded-md bg-muted/50 p-3">
                      <p className="text-xs font-medium text-muted-foreground mb-1">Original Text</p>
                      <p className="text-sm text-foreground whitespace-pre-wrap">{s.raw_text}</p>
                    </div>
                  )}
                </CardContent>
              )}
            </Card>
          ))}
        </div>
      ) : (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-16">
            <Brain className="h-12 w-12 text-muted-foreground/30 mb-4" />
            <p className="text-lg font-medium text-foreground mb-1">No strategies yet</p>
            <p className="text-sm text-muted-foreground mb-4">
              Create your first strategy using plain English trading rules
            </p>
            <Button onClick={() => navigate('/strategies/new')}>
              <Plus className="h-4 w-4" />
              Create Strategy
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
