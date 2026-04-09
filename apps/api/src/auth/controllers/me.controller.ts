import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import type { Response } from 'express';
import type { TokenGenerator } from '@repo/core';

import {
  ChangePassword,
  DeleteAccount,
  GetMyProfile,
  ListUserSessions,
  Logout,
  LogoutAllSessions,
  RequestEmailChange,
  RequestEmailVerification,
  SwitchCurrentOrganization,
  UpdateUserProfile,
  type Principal,
} from '@repo/auth';
import {
  ChangePasswordDto,
  DeleteAccountDto,
  RequestEmailChangeDto,
  SwitchOrganizationDto,
  UpdateProfileDto,
} from '@repo/shared';

import { CookieService } from '../../common/cookie.service.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { JwtAccessTokenSigner } from '../../infra/tokens/jwt-access-token-signer.js';
import { TOKEN_GENERATOR } from '../../infra/infra.tokens.js';
import { CurrentPrincipal } from '../decorators/current-principal.decorator.js';
import { RequireScope } from '../decorators/require-scope.decorator.js';

function requireUserPrincipal(principal: Principal | undefined): Extract<
  Principal,
  { type: 'user' }
> {
  if (!principal) {
    throw new UnauthorizedException('Authentication required');
  }
  if (principal.type !== 'user') {
    throw new ForbiddenException('User session required for /me endpoints');
  }
  return principal;
}

@Controller('me')
export class MeController {
  constructor(
    private readonly getMyProfile: GetMyProfile,
    private readonly updateProfile: UpdateUserProfile,
    private readonly changePassword: ChangePassword,
    private readonly listSessions: ListUserSessions,
    private readonly logoutUseCase: Logout,
    private readonly logoutAll: LogoutAllSessions,
    private readonly switchOrganization: SwitchCurrentOrganization,
    private readonly requestEmailVerification: RequestEmailVerification,
    private readonly requestEmailChangeUseCase: RequestEmailChange,
    private readonly deleteAccountUseCase: DeleteAccount,
    private readonly accessTokens: JwtAccessTokenSigner,
    private readonly cookies: CookieService,
    @Inject(TOKEN_GENERATOR) private readonly tokens: TokenGenerator,
  ) {}

  @Get()
  @RequireScope('profile:read')
  async me(@CurrentPrincipal() principal: Principal | undefined) {
    const user = requireUserPrincipal(principal);
    const { user: profile, memberships, organizations } =
      await this.getMyProfile.execute({ userId: user.userId });

    return {
      user: {
        id: profile.id,
        email: profile.email,
        name: profile.name,
        emailVerifiedAt: profile.emailVerifiedAt,
      },
      currentOrganizationId: user.organizationId,
      memberships: memberships.map((m) => ({
        id: m.id,
        organizationId: m.organizationId,
        role: m.role,
      })),
      organizations: organizations.map((o) => ({
        id: o.id,
        name: o.name,
        slug: o.slug,
        isPersonal: o.isPersonal,
      })),
    };
  }

  @Patch()
  @RequireScope('profile:write')
  async update(
    @CurrentPrincipal() principal: Principal | undefined,
    @Body(new ZodValidationPipe(UpdateProfileDto)) body: UpdateProfileDto,
  ) {
    const user = requireUserPrincipal(principal);
    const result = await this.updateProfile.execute({
      userId: user.userId,
      name: body.name,
    });
    return {
      user: {
        id: result.user.id,
        email: result.user.email,
        name: result.user.name,
      },
    };
  }

  @Post('password')
  @HttpCode(200)
  @RequireScope('profile:write')
  async password(
    @CurrentPrincipal() principal: Principal | undefined,
    @Body(new ZodValidationPipe(ChangePasswordDto)) body: ChangePasswordDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ ok: true }> {
    const user = requireUserPrincipal(principal);
    await this.changePassword.execute({
      userId: user.userId,
      currentPassword: body.currentPassword,
      newPassword: body.newPassword,
    });
    // ChangePassword invalidates all sessions — clear cookies too.
    res.cookie('access_token', '', this.cookies.clearAccessTokenCookieOptions());
    res.cookie('refresh_token', '', this.cookies.clearRefreshTokenCookieOptions());
    res.cookie('csrf_token', '', this.cookies.clearCsrfTokenCookieOptions());
    return { ok: true };
  }

