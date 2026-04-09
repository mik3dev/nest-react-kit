import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  Param,
  Patch,
  UnauthorizedException,
} from '@nestjs/common';

import {
  ListOrganizationMembers,
  RemoveMember,
  UpdateMemberRole,
  type Principal,
} from '@repo/auth';
import { UpdateMemberRoleDto } from '@repo/shared';

import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { CurrentPrincipal } from '../decorators/current-principal.decorator.js';
import { RequireScope } from '../decorators/require-scope.decorator.js';

function requireUserId(principal: Principal | undefined): string {
  if (!principal) throw new UnauthorizedException('Authentication required');
  if (principal.type !== 'user')
    throw new ForbiddenException('User session required');
  return principal.userId;
}

@Controller('organizations/:organizationId/members')
export class MembersController {
  constructor(
    private readonly listMembers: ListOrganizationMembers,
    private readonly updateRole: UpdateMemberRole,
    private readonly removeMember: RemoveMember,
  ) {}

  @Get()
  @RequireScope('members:read')
  async list(
    @CurrentPrincipal() principal: Principal | undefined,
    @Param('organizationId') organizationId: string,
  ) {
    const userId = requireUserId(principal);
    const { members } = await this.listMembers.execute({
      actorUserId: userId,
      organizationId,
    });
    return {
      members: members.map((m) => ({
        id: m.membership.id,
        userId: m.user.id,
        email: m.user.email,
        name: m.user.name,
        role: m.membership.role,
        createdAt: m.membership.createdAt,
      })),
    };
  }

  @Patch(':membershipId')
  @HttpCode(200)
  @RequireScope('members:write')
  async update(
    @CurrentPrincipal() principal: Principal | undefined,
    @Param('organizationId') organizationId: string,
    @Param('membershipId') membershipId: string,
    @Body(new ZodValidationPipe(UpdateMemberRoleDto))
    body: UpdateMemberRoleDto,
  ) {
    const userId = requireUserId(principal);
    await this.updateRole.execute({
      actorUserId: userId,
      organizationId,
      membershipId,
      role: body.role,
    });
    return { ok: true as const };
  }

  @Delete(':membershipId')
  @HttpCode(200)
  @RequireScope('members:write')
  async remove(
    @CurrentPrincipal() principal: Principal | undefined,
    @Param('organizationId') organizationId: string,
    @Param('membershipId') membershipId: string,
  ) {
    const userId = requireUserId(principal);
    await this.removeMember.execute({
      actorUserId: userId,
      organizationId,
      membershipId,
    });
    return { ok: true as const };
  }
}
