import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import PnlDisplay from '@/components/shared/PnlDisplay';
import { listTeams, createTeam, joinTeam, getTeamDashboard, removeMember } from '@/api/teams';
import { formatINR } from '@/lib/utils';
import {
  Users, Plus, UserPlus, Copy, Shield, ArrowLeftRight,
  Activity, AlertTriangle, Trash2,
} from 'lucide-react';
import { toast } from 'sonner';


export default function TeamsPage() {
  const queryClient = useQueryClient();
  const [showCreate, setShowCreate] = useState(false);
  const [showJoin, setShowJoin] = useState(false);
  const [teamName, setTeamName] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [selectedTeamId, setSelectedTeamId] = useState<string | null>(null);

  const { data: teams, isLoading } = useQuery({
    queryKey: ['teams'],
    queryFn: listTeams,
  });

  const { data: dashboard } = useQuery({
    queryKey: ['team-dashboard', selectedTeamId],
    queryFn: () => getTeamDashboard(selectedTeamId!),
    enabled: !!selectedTeamId,
    refetchInterval: 30_000,
  });

  const createMut = useMutation({
    mutationFn: () => createTeam(teamName.trim()),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['teams'] });
      setShowCreate(false);
      setTeamName('');
      toast.success('Team created');
    },
    onError: () => toast.error('Failed to create team'),
  });

  const joinMut = useMutation({
    mutationFn: () => joinTeam(inviteCode.trim()),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['teams'] });
      setShowJoin(false);
      setInviteCode('');
      toast.success('Joined team');
    },
    onError: () => toast.error('Failed to join team'),
  });

  const removeMut = useMutation({
    mutationFn: ({ teamId, memberId }: { teamId: string; memberId: string }) =>
      removeMember(teamId, memberId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['team-dashboard'] });
      toast.success('Member removed');
    },
    onError: () => toast.error('Failed to remove member'),
  });

  function copyInvite(code: string) {
    navigator.clipboard.writeText(code);
    toast.success('Invite code copied');
  }

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-foreground flex items-center gap-2">
            <Users className="h-6 w-6" />
            Teams
          </h1>
          <p className="text-sm text-muted-foreground">Manage trading teams and monitor member discipline</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setShowJoin(true)}>
            <UserPlus className="h-4 w-4" />
            Join Team
          </Button>
          <Button onClick={() => setShowCreate(true)}>
            <Plus className="h-4 w-4" />
            Create Team
          </Button>
        </div>
      </div>

      {isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-32" />
          ))}
        </div>
      ) : !teams?.length ? (
        <Card>
          <CardContent className="flex flex-col items-center py-16">
            <Users className="h-12 w-12 text-muted-foreground/30 mb-4" />
            <p className="text-sm text-muted-foreground text-center mb-4">
              You're not part of any team yet
            </p>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setShowJoin(true)}>
                <UserPlus className="h-4 w-4" />
                Join a Team
              </Button>
              <Button onClick={() => setShowCreate(true)}>
                <Plus className="h-4 w-4" />
                Create One
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Team List */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {teams.map((team) => (
              <Card
                key={team.id}
                className={`cursor-pointer transition-colors hover:bg-muted/50 ${
                  selectedTeamId === team.id ? 'ring-2 ring-accent' : ''
                }`}
                onClick={() => setSelectedTeamId(team.id)}
              >
                <CardContent className="py-4">
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="font-medium text-foreground">{team.name}</h3>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 w-7 p-0"
                      onClick={(e) => { e.stopPropagation(); copyInvite(team.invite_code); }}
                      title="Copy invite code"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                  <p className="text-xs text-muted-foreground font-mono">{team.invite_code}</p>
                </CardContent>
              </Card>
            ))}
          </div>

          {/* Team Dashboard */}
          {dashboard && (
            <div className="space-y-4">
              <h2 className="text-lg font-semibold text-foreground">{dashboard.team_name} — Dashboard</h2>

              {/* Aggregate Stats */}
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <StatCard
                  icon={<Shield className="h-4 w-4" />}
                  label="Avg Discipline"
                  value={`${dashboard.aggregate.avg_discipline_score.toFixed(0)}%`}
                />
                <StatCard
                  icon={<ArrowLeftRight className="h-4 w-4" />}
                  label="Trades Today"
                  value={String(dashboard.aggregate.total_trades_today)}
                />
                <StatCard
                  icon={<Activity className="h-4 w-4" />}
                  label="Team P&L"
                  value={formatINR(dashboard.aggregate.total_pnl_paise)}
                  accent={dashboard.aggregate.total_pnl_paise >= 0}
                />
                <StatCard
                  icon={<AlertTriangle className="h-4 w-4" />}
                  label="Members in Danger"
                  value={String(dashboard.aggregate.members_in_danger)}
                  accent={dashboard.aggregate.members_in_danger === 0}
                />
              </div>

              {/* Members Table */}
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Members</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-border text-muted-foreground">
                          <th className="pb-2 text-left font-medium">Member</th>
                          <th className="pb-2 text-left font-medium">Role</th>
                          <th className="pb-2 text-right font-medium">Discipline (7d)</th>
                          <th className="pb-2 text-right font-medium">ESS</th>
                          <th className="pb-2 text-right font-medium">Trades</th>
                          <th className="pb-2 text-right font-medium">P&L</th>
                          <th className="pb-2 w-10" />
                        </tr>
                      </thead>
                      <tbody>
                        {dashboard.members.map((member) => (
                          <tr key={member.user_id} className="border-b border-border/50">
                            <td className="py-2.5 font-medium">{member.email}</td>
                            <td className="py-2.5">
                              <Badge variant={member.role === 'manager' ? 'default' : 'secondary'} className="text-[10px]">
                                {member.role}
                              </Badge>
                            </td>
                            <td className="py-2.5 text-right">
                              {member.discipline_score_7d != null
                                ? `${member.discipline_score_7d.toFixed(0)}%`
                                : '—'}
                            </td>
                            <td className="py-2.5 text-right">
                              {member.ess_last != null ? member.ess_last.toFixed(0) : '—'}
                            </td>
                            <td className="py-2.5 text-right">{member.trades_today}</td>
                            <td className="py-2.5 text-right">
                              <PnlDisplay paise={member.running_pnl_paise} />
                            </td>
                            <td className="py-2.5 text-right">
                              {member.role !== 'manager' && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-7 w-7 p-0 text-muted-foreground hover:text-loss"
                                  onClick={() =>
                                    removeMut.mutate({
                                      teamId: dashboard.team_id,
                                      memberId: member.user_id,
                                    })
                                  }
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            </div>
          )}
        </>
      )}

      {/* Create Dialog */}
      <Dialog open={showCreate} onOpenChange={setShowCreate}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create Team</DialogTitle>
            <DialogDescription>Start a new trading team and invite members</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <div className="flex flex-col gap-1.5">
              <Label>Team Name</Label>
              <Input
                placeholder="e.g., Alpha Traders"
                value={teamName}
                onChange={(e) => setTeamName(e.target.value)}
                maxLength={50}
              />
            </div>
            <Button
              className="w-full"
              onClick={() => createMut.mutate()}
              disabled={teamName.trim().length < 2 || createMut.isPending}
            >
              {createMut.isPending ? 'Creating...' : 'Create Team'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Join Dialog */}
      <Dialog open={showJoin} onOpenChange={setShowJoin}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Join Team</DialogTitle>
            <DialogDescription>Enter the invite code shared by your team manager</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <div className="flex flex-col gap-1.5">
              <Label>Invite Code</Label>
              <Input
                placeholder="abc123-xyz"
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value)}
                className="font-mono"
              />
            </div>
            <Button
              className="w-full"
              onClick={() => joinMut.mutate()}
              disabled={inviteCode.trim().length < 3 || joinMut.isPending}
            >
              {joinMut.isPending ? 'Joining...' : 'Join Team'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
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
  accent?: boolean;
}) {
  return (
    <Card>
      <CardContent className="py-3">
        <div className="flex items-center gap-2 text-xs text-muted-foreground mb-1">
          {icon}
          {label}
        </div>
        <p className={`text-xl font-semibold ${accent === true ? 'text-profit' : accent === false ? 'text-loss' : 'text-foreground'}`}>
          {value}
        </p>
      </CardContent>
    </Card>
  );
}
