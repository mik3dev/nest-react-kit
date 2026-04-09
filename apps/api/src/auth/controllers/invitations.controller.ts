import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  Param,
  Post,
  UnauthorizedException,
} from '@nestjs/common';

import {
  InviteToOrganization,
  ListPendingInvitations,
  RevokeInvitation,
  type Principal,
} from '@repo/auth';
import { CreateInvitationDto } from '@repo/shared';

import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { CurrentPrincipal } from '../decorators/current-principal.decorator.js';
import { RequireScope } from '../decorators/require-scope.decorator.js';

function requireUserId(principal: Principal | undefined): string {
  if (!principal) throw new UnauthorizedException('Authentication required');
  if (principal.type !== 'user')
    throw new ForbiddenException('User session required');
  return principal.userId;
}

@Controller('organizations/:organizationId/invitations')
export class InvitationsController {
  constructor(
    private readonly invite: InviteToOrganization,
    private readonly listPending: ListPendingInvitations,
    private readonly revokeInvitation: RevokeInvitation,
  ) {}

  @Post()
  @HttpCode(202)
  @RequireScope('members:invite')
  async create(
    @CurrentPrincipal() principal: Principal | undefined,
    @Param('organizationId') organizationId: string,
    @Body(new ZodValidationPipe(CreateInvitationDto))
    body: CreateInvitationDto,
  ) {
    const userId = requireUserId(principal);
    await this.invite.execute({
      actorUserId: userId,
      organizationId,
      email: body.email,
      role: body.role,
    });
    return { ok: true as const };
  }

  @Get()
  @RequireScope('members:invite')
  async list(
    @CurrentPrincipal() principal: Principal | undefined,
    @Param('organizationId') organizationId: string,
  ) {
    const userId = requireUserId(principal);
    const { invitations } = await this.listPending.execute({
      actorUserId: userId,
      organizationId,
    });
    return {
      invitations: invitations.map((i) => ({
        id: i.id,
        email: i.email,
        role: i.role,
        inviterUserId: i.inviterUserId,
        expiresAt: i.expiresAt,
        createdAt: i.createdAt,
      })),
    };
  }

  @Delete(':invitationId')
  @HttpCode(200)
  @RequireScope('members:invite')
  async revoke(
    @CurrentPrincipal() principal: Principal | undefined,
    @Param('organizationId') organizationId: string,
    @Param('invitationId') invitationId: string,
  ) {
    const userId = requireUserId(principal);
    await this.revokeInvitation.execute({
      actorUserId: userId,
      organizationId,
      invitationId,
    });
    return { ok: true as const };
  }
}
