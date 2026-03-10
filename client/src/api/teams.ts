import api from './client';
import type { Team, TeamDashboard } from '@/types';

export async function createTeam(name: string): Promise<Team> {
  const { data } = await api.post<Team>('/teams', { name });
  return data;
}

export async function joinTeam(inviteCode: string): Promise<{ message: string }> {
  const { data } = await api.post<{ message: string }>('/teams/join', { invite_code: inviteCode });
  return data;
}

export async function listTeams(): Promise<Team[]> {
  const { data } = await api.get<Team[]>('/teams');
  return data;
}

export async function getTeamDashboard(teamId: string): Promise<TeamDashboard> {
  const { data } = await api.get<TeamDashboard>(`/teams/${teamId}/dashboard`);
  return data;
}

export async function updateMember(teamId: string, memberId: string, perms: { can_view_trades?: boolean; can_view_ess?: boolean }): Promise<void> {
  await api.patch(`/teams/${teamId}/members/${memberId}`, perms);
}

export async function removeMember(teamId: string, memberId: string): Promise<void> {
  await api.delete(`/teams/${teamId}/members/${memberId}`);
}
