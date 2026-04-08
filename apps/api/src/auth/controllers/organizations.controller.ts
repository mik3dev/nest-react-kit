import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  Param,
  Post,
  UnauthorizedException,
} from '@nestjs/common';

import {
  CreateOrganization,
  GetOrganization,
  type Principal,
} from '@repo/auth';
import { CreateOrganizationDto } from '@repo/shared';

import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { CurrentPrincipal } from '../decorators/current-principal.decorator.js';
import { RequireScope } from '../decorators/require-scope.decorator.js';

function requireUserId(principal: Principal | undefined): string {
  if (!principal) {
    throw new UnauthorizedException('Authentication required');
  }
  if (principal.type === 'user') return principal.userId;
  throw new ForbiddenException('User session required to manage organizations');
}

@Controller('organizations')
export class OrganizationsController {
  constructor(
    private readonly createOrganization: CreateOrganization,
    private readonly getOrganization: GetOrganization,
  ) {}

  @Post()
  @HttpCode(201)
  @RequireScope('organization:write')
  async create(
    @CurrentPrincipal() principal: Principal | undefined,
    @Body(new ZodValidationPipe(CreateOrganizationDto))
    body: CreateOrganizationDto,
  ) {
    const userId = requireUserId(principal);
    const result = await this.createOrganization.execute({
      userId,
      name: body.name,
    });
    return {
      organization: {
        id: result.organization.id,
        name: result.organization.name,
        slug: result.organization.slug,
        isPersonal: result.organization.isPersonal,
      },
      membership: {
        id: result.membership.id,
        role: result.membership.role,
      },
    };
  }

  @Get(':id')
  @RequireScope('organization:read')
  async getById(
    @CurrentPrincipal() principal: Principal | undefined,
    @Param('id') id: string,
  ) {
    const userId = requireUserId(principal);
    const { organization, membership } = await this.getOrganization.execute({
      actorUserId: userId,
      organizationId: id,
    });
    return {
      organization: {
        id: organization.id,
        name: organization.name,
        slug: organization.slug,
        isPersonal: organization.isPersonal,
      },
      membership: {
        id: membership.id,
        role: membership.role,
      },
    };
  }
}
