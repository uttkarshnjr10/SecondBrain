import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';

import { getPreferences, updatePreferences } from '@/api/notifications';
import { getSubscription, subscribe, cancelSubscription } from '@/api/billing';
import {
  getBrokerStatus,
  getAvailableBrokers,
  getZerodhaAuthUrl,
  getUpstoxAuthUrl,
  connectAngelOne,
  disconnectBroker,
} from '@/api/broker';
import { useAuthStore } from '@/stores/authStore';
import { useSessionStore } from '@/stores/sessionStore';
import { Settings, User, Bell, CreditCard, Crown, AlertTriangle, Link2, Unlink, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { useSearchParams } from 'react-router-dom';
import { Skeleton } from '@/components/ui/skeleton';
import type { AxiosError } from 'axios';
import type { NotificationPreferences, BillingPlan, BillingProvider, BrokerType, ApiError } from '@/types';

export default function SettingsPage() {
  const [tab, setTab] = useState('profile');
  const [searchParams] = useSearchParams();

  // Handle broker OAuth callback redirects
  useEffect(() => {
    const brokerParam = searchParams.get('broker');
    if (brokerParam === 'connected') {
      setTab('broker');
      toast.success('Broker connected successfully');
    } else if (brokerParam === 'error') {
      setTab('broker');
      toast.error('Broker connection failed. Please try again.');
    }
  }, [searchParams]);

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h1 className="text-2xl font-semibold text-foreground flex items-center gap-2">
          <Settings className="h-6 w-6" />
          Settings
        </h1>
        <p className="text-sm text-muted-foreground">Manage your account, notifications, and subscription</p>
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="profile">
            <User className="h-3.5 w-3.5 mr-1.5" />
            Profile
          </TabsTrigger>
          <TabsTrigger value="broker">
            <Link2 className="h-3.5 w-3.5 mr-1.5" />
            Broker
          </TabsTrigger>
          <TabsTrigger value="notifications">
            <Bell className="h-3.5 w-3.5 mr-1.5" />
            Notifications
          </TabsTrigger>
          <TabsTrigger value="billing">
            <CreditCard className="h-3.5 w-3.5 mr-1.5" />
            Billing
          </TabsTrigger>
        </TabsList>

        <TabsContent value="profile">
          <ProfileSection />
        </TabsContent>
        <TabsContent value="broker">
          <BrokerSection />
        </TabsContent>
        <TabsContent value="notifications">
          <NotificationsSection />
        </TabsContent>
        <TabsContent value="billing">
          <BillingSection />
        </TabsContent>
      </Tabs>
    </div>
  );
}