  @Get('sessions')
  @RequireScope('profile:read')
  async sessions(@CurrentPrincipal() principal: Principal | undefined) {
    const user = requireUserPrincipal(principal);
    const { sessions } = await this.listSessions.execute({
      userId: user.userId,
    });
    return {
      sessions: sessions.map((s) => ({
        id: s.id,
        currentOrganizationId: s.currentOrganizationId,
        userAgent: s.userAgent,
        ip: s.ip,
        createdAt: s.createdAt,
        lastUsedAt: s.lastUsedAt,
        expiresAt: s.expiresAt,
        current: s.id === user.sessionId,
      })),
    };
  }

  @Delete('sessions/:id')
  @HttpCode(200)
  @RequireScope('profile:write')
  async deleteSession(
    @CurrentPrincipal() principal: Principal | undefined,
    @Param('id') id: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ ok: true }> {
    const user = requireUserPrincipal(principal);
    await this.logoutUseCase.execute({ sessionId: id });
    // If the session being deleted IS the current one, clear cookies too.
    if (id === user.sessionId) {
      res.cookie('access_token', '', this.cookies.clearAccessTokenCookieOptions());
      res.cookie('refresh_token', '', this.cookies.clearRefreshTokenCookieOptions());
      res.cookie('csrf_token', '', this.cookies.clearCsrfTokenCookieOptions());
    }
    return { ok: true };
  }

  @Post('logout-all')
  @HttpCode(200)
  @RequireScope('profile:write')
  async logoutAllSessions(
    @CurrentPrincipal() principal: Principal | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ ok: true }> {
    const user = requireUserPrincipal(principal);
    await this.logoutAll.execute({ userId: user.userId });
    res.cookie('access_token', '', this.cookies.clearAccessTokenCookieOptions());
    res.cookie('refresh_token', '', this.cookies.clearRefreshTokenCookieOptions());
    res.cookie('csrf_token', '', this.cookies.clearCsrfTokenCookieOptions());
    return { ok: true };
  }

  @Post('switch-organization')
  @HttpCode(200)
  @RequireScope('profile:write')
  async switchOrg(
    @CurrentPrincipal() principal: Principal | undefined,
    @Body(new ZodValidationPipe(SwitchOrganizationDto)) body: SwitchOrganizationDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ ok: true; currentOrganizationId: string }> {
    const user = requireUserPrincipal(principal);
    await this.switchOrganization.execute({
      sessionId: user.sessionId,
      userId: user.userId,
      organizationId: body.organizationId,
    });
    // Re-sign the access token with the new org claim.
    const accessToken = await this.accessTokens.sign({
      sub: user.userId,
      sid: user.sessionId,
      org: body.organizationId,
    });
    res.cookie(
      'access_token',
      accessToken,
      this.cookies.accessTokenCookieOptions(),
    );
    const csrfToken = this.tokens.generate(32).plain;
    res.cookie('csrf_token', csrfToken, this.cookies.csrfTokenCookieOptions());
    return { ok: true, currentOrganizationId: body.organizationId };
  }

  @Post('verify-email/request')
  @HttpCode(202)
  @RequireScope('profile:read')
  async verifyEmailRequest(
    @CurrentPrincipal() principal: Principal | undefined,
  ): Promise<{ ok: true }> {
    const user = requireUserPrincipal(principal);
    await this.requestEmailVerification.execute({ userId: user.userId });
    return { ok: true };
  }

  @Post('email/change-request')
  @HttpCode(202)
  @RequireScope('profile:write')
  async requestEmailChange(
    @CurrentPrincipal() principal: Principal | undefined,
    @Body(new ZodValidationPipe(RequestEmailChangeDto))
    body: RequestEmailChangeDto,
  ): Promise<{ ok: true }> {
    const user = requireUserPrincipal(principal);
    await this.requestEmailChangeUseCase.execute({
      userId: user.userId,
      newEmail: body.newEmail,
      currentPassword: body.currentPassword,
    });
    return { ok: true };
  }

  @Delete()
  @HttpCode(200)
  @RequireScope('profile:write')
  async deleteAccount(
    @CurrentPrincipal() principal: Principal | undefined,
    @Body(new ZodValidationPipe(DeleteAccountDto)) body: DeleteAccountDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ ok: true }> {
    const user = requireUserPrincipal(principal);
    await this.deleteAccountUseCase.execute({
      userId: user.userId,
      currentPassword: body.currentPassword,
    });
    res.cookie('access_token', '', this.cookies.clearAccessTokenCookieOptions());
    res.cookie('refresh_token', '', this.cookies.clearRefreshTokenCookieOptions());
    res.cookie('csrf_token', '', this.cookies.clearCsrfTokenCookieOptions());
    return { ok: true };
  }
}
