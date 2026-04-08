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
  IssueApiKey,
  ListApiKeys,
  RevokeApiKey,
  type Principal,
} from '@repo/auth';
import { CreateApiKeyDto } from '@repo/shared';

import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { CurrentPrincipal } from '../decorators/current-principal.decorator.js';
import { RequireScope } from '../decorators/require-scope.decorator.js';

function requireUserId(principal: Principal | undefined): string {
  if (!principal) throw new UnauthorizedException('Authentication required');
  if (principal.type !== 'user')
    throw new ForbiddenException('User session required');
  return principal.userId;
}

@Controller('organizations/:organizationId/api-keys')
export class ApiKeysController {
  constructor(
    private readonly listApiKeys: ListApiKeys,
    private readonly issueApiKey: IssueApiKey,
    private readonly revokeApiKey: RevokeApiKey,
  ) {}

  @Get()
  @RequireScope('api_keys:read')
  async list(
    @CurrentPrincipal() principal: Principal | undefined,
    @Param('organizationId') organizationId: string,
  ) {
    const userId = requireUserId(principal);
    const { apiKeys } = await this.listApiKeys.execute({
      actorUserId: userId,
      organizationId,
    });
    return {
      apiKeys: apiKeys.map((k) => ({
        id: k.id,
        name: k.name,
        prefix: k.prefix,
        scopes: k.scopes,
        ipAllowlist: k.ipAllowlist,
        expiresAt: k.expiresAt,
        lastUsedAt: k.lastUsedAt,
        revokedAt: k.revokedAt,
        createdAt: k.createdAt,
      })),
    };
  }

  @Post()
  @HttpCode(201)
  @RequireScope('api_keys:write')
  async create(
    @CurrentPrincipal() principal: Principal | undefined,
    @Param('organizationId') organizationId: string,
    @Body(new ZodValidationPipe(CreateApiKeyDto))
    body: CreateApiKeyDto,
  ) {
    const userId = requireUserId(principal);
    const result = await this.issueApiKey.execute({
      actorUserId: userId,
      organizationId,
      name: body.name,
      scopes: body.scopes,
      ipAllowlist: body.ipAllowlist,
      expiresAt: body.expiresAt,
    });
    return {
      apiKey: {
        id: result.apiKey.id,
        name: result.apiKey.name,
        prefix: result.apiKey.prefix,
        scopes: result.apiKey.scopes,
        ipAllowlist: result.apiKey.ipAllowlist,
        expiresAt: result.apiKey.expiresAt,
        createdAt: result.apiKey.createdAt,
      },
      plainKey: result.plainKey, // shown ONCE
    };
  }

  @Delete(':keyId')
  @HttpCode(200)
  @RequireScope('api_keys:write')
  async revoke(
    @CurrentPrincipal() principal: Principal | undefined,
    @Param('organizationId') organizationId: string,
    @Param('keyId') keyId: string,
  ) {
    const userId = requireUserId(principal);
    await this.revokeApiKey.execute({
      actorUserId: userId,
      organizationId,
      apiKeyId: keyId,
    });
    return { ok: true as const };
  }
}
