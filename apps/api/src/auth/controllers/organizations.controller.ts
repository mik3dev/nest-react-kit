import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  UnauthorizedException,
} from '@nestjs/common';

import {
  CreateOrganization,
  GetOrganization,
  ListAuditLog,
  TransferOrganizationOwnership,
  UpdateOrganization,
  type Principal,
} from '@repo/auth';
import { CreateOrganizationDto, TransferOwnershipDto, UpdateOrganizationDto } from '@repo/shared';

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
    private readonly updateOrganization: UpdateOrganization,
    private readonly transferOrganizationOwnership: TransferOrganizationOwnership,
    private readonly listAuditLog: ListAuditLog,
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

  @Patch(':id')
  @HttpCode(200)
  @RequireScope('organization:write')
  async update(
    @CurrentPrincipal() principal: Principal | undefined,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(UpdateOrganizationDto)) body: UpdateOrganizationDto,
  ) {
    const userId = requireUserId(principal);
    const { organization } = await this.updateOrganization.execute({
      actorUserId: userId,
      organizationId: id,
      name: body.name,
    });
    return {
      organization: {
        id: organization.id,
        name: organization.name,
        slug: organization.slug,
        isPersonal: organization.isPersonal,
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

  @Post(':id/transfer-ownership')
  @HttpCode(200)
  @RequireScope('organization:write')
  async transferOwnership(
    @CurrentPrincipal() principal: Principal | undefined,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(TransferOwnershipDto)) body: TransferOwnershipDto,
  ) {
    const userId = requireUserId(principal);
    await this.transferOrganizationOwnership.execute({
      actorUserId: userId,
      organizationId: id,
      targetMembershipId: body.membershipId,
    });
    return { ok: true };
  }

  @Get(':id/audit-log')
  @RequireScope('organization:read')
  async auditLog(
    @CurrentPrincipal() principal: Principal | undefined,
    @Param('id') id: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    const userId = requireUserId(principal);
    const { events } = await this.listAuditLog.execute({
      actorUserId: userId,
      organizationId: id,
      limit: limit !== undefined ? Number(limit) : undefined,
      offset: offset !== undefined ? Number(offset) : undefined,
    });
    return { events };
  }
}
