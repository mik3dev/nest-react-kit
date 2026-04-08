import {
  Body,
  Controller,
  ForbiddenException,
  HttpCode,
  Param,
  Post,
  UnauthorizedException,
} from '@nestjs/common';

import { InviteToOrganization, type Principal } from '@repo/auth';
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
  constructor(private readonly invite: InviteToOrganization) {}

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
}
