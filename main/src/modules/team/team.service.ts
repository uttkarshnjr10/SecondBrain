import { randomBytes } from 'crypto';
import { eq, and } from 'drizzle-orm';
import { db } from '../../config/database.js';
import { redis, REDIS_KEYS } from '../../config/redis.js';
import { teams, team_members, users, daily_reports } from '../../db/schema/index.js';
import type { CreateTeamInput, JoinTeamInput, UpdateMemberInput } from './team.schema.js';
import type { TeamDashboard, TeamMemberSummary, TeamRole } from '../../shared/types/index.js';
import {
  BadRequestError,
  NotFoundError,
  ForbiddenError,
  ConflictError,
  InternalServerError
} from '../../shared/errors/app-error.js';

class TeamService {
  /**
   * Create a new team. The creator becomes the manager.
   */
  async createTeam(userId: string, input: CreateTeamInput): Promise<{ team_id: string; invite_code: string }> {
    const inviteCode = randomBytes(16).toString('hex');

    const [team] = await db.insert(teams).values({
      name: input.name,
      owner_id: userId,
      invite_code: inviteCode
    }).returning({ id: teams.id });

    if (!team) {
      throw new InternalServerError('Failed to create team');
    }

    // Add the creator as a manager member
    await db.insert(team_members).values({
      team_id: team.id,
      user_id: userId,
      role: 'manager' as TeamRole
    });

    return { team_id: team.id, invite_code: inviteCode };
  }

  /**
   * Join an existing team using an invite code.
   */
  async joinTeam(userId: string, input: JoinTeamInput): Promise<{ team_id: string; team_name: string }> {
    const [team] = await db
      .select({ id: teams.id, name: teams.name, max_members: teams.max_members })
      .from(teams)
      .where(eq(teams.invite_code, input.invite_code))
      .limit(1);

    if (!team) {
      throw new NotFoundError('Invalid invite code.');
    }

    // Check if already a member
    const [existing] = await db
      .select({ id: team_members.id })
      .from(team_members)
      .where(and(eq(team_members.team_id, team.id), eq(team_members.user_id, userId)))
      .limit(1);

    if (existing) {
      throw new ConflictError('You are already a member of this team.');
    }

    // Check member count
    const memberRows = await db
      .select({ id: team_members.id })
      .from(team_members)
      .where(eq(team_members.team_id, team.id));

    if (memberRows.length >= Number(team.max_members)) {
      throw new BadRequestError('Team has reached its maximum member limit.');
    }

    await db.insert(team_members).values({
      team_id: team.id,
      user_id: userId,
      role: 'trader' as TeamRole
    });

    return { team_id: team.id, team_name: team.name };
  }