// ─── Profile ───
function ProfileSection() {
  const { user } = useAuthStore();

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Profile Information</CardTitle>
        <CardDescription>Your account details</CardDescription>
      </CardHeader>
      <CardContent>
        {user ? (
          <dl className="space-y-4 text-sm">
            <Row label="Email" value={user.email} />
            <Row label="Plan" value={<Badge variant={user.plan === 'free' ? 'secondary' : 'default'}>{user.plan.toUpperCase()}</Badge>} />
            <Row label="Timezone" value={user.timezone} />
            <Row label="Broker Connected" value={user.broker_connected ? 'Yes' : 'No'} />
            <Row label="Member Since" value={new Date(user.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' })} />
          </dl>
        ) : (
          <p className="text-sm text-muted-foreground">Loading profile...</p>
        )}
      </CardContent>
    </Card>
  );
}

// ─── Notifications ───
function NotificationsSection() {
  const queryClient = useQueryClient();

  const { data: prefs, isLoading } = useQuery({
    queryKey: ['notification-prefs'],
    queryFn: getPreferences,
  });

  const mutation = useMutation({
    mutationFn: (update: Partial<NotificationPreferences>) => updatePreferences(update),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notification-prefs'] });
      toast.success('Preferences updated');
    },
    onError: () => toast.error('Failed to update preferences'),
  });

  function toggle(key: keyof NotificationPreferences) {
    if (!prefs) return;
    mutation.mutate({ [key]: !prefs[key] });
  }

  const items: Array<{ key: keyof NotificationPreferences; label: string; description: string }> = [
    { key: 'ess_danger_push', label: 'ESS Danger Push', description: 'Get notified when your ESS drops to danger zone' },
    { key: 'daily_report_push', label: 'Daily Report Push', description: 'Push notification when your daily report is ready' },
    { key: 'guardian_block_push', label: 'Guardian Block Push', description: 'Alert when Guardian blocks a trade' },
    { key: 'daily_report_email', label: 'Daily Report Email', description: 'Receive your daily report via email' },
  ];

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Notification Preferences</CardTitle>
        <CardDescription>Choose which notifications you want to receive</CardDescription>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <p className="text-sm text-muted-foreground">Loading preferences...</p>
        ) : prefs ? (
          <div className="space-y-5">
            {items.map((item) => (
              <div key={item.key} className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-foreground">{item.label}</p>
                  <p className="text-xs text-muted-foreground">{item.description}</p>
                </div>
                <Switch
                  checked={prefs[item.key]}
                  onCheckedChange={() => toggle(item.key)}
                />
              </div>
            ))}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

// ─── Billing ───
function BillingSection() {
  const queryClient = useQueryClient();
  const [cancelReason, setCancelReason] = useState('');
  const [showCancel, setShowCancel] = useState(false);

  const { data: subData, isLoading } = useQuery({
    queryKey: ['subscription'],
    queryFn: getSubscription,
  });

  const subscribeMut = useMutation({
    mutationFn: ({ plan, provider }: { plan: BillingPlan; provider: BillingProvider }) =>
      subscribe(plan, provider),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['subscription'] });
      toast.success('Subscription initiated');
    },
    onError: () => toast.error('Failed to subscribe'),
  });

  const cancelMut = useMutation({
    mutationFn: () => cancelSubscription(cancelReason || undefined),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['subscription'] });
      setShowCancel(false);
      toast.success('Subscription cancelled');
    },
    onError: () => toast.error('Failed to cancel'),
  });

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <Crown className="h-4 w-4" />
            Subscription
          </CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <p className="text-sm text-muted-foreground">Loading billing info...</p>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <span className="text-sm text-muted-foreground">Current Plan:</span>
                <Badge variant={subData?.plan === 'free' ? 'secondary' : 'default'} className="text-sm">
                  {(subData?.plan ?? 'free').toUpperCase()}
                </Badge>
              </div>

              {subData?.plan === 'free' && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <Card className="border-accent/30">
                    <CardContent className="py-4">
                      <h3 className="font-semibold mb-1">Pro</h3>
                      <p className="text-xs text-muted-foreground mb-3">
                        Unlimited strategies, backtesting, coaching, and more
                      </p>
                      <Button
                        size="sm"
                        onClick={() => subscribeMut.mutate({ plan: 'pro', provider: 'razorpay' })}
                        disabled={subscribeMut.isPending}
                      >
                        Upgrade to Pro
                      </Button>
                    </CardContent>
                  </Card>
                  <Card className="border-accent/30">
                    <CardContent className="py-4">
                      <h3 className="font-semibold mb-1">Team</h3>
                      <p className="text-xs text-muted-foreground mb-3">
                        Everything in Pro, plus team management and dashboards
                      </p>
                      <Button
                        size="sm"
                        onClick={() => subscribeMut.mutate({ plan: 'team', provider: 'razorpay' })}
                        disabled={subscribeMut.isPending}
                      >
                        Upgrade to Team
                      </Button>
                    </CardContent>
                  </Card>
                </div>
              )}

              {subData?.plan !== 'free' && !showCancel && (
                <Button variant="outline" size="sm" onClick={() => setShowCancel(true)}>
                  Cancel Subscription
                </Button>
              )}

              {showCancel && (
                <Card className="border-loss/30 bg-loss/5">
                  <CardContent className="py-4 space-y-3">
                    <div className="flex items-center gap-2 text-sm text-loss">
                      <AlertTriangle className="h-4 w-4" />
                      Are you sure? You'll lose access to premium features.
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <Label>Reason (optional)</Label>
                      <Input
                        value={cancelReason}
                        onChange={(e) => setCancelReason(e.target.value)}
                        placeholder="Help us improve..."
                      />
                    </div>
                    <div className="flex gap-2">
                      <Button
                        variant="destructive"
                        size="sm"
                        onClick={() => cancelMut.mutate()}
                        disabled={cancelMut.isPending}
                      >
                        {cancelMut.isPending ? 'Cancelling...' : 'Confirm Cancel'}
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => setShowCancel(false)}>
                        Keep Subscription
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

// ─── Broker ───
const BROKER_INFO: Record<BrokerType, {
  name: string;
  description: string;
  flow: 'oauth' | 'direct';
  envHint: string;
}> = {
  zerodha: {
    name: 'Zerodha',
    description: 'Kite Connect API — OAuth login',
    flow: 'oauth',
    envHint: 'ZERODHA_API_KEY & ZERODHA_API_SECRET',
  },
  upstox: {
    name: 'Upstox',
    description: 'Upstox v2 API — OAuth login',
    flow: 'oauth',
    envHint: 'UPSTOX_API_KEY, UPSTOX_API_SECRET & UPSTOX_REDIRECT_URI',
  },
  angel_one: {
    name: 'Angel One',
    description: 'SmartAPI — Client code + TOTP',
    flow: 'direct',
    envHint: 'ANGEL_ONE_API_KEY',
  },
};

function BrokerSection() {
  const queryClient = useQueryClient();
  const { isActive } = useSessionStore();
  const [angelDialog, setAngelDialog] = useState(false);
  const [angelForm, setAngelForm] = useState({ client_code: '', password: '', totp: '' });
  const [angelError, setAngelError] = useState('');
  const [showDisconnectWarn, setShowDisconnectWarn] = useState(false);

  // Which brokers have API keys configured on the server?
  const { data: available, isLoading: availLoading } = useQuery({
    queryKey: ['broker-available'],
    queryFn: getAvailableBrokers,
    staleTime: 60_000,
  });

  const { data: status, isLoading: statusLoading } = useQuery({
    queryKey: ['broker-status'],
    queryFn: getBrokerStatus,
  });

  const isLoading = availLoading || statusLoading;

  const disconnectMut = useMutation({
    mutationFn: disconnectBroker,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['broker-status'] });
      setShowDisconnectWarn(false);
      toast.success('Broker disconnected');
    },
    onError: () => toast.error('Failed to disconnect broker'),
  });

  const zerodhaAuthMut = useMutation({
    mutationFn: getZerodhaAuthUrl,
    onSuccess: (data) => {
      window.location.href = data.auth_url;
    },
    onError: (err) => {
      const msg = (err as AxiosError<ApiError>)?.response?.data?.error ?? 'Failed to get Zerodha auth URL';
      toast.error(msg);
    },
  });

  const upstoxAuthMut = useMutation({
    mutationFn: getUpstoxAuthUrl,
    onSuccess: (data) => {
      window.location.href = data.auth_url;
    },
    onError: (err) => {
      const msg = (err as AxiosError<ApiError>)?.response?.data?.error ?? 'Failed to get Upstox auth URL';
      toast.error(msg);
    },
  });

  const angelMut = useMutation({
    mutationFn: connectAngelOne,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['broker-status'] });
      setAngelDialog(false);
      setAngelForm({ client_code: '', password: '', totp: '' });
      setAngelError('');
      toast.success('Angel One connected successfully');
    },
    onError: (err) => {
      const msg = (err as AxiosError<ApiError>)?.response?.data?.error ?? 'Angel One connection failed';
      setAngelError(msg);
    },
  });

  function handleConnect(broker: BrokerType) {
    if (status?.connected) return;
    if (broker === 'zerodha') zerodhaAuthMut.mutate();
    else if (broker === 'upstox') upstoxAuthMut.mutate();
    else {
      setAngelError('');
      setAngelDialog(true);
    }
  }

  function handleDisconnect() {
    if (isActive) {
      setShowDisconnectWarn(true);
    } else {
      disconnectMut.mutate();
    }
  }

  const anyConfigured = available && Object.values(available).some(Boolean);

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <Link2 className="h-4 w-4" />
            Broker Connection
          </CardTitle>
          <CardDescription>
            Connect your broker to enable live trading, order tracking, and position monitoring.
            Only one broker can be connected at a time.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-12 w-full" />
              <div className="grid gap-3 sm:grid-cols-3">
                {Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-32" />)}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Setup banner — shown when no brokers are configured */}
              {!anyConfigured && (
                <div className="rounded-md border border-yellow-500/30 bg-yellow-500/5 p-4 space-y-2">
                  <div className="flex items-center gap-2 text-sm font-medium text-yellow-600 dark:text-yellow-400">
                    <AlertTriangle className="h-4 w-4" />
                    No Brokers Configured
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Broker API keys need to be added to the server's <code className="px-1 py-0.5 rounded bg-muted font-mono text-[11px]">main/.env</code> file.
                    Each broker requires registering for a developer API on their platform:
                  </p>
                  <ul className="text-xs text-muted-foreground space-y-1 ml-4 list-disc">
                    <li><strong>Zerodha</strong> — Get API key from <span className="font-mono text-[11px]">kite.trade</span> → set <code className="px-1 py-0.5 rounded bg-muted font-mono text-[11px]">ZERODHA_API_KEY</code> and <code className="px-1 py-0.5 rounded bg-muted font-mono text-[11px]">ZERODHA_API_SECRET</code></li>
                    <li><strong>Upstox</strong> — Get API key from <span className="font-mono text-[11px]">developer.upstox.com</span> → set <code className="px-1 py-0.5 rounded bg-muted font-mono text-[11px]">UPSTOX_API_KEY</code>, <code className="px-1 py-0.5 rounded bg-muted font-mono text-[11px]">UPSTOX_API_SECRET</code>, <code className="px-1 py-0.5 rounded bg-muted font-mono text-[11px]">UPSTOX_REDIRECT_URI</code></li>
                    <li><strong>Angel One</strong> — Get API key from <span className="font-mono text-[11px]">smartapi.angelone.in</span> → set <code className="px-1 py-0.5 rounded bg-muted font-mono text-[11px]">ANGEL_ONE_API_KEY</code></li>
                  </ul>
                  <p className="text-xs text-muted-foreground">
                    After adding keys, restart the server. The broker cards below will become active.
                  </p>
                </div>
              )}

              {/* Connected status banner */}
              {status?.connected && (
                <div className="flex items-center justify-between p-3 rounded-md border border-profit/30 bg-profit/5">
                  <div className="flex items-center gap-2">
                    <div className="h-2 w-2 rounded-full bg-profit animate-pulse" />
                    <span className="text-sm font-medium">
                      Connected to {BROKER_INFO[status.broker_type!]?.name ?? status.broker_type}
                    </span>
                    {status.connected_at && (
                      <span className="text-xs text-muted-foreground">
                        since {new Date(status.connected_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                      </span>
                    )}
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleDisconnect}
                    disabled={disconnectMut.isPending}
                  >
                    <Unlink className="h-3.5 w-3.5 mr-1.5" />
                    {disconnectMut.isPending ? 'Disconnecting...' : 'Disconnect'}
                  </Button>
                </div>
              )}

              {/* Broker cards */}
              <div className="grid gap-3 sm:grid-cols-3">
                {(Object.entries(BROKER_INFO) as [BrokerType, typeof BROKER_INFO[BrokerType]][]).map(([key, info]) => {
                  const isConfigured = available?.[key] ?? false;
                  const isThisBroker = status?.connected && status.broker_type === key;
                  const isOtherActive = status?.connected && status.broker_type !== key;
                  const connectingThis =
                    (key === 'zerodha' && zerodhaAuthMut.isPending) ||
                    (key === 'upstox' && upstoxAuthMut.isPending) ||
                    (key === 'angel_one' && angelMut.isPending);

                  return (
                    <Card
                      key={key}
                      className={`transition-opacity ${isThisBroker ? 'border-profit/50' : ''} ${(!isConfigured || isOtherActive) ? 'opacity-50' : ''}`}
                    >
                      <CardContent className="py-4">
                        <div className="flex items-center gap-2 mb-1">
                          {isThisBroker && <div className="h-2 w-2 rounded-full bg-profit" />}
                          <h3 className="font-semibold">{info.name}</h3>
                          {!isConfigured && (
                            <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
                              Not configured
                            </Badge>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground mb-3">{info.description}</p>

                        {!isConfigured ? (
                          <div title={`Set ${info.envHint} in main/.env and restart the server`}>
                            <Button size="sm" variant="secondary" disabled className="cursor-not-allowed text-xs">
                              API key not set
                            </Button>
                          </div>
                        ) : isOtherActive ? (
                          <div title={`Disconnect ${BROKER_INFO[status.broker_type!]?.name ?? 'current broker'} first`}>
                            <Button size="sm" variant="secondary" disabled className="cursor-not-allowed">
                              Another broker active
                            </Button>
                          </div>
                        ) : isThisBroker ? (
                          <Button size="sm" variant="secondary" disabled>
                            <div className="h-2 w-2 rounded-full bg-profit mr-1.5" />
                            Connected
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            onClick={() => handleConnect(key)}
                            disabled={connectingThis}
                          >
                            {connectingThis ? (
                              <><Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />Connecting...</>
                            ) : (
                              <>
                                <Link2 className="h-3.5 w-3.5 mr-1.5" />
                                Connect
                              </>
                            )}
                          </Button>
                        )}
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Disconnect Warning Dialog */}
      <Dialog open={showDisconnectWarn} onOpenChange={setShowDisconnectWarn}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-warn" />
              Active Session Warning
            </DialogTitle>
            <DialogDescription>
              You have an active trading session. Disconnecting will stop live monitoring.
            </DialogDescription>
          </DialogHeader>
          <div className="flex gap-2 justify-end mt-4">
            <Button variant="outline" onClick={() => setShowDisconnectWarn(false)}>
              Keep Connected
            </Button>
            <Button
              variant="destructive"
              onClick={() => disconnectMut.mutate()}
              disabled={disconnectMut.isPending}
            >
              {disconnectMut.isPending ? 'Disconnecting...' : 'Disconnect Anyway'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Angel One TOTP Dialog */}
      <Dialog open={angelDialog} onOpenChange={(open) => { setAngelDialog(open); if (!open) setAngelError(''); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Connect Angel One</DialogTitle>
            <DialogDescription>Enter your SmartAPI credentials and TOTP</DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4 mt-4"
            onSubmit={(e) => {
              e.preventDefault();
              setAngelError('');
              angelMut.mutate(angelForm);
            }}
          >
            {angelError && (
              <div className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
                {angelError}
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="angel-client-code">Client Code</Label>
              <Input
                id="angel-client-code"
                value={angelForm.client_code}
                onChange={(e) => setAngelForm((f) => ({ ...f, client_code: e.target.value }))}
                placeholder="e.g. A12345"
                required
                autoFocus
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="angel-password">Password</Label>
              <Input
                id="angel-password"
                type="password"
                value={angelForm.password}
                onChange={(e) => setAngelForm((f) => ({ ...f, password: e.target.value }))}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="angel-totp">TOTP (6 digits)</Label>
              <Input
                id="angel-totp"
                value={angelForm.totp}
                onChange={(e) => {
                  const val = e.target.value.replace(/\D/g, '').slice(0, 6);
                  setAngelForm((f) => ({ ...f, totp: val }));
                }}
                placeholder="123456"
                maxLength={6}
                inputMode="numeric"
                pattern="\d{6}"
                required
                autoComplete="one-time-code"
              />
            </div>
            <div className="flex gap-2 justify-end">
              <Button type="button" variant="outline" onClick={() => setAngelDialog(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={angelMut.isPending}>
                {angelMut.isPending ? (
                  <><Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />Connecting...</>
                ) : (
                  'Connect'
                )}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex justify-between items-center">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  );
}
