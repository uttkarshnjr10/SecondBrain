import type { FastifyInstance } from 'fastify';
import { teamService } from './team.service.js';
import {
  createTeamSchema,
  joinTeamSchema,
  updateMemberSchema,
  type CreateTeamInput,
  type JoinTeamInput,
  type UpdateMemberInput
} from './team.schema.js';
import { authenticate } from '../../shared/middleware/authenticate.js';

/**
 * Team routes.
 * All routes are prefixed with /api/v1/teams
 */
export const teamRoutes = async (app: FastifyInstance): Promise<void> => {
  /**
   * Create a new team.
   * POST /api/v1/teams
   */
  app.post(
    '/',
    {
      preHandler: authenticate,
      schema: { body: createTeamSchema }
    },
    async (request, reply) => {
      const body = request.body as CreateTeamInput;
      const result = await teamService.createTeam(request.user.id, body);
      return reply.status(201).send(result);
    }
  );

  /**
   * Join a team via invite code.
   * POST /api/v1/teams/join
   */
  app.post(
    '/join',
    {
      preHandler: authenticate,
      schema: { body: joinTeamSchema }
    },
    async (request, reply) => {
      const body = request.body as JoinTeamInput;
      const result = await teamService.joinTeam(request.user.id, body);
      return reply.send(result);
    }
  );

  /**
   * Get teams the user belongs to.
   * GET /api/v1/teams
   */
  app.get(
    '/',
    { preHandler: authenticate },
    async (request, reply) => {
      const teams = await teamService.getMyTeams(request.user.id);
      return reply.send(teams);
    }
  );

  /**
   * Get team dashboard (manager only).
   * GET /api/v1/teams/:teamId/dashboard
   */
  app.get<{ Params: { teamId: string } }>(
    '/:teamId/dashboard',
    { preHandler: authenticate },
    async (request, reply) => {
      const dashboard = await teamService.getDashboard(request.user.id, request.params.teamId);
      return reply.send(dashboard);
    }
  );

  /**
   * Update a member's permissions (manager only).
   * PATCH /api/v1/teams/:teamId/members/:memberId
   */
  app.patch<{ Params: { teamId: string; memberId: string } }>(
    '/:teamId/members/:memberId',
    {
      preHandler: authenticate,
      schema: { body: updateMemberSchema }
    },
    async (request, reply) => {
      const body = request.body as UpdateMemberInput;
      await teamService.updateMember(
        request.user.id,
        request.params.teamId,
        request.params.memberId,
        body
      );
      return reply.send({ message: 'Member updated' });
    }
  );

  /**
   * Remove a member from the team (manager only).
   * DELETE /api/v1/teams/:teamId/members/:memberId
   */
  app.delete<{ Params: { teamId: string; memberId: string } }>(
    '/:teamId/members/:memberId',
    { preHandler: authenticate },
    async (request, reply) => {
      await teamService.removeMember(
        request.user.id,
        request.params.teamId,
        request.params.memberId
      );
      return reply.send({ message: 'Member removed' });
    }
  );
};