  /**
   * Get team dashboard with aggregated stats across all traders.
   * Only accessible by team managers.
   */
  async getDashboard(userId: string, teamId: string): Promise<TeamDashboard> {
    // Verify the user is a manager of this team
    const [membership] = await db
      .select({ role: team_members.role })
      .from(team_members)
      .where(and(eq(team_members.team_id, teamId), eq(team_members.user_id, userId)))
      .limit(1);

    if (!membership) {
      throw new NotFoundError('Team not found.');
    }
    if (membership.role !== 'manager') {
      throw new ForbiddenError('Only team managers can view the dashboard.');
    }

    // Get all members
    const members = await db
      .select({
        user_id: team_members.user_id,
        role: team_members.role,
        email: users.email
      })
      .from(team_members)
      .innerJoin(users, eq(team_members.user_id, users.id))
      .where(eq(team_members.team_id, teamId));

    // Get team name
    const [team] = await db
      .select({ name: teams.name })
      .from(teams)
      .where(eq(teams.id, teamId))
      .limit(1);

    // Build member summaries with live data from Redis
    const memberSummaries: TeamMemberSummary[] = await Promise.all(
      members.map(async (m) => {
        // Get live session stats from Redis
        const sessionRaw = await redis.get(REDIS_KEYS.SESSION_STATS(m.user_id));
        const session = sessionRaw ? JSON.parse(sessionRaw) as {
          session_id: string;
          trades_today: number;
          running_pnl_paise: number;
        } : null;

        // Get latest ESS from Redis (requires active session)
        let ess: { ess_score: number } | null = null;
        if (session) {
          const essRaw = await redis.get(REDIS_KEYS.ESS(m.user_id, session.session_id));
          ess = essRaw ? JSON.parse(essRaw) as { ess_score: number } : null;
        }

        // Get 7-day average discipline score from latest report
        const recentReports = await db
          .select({ discipline_score: daily_reports.discipline_score })
          .from(daily_reports)
          .where(eq(daily_reports.user_id, m.user_id))
          .orderBy(daily_reports.report_date)
          .limit(7);

        const avgDiscipline = recentReports.length > 0
          ? Math.round(recentReports.reduce((sum, r) => sum + (r.discipline_score ?? 0), 0) / recentReports.length)
          : null;

        return {
          user_id: m.user_id,
          email: m.email,
          role: m.role as TeamRole,
          discipline_score_7d: avgDiscipline,
          ess_last: ess?.ess_score ?? null,
          trades_today: session?.trades_today ?? 0,
          running_pnl_paise: session?.running_pnl_paise ?? 0
        };
      })
    );

    // Compute aggregates
    const scoredMembers = memberSummaries.filter((m) => m.discipline_score_7d != null);
    const avgDiscipline = scoredMembers.length > 0
      ? Math.round(scoredMembers.reduce((s, m) => s + m.discipline_score_7d!, 0) / scoredMembers.length)
      : 0;

    return {
      team_id: teamId,
      team_name: team?.name ?? '',
      members: memberSummaries,
      aggregate: {
        avg_discipline_score: avgDiscipline,
        total_trades_today: memberSummaries.reduce((s, m) => s + m.trades_today, 0),
        total_pnl_paise: memberSummaries.reduce((s, m) => s + m.running_pnl_paise, 0),
        members_in_danger: memberSummaries.filter((m) => m.ess_last != null && m.ess_last < 50).length
      }
    };
  }

  /**
   * Update a member's permissions (manager only).
   */
  async updateMember(
    managerId: string,
    teamId: string,
    memberId: string,
    input: UpdateMemberInput
  ): Promise<void> {
    // Verify manager role
    const [managerMembership] = await db
      .select({ role: team_members.role })
      .from(team_members)
      .where(and(eq(team_members.team_id, teamId), eq(team_members.user_id, managerId)))
      .limit(1);

    if (!managerMembership || managerMembership.role !== 'manager') {
      throw new ForbiddenError('Only team managers can update member permissions.');
    }

    const updates: Record<string, boolean> = {};
    if (input.can_view_trades != null) updates.can_view_trades = input.can_view_trades;
    if (input.can_view_ess != null) updates.can_view_ess = input.can_view_ess;

    if (Object.keys(updates).length === 0) return;

    await db
      .update(team_members)
      .set(updates)
      .where(and(eq(team_members.team_id, teamId), eq(team_members.user_id, memberId)));
  }

  /**
   * Remove a member from the team (manager only, cannot remove self).
   */
  async removeMember(managerId: string, teamId: string, memberId: string): Promise<void> {
    if (managerId === memberId) {
      throw new BadRequestError('Cannot remove yourself. Transfer ownership or delete the team.');
    }

    const [managerMembership] = await db
      .select({ role: team_members.role })
      .from(team_members)
      .where(and(eq(team_members.team_id, teamId), eq(team_members.user_id, managerId)))
      .limit(1);

    if (!managerMembership || managerMembership.role !== 'manager') {
      throw new ForbiddenError('Only team managers can remove members.');
    }

    await db
      .delete(team_members)
      .where(and(eq(team_members.team_id, teamId), eq(team_members.user_id, memberId)));
  }

  /**
   * Get teams the user belongs to.
   */
  async getMyTeams(userId: string): Promise<Array<{ team_id: string; team_name: string; role: string }>> {
    const rows = await db
      .select({
        team_id: team_members.team_id,
        team_name: teams.name,
        role: team_members.role
      })
      .from(team_members)
      .innerJoin(teams, eq(team_members.team_id, teams.id))
      .where(eq(team_members.user_id, userId));

    return rows;
  }
}

export const teamService = new TeamService();
