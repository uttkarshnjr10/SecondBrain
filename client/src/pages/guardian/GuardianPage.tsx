import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import VerdictBadge from '@/components/shared/VerdictBadge';
import CheckResultCard from '@/components/shared/CheckResultCard';
import PnlDisplay from '@/components/shared/PnlDisplay';
import { evaluateTrade, getSession, startSession, endSession } from '@/api/guardian';
import { useSessionStore } from '@/stores/sessionStore';
import { rupToPaise, formatINR, formatTime } from '@/lib/utils';
import { SETUP_TYPES, DIRECTION_OPTIONS } from '@/lib/constants';
import {
  Shield, Play, Square, Zap, Clock, ArrowLeftRight, TrendingDown,
} from 'lucide-react';
import { toast } from 'sonner';
import type { GuardianDecision, EvaluateRequest, InstrumentType } from '@/types';

export default function GuardianPage() {
  const queryClient = useQueryClient();
  const { session, setSession, clearSession, isActive } = useSessionStore();

  const [decision, setDecision] = useState<GuardianDecision | null>(null);

  // Form state — all prices in ₹ for user input
  const [instrument, setInstrument] = useState('');
  const [direction, setDirection] = useState<'long' | 'short'>('long');
  const [entryPrice, setEntryPrice] = useState('');
  const [stopLoss, setStopLoss] = useState('');
  const [target, setTarget] = useState('');
  const [quantity, setQuantity] = useState('');
  const [setupType, setSetupType] = useState('breakout');
  const [instrumentType, setInstrumentType] = useState<InstrumentType>('equity');

  // Options fields
  const [ivRank, setIvRank] = useState('');
  const [daysToExpiry, setDaysToExpiry] = useState('');
  const [delta, setDelta] = useState('');
  const [theta, setTheta] = useState('');
  const [premiumPaid, setPremiumPaid] = useState('');

  // Fetch session on mount
  const sessionQuery = useQuery({
    queryKey: ['guardian-session'],
    queryFn: getSession,
    retry: false,
    refetchInterval: isActive ? 15_000 : false,
  });

  // Sync session store with query
  if (sessionQuery.data && !session) {
    setSession(sessionQuery.data);
  }

  const startMut = useMutation({
    mutationFn: startSession,
    onSuccess: (data) => {
      toast.success('Session started');
      queryClient.invalidateQueries({ queryKey: ['guardian-session'] });
      setSession({
        session_id: data.session_id,
        trades_today: 0,
        running_pnl_paise: 0,
        consecutive_losses: 0,
        last_trade_time: null,
        session_start_time: new Date().toISOString(),
      });
    },
    onError: () => toast.error('Failed to start session'),
  });

  const endMut = useMutation({
    mutationFn: endSession,
    onSuccess: () => {
      toast.success('Session ended');
      clearSession();
      setDecision(null);
      queryClient.invalidateQueries({ queryKey: ['guardian-session'] });
    },
    onError: () => toast.error('Failed to end session'),
  });

  const evalMut = useMutation({
    mutationFn: (req: EvaluateRequest) => evaluateTrade(req),
    onSuccess: (data) => {
      setDecision(data);
      queryClient.invalidateQueries({ queryKey: ['guardian-session'] });
    },
    onError: () => toast.error('Evaluation failed'),
  });

  function handleEvaluate() {
    const req: EvaluateRequest = {
      instrument: instrument.trim().toUpperCase(),
      direction,
      entry_price: rupToPaise(parseFloat(entryPrice)),
      stop_loss_price: rupToPaise(parseFloat(stopLoss)),
      target_price: rupToPaise(parseFloat(target)),
      quantity: parseInt(quantity, 10),
      setup_type: setupType as EvaluateRequest['setup_type'],
      instrument_type: instrumentType,
    };

    if (instrumentType === 'option' && ivRank) {
      req.options_context = {
        iv_rank: parseFloat(ivRank),
        days_to_expiry: parseInt(daysToExpiry, 10) || 0,
        delta: parseFloat(delta) || 0,
        theta: parseFloat(theta) || 0,
        premium_paid_paise: rupToPaise(parseFloat(premiumPaid) || 0),
      };
    }

    evalMut.mutate(req);
  }

  const canEvalue = instrument.trim() && entryPrice && stopLoss && target && quantity;

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-foreground flex items-center gap-2">
            <Shield className="h-6 w-6" />
            Guardian
          </h1>
          <p className="text-sm text-muted-foreground">
            Real-time trade evaluation against your active strategy rules
          </p>
        </div>

        {/* Session Control */}
        <div className="flex items-center gap-3">
          {isActive ? (
            <>
              <Badge variant="profit" className="flex items-center gap-1.5 px-3 py-1">
                <span className="h-2 w-2 rounded-full bg-profit animate-pulse-dot" />
                Session Live
              </Badge>
              <Button variant="destructive" size="sm" onClick={() => endMut.mutate()} disabled={endMut.isPending}>
                <Square className="h-4 w-4" />
                End Session
              </Button>
            </>
          ) : (
            <Button onClick={() => startMut.mutate()} disabled={startMut.isPending}>
              <Play className="h-4 w-4" />
              {startMut.isPending ? 'Starting...' : 'Start Session'}
            </Button>
          )}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Session Context Sidebar */}
        <div className="lg:col-span-1 space-y-4 order-2 lg:order-1">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Session Context</CardTitle>
            </CardHeader>
            <CardContent>
              {sessionQuery.isLoading ? (
                <div className="space-y-3">
                  {Array.from({ length: 4 }).map((_, i) => (
                    <Skeleton key={i} className="h-5 w-full" />
                  ))}
                </div>
              ) : session ? (
                <div className="space-y-3 text-sm">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5" /> Started
                    </span>
                    <span className="font-medium">{formatTime(session.session_start_time)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground flex items-center gap-1.5">
                      <ArrowLeftRight className="h-3.5 w-3.5" /> Trades Today
                    </span>
                    <span className="font-medium">{session.trades_today}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Running P&L</span>
                    <PnlDisplay paise={session.running_pnl_paise} />
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground flex items-center gap-1.5">
                      <TrendingDown className="h-3.5 w-3.5" /> Consec. Losses
                    </span>
                    <span className="font-medium">{session.consecutive_losses}</span>
                  </div>
                  {session.last_trade_time && (
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Last Trade</span>
                      <span className="font-medium">{formatTime(session.last_trade_time)}</span>
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground text-center py-4">
                  No active session. Start one to evaluate trades.
                </p>
              )}
            </CardContent>
          </Card>

          {/* Verdict Display */}
          {decision && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Verdict</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <VerdictBadge verdict={decision.verdict} size="lg" />
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">Risk Score</span>
                  <span className="font-medium">{decision.risk_score}/100</span>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">Eval Time</span>
                  <span className="font-mono text-xs">{decision.evaluation_time_ms}ms</span>
                </div>
                {decision.blocking_check && (
                  <div className="text-sm">
                    <span className="text-muted-foreground">Blocked by: </span>
                    <Badge variant="destructive" className="text-[10px]">
                      {decision.blocking_check.replace(/_/g, ' ')}
                    </Badge>
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </div>

        {/* Evaluation Form + Checks */}
        <div className="lg:col-span-2 space-y-4 order-1 lg:order-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Zap className="h-4 w-4" />
                Evaluate Trade
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <Label>Instrument</Label>
                  <Input
                    placeholder="e.g., NIFTY24JANFUT"
                    value={instrument}
                    onChange={(e) => setInstrument(e.target.value)}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label>Direction</Label>
                  <Select value={direction} onChange={(e) => setDirection(e.target.value as 'long' | 'short')}>
                    {DIRECTION_OPTIONS.map((d) => (
                      <option key={d} value={d}>{d.charAt(0).toUpperCase() + d.slice(1)}</option>
                    ))}
                  </Select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label>Entry Price (₹)</Label>
                  <Input type="number" step="0.05" value={entryPrice} onChange={(e) => setEntryPrice(e.target.value)} />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label>Stop Loss (₹)</Label>
                  <Input type="number" step="0.05" value={stopLoss} onChange={(e) => setStopLoss(e.target.value)} />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label>Target (₹)</Label>
                  <Input type="number" step="0.05" value={target} onChange={(e) => setTarget(e.target.value)} />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label>Quantity</Label>
                  <Input type="number" step="1" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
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
                  <Label>Instrument Type</Label>
                  <Select value={instrumentType} onChange={(e) => setInstrumentType(e.target.value as InstrumentType)}>
                    <option value="equity">Equity</option>
                    <option value="option">Option</option>
                  </Select>
                </div>
              </div>

              {/* Options context fields */}
              {instrumentType === 'option' && (
                <div className="mt-4 pt-4 border-t border-border">
                  <p className="text-xs font-medium text-muted-foreground mb-3 uppercase tracking-wider">
                    Options Context
                  </p>
                  <div className="grid gap-4 sm:grid-cols-3">
                    <div className="flex flex-col gap-1.5">
                      <Label>IV Rank</Label>
                      <Input type="number" step="0.1" value={ivRank} onChange={(e) => setIvRank(e.target.value)} placeholder="0-100" />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <Label>Days to Expiry</Label>
                      <Input type="number" step="1" value={daysToExpiry} onChange={(e) => setDaysToExpiry(e.target.value)} />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <Label>Delta</Label>
                      <Input type="number" step="0.01" value={delta} onChange={(e) => setDelta(e.target.value)} />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <Label>Theta</Label>
                      <Input type="number" step="0.01" value={theta} onChange={(e) => setTheta(e.target.value)} />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <Label>Premium Paid (₹)</Label>
                      <Input type="number" step="0.05" value={premiumPaid} onChange={(e) => setPremiumPaid(e.target.value)} />
                    </div>
                  </div>
                </div>
              )}

              <div className="mt-5">
                <Button
                  onClick={handleEvaluate}
                  disabled={!canEvalue || !isActive || evalMut.isPending}
                  className="w-full sm:w-auto"
                >
                  <Shield className="h-4 w-4" />
                  {evalMut.isPending ? 'Evaluating...' : 'Evaluate Trade'}
                </Button>
                {!isActive && (
                  <p className="text-xs text-muted-foreground mt-2">Start a session first to evaluate trades</p>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Check Results */}
          {decision && (
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle className="text-base">
                    Rule Checks ({decision.checks.filter((c) => c.passed).length}/{decision.checks.length} passed)
                  </CardTitle>
                  <span className="text-xs text-muted-foreground">
                    {formatINR(0).replace('₹0.00', '')}evaluated at {new Date(decision.evaluated_at).toLocaleTimeString('en-IN')}
                  </span>
                </div>
              </CardHeader>
              <CardContent>
                <div className="space-y-2">
                  {decision.checks
                    .sort((a, b) => (a.passed === b.passed ? 0 : a.passed ? 1 : -1))
                    .map((check) => (
                      <CheckResultCard key={check.check_type} check={check} />
                    ))}
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
