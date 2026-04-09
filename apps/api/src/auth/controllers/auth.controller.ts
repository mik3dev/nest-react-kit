import {
  Body,
  Controller,
  HttpCode,
  Inject,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UsePipes,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { parse as parseCookies } from 'cookie';
import type { TokenGenerator } from '@repo/core';

import {
  AcceptInvitation,
  ConfirmEmailChange,
  ConfirmEmailVerification,
  ConsumeMagicLink,
  ConsumePasswordReset,
  LoginWithPassword,
  Logout,
  RefreshSession,
  RegisterUser,
  RequestEmailVerification,
  RequestMagicLink,
  RequestPasswordReset,
} from '@repo/auth';
import {
  AcceptInvitationDto,
  ConfirmEmailChangeDto,
  ForgotPasswordDto,
  LoginDto,
  MagicLinkConsumeDto,
  MagicLinkRequestDto,
  RegisterDto,
  ResetPasswordDto,
  VerifyEmailConfirmDto,
} from '@repo/shared';

import { Throttle } from '@nestjs/throttler';

import { CookieService } from '../../common/cookie.service.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { JwtAccessTokenSigner } from '../../infra/tokens/jwt-access-token-signer.js';
import { TOKEN_GENERATOR } from '../../infra/infra.tokens.js';
import { Public } from '../decorators/public.decorator.js';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly registerUser: RegisterUser,
    private readonly loginWithPassword: LoginWithPassword,
    private readonly refreshSession: RefreshSession,
    private readonly logoutUseCase: Logout,
    private readonly requestEmailVerification: RequestEmailVerification,
    private readonly confirmEmailVerification: ConfirmEmailVerification,
    private readonly confirmEmailChangeUseCase: ConfirmEmailChange,
    private readonly requestMagicLink: RequestMagicLink,
    private readonly consumeMagicLink: ConsumeMagicLink,
    private readonly requestPasswordReset: RequestPasswordReset,
    private readonly consumePasswordReset: ConsumePasswordReset,
    private readonly acceptInvitation: AcceptInvitation,
    private readonly accessTokens: JwtAccessTokenSigner,
    private readonly cookies: CookieService,
    @Inject(TOKEN_GENERATOR) private readonly tokens: TokenGenerator,
  ) {}

  @Throttle({ short: { limit: 3, ttl: 60_000 } })
  @Public()
  @HttpCode(201)
  @Post('register')
  @UsePipes(new ZodValidationPipe(RegisterDto))
  async register(
    @Body() body: RegisterDto,
  ): Promise<{ userId: string; email: string }> {
    const { user } = await this.registerUser.execute({
      email: body.email,
      password: body.password,
      name: body.name,
    });

    // Best-effort verification email — do not fail the request if the
    // email delivery fails (the user can resend from settings).
    void this.requestEmailVerification.execute({ userId: user.id });

    return { userId: user.id, email: user.email };
  }

  @Throttle({ short: { limit: 5, ttl: 60_000 } })
  @Public()
  @HttpCode(200)
  @Post('login')
  @UsePipes(new ZodValidationPipe(LoginDto))
  async login(
    @Body() body: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ ok: true }> {
    const result = await this.loginWithPassword.execute({
      email: body.email,
      password: body.password,
      userAgent: req.headers['user-agent'] ?? null,
      ip: req.ip ?? null,
    });

    await this.writeSessionCookies(res, {
      userId: result.user.id,
      sessionId: result.session.id,
      organizationId: result.currentOrganizationId,
      refreshTokenPlain: result.refreshTokenPlain,
    });

    return { ok: true };
  }

  @Public()
  @HttpCode(200)
  @Post('refresh')
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ ok: true }> {
    const refreshToken = this.readCookie(req, 'refresh_token');
    const accessToken = this.readCookie(req, 'access_token');
    if (!refreshToken || !accessToken) {
      throw new UnauthorizedRefreshError();
    }

    // Decode the access token (possibly expired) to find the sessionId.
    let sessionId: string;
    try {
      const claims = await this.accessTokens.verify(accessToken);
      sessionId = claims.sid;
    } catch {
      // The access token may have expired — try parsing without verification
      // by re-throwing since jose doesn't support ignoreExpiration cleanly.
      // Instead, require the client to also send a fresh token, else fail.
      throw new UnauthorizedRefreshError();
    }

    const { session } = await this.refreshSession.execute({
      sessionId,
      refreshTokenPlain: refreshToken,
    });

    await this.writeSessionCookies(res, {
      userId: session.userId,
      sessionId: session.id,
      organizationId: session.currentOrganizationId,
      // No refresh rotation here — refresh stays the same.
    });
    return { ok: true };
  }

  @Public()
  @HttpCode(200)
  @Post('logout')
  async logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ ok: true }> {
    const accessToken = this.readCookie(req, 'access_token');
    if (accessToken) {
      try {
        const claims = await this.accessTokens.verify(accessToken);
        await this.logoutUseCase.execute({ sessionId: claims.sid });
      } catch {
        // Cookie invalid/expired — still clear cookies, return ok.
      }
    }
    res.cookie('access_token', '', this.cookies.clearAccessTokenCookieOptions());
    res.cookie('refresh_token', '', this.cookies.clearRefreshTokenCookieOptions());
    res.cookie('csrf_token', '', this.cookies.clearCsrfTokenCookieOptions());
    return { ok: true };
  }

  @Throttle({ hour: { limit: 3, ttl: 60 * 60_000 } })
  @Public()
  @HttpCode(202)
  @Post('magic-link/request')
  @UsePipes(new ZodValidationPipe(MagicLinkRequestDto))
  async magicLinkRequest(
    @Body() body: MagicLinkRequestDto,
  ): Promise<{ ok: true }> {
    try {
      await this.requestMagicLink.execute({ email: body.email });
    } catch {
      // Silent on unknown email to prevent enumeration.
    }
    return { ok: true };
  }

  @Public()
  @HttpCode(200)
  @Post('magic-link/consume')
  @UsePipes(new ZodValidationPipe(MagicLinkConsumeDto))
  async magicLinkConsume(
    @Body() body: MagicLinkConsumeDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ ok: true }> {
    const result = await this.consumeMagicLink.execute({
      tokenPlain: body.token,
    });
    await this.writeSessionCookies(res, {
      userId: result.user.id,
      sessionId: result.session.id,
      organizationId: result.currentOrganizationId,
      refreshTokenPlain: result.refreshTokenPlain,
    });
    return { ok: true };
  }

  @Public()
  @HttpCode(200)
  @Post('verify-email/confirm')
  @UsePipes(new ZodValidationPipe(VerifyEmailConfirmDto))
  async verifyEmailConfirm(
    @Body() body: VerifyEmailConfirmDto,
  ): Promise<{ ok: true }> {
    await this.confirmEmailVerification.execute({ tokenPlain: body.token });
    return { ok: true };
  }

  @Throttle({ hour: { limit: 3, ttl: 60 * 60_000 } })
  @Public()
  @HttpCode(202)
  @Post('forgot-password')
  @UsePipes(new ZodValidationPipe(ForgotPasswordDto))
  async forgotPassword(
    @Body() body: ForgotPasswordDto,
  ): Promise<{ ok: true }> {
    await this.requestPasswordReset.execute({ email: body.email });
    return { ok: true };
  }

  @Public()
  @HttpCode(200)
  @Post('reset-password')
  @UsePipes(new ZodValidationPipe(ResetPasswordDto))
  async resetPassword(
    @Body() body: ResetPasswordDto,
  ): Promise<{ ok: true }> {
    await this.consumePasswordReset.execute({
      tokenPlain: body.token,
      newPassword: body.newPassword,
    });
    return { ok: true };
  }

  @Public()
  @HttpCode(200)
  @Post('email/confirm-change')
  @UsePipes(new ZodValidationPipe(ConfirmEmailChangeDto))
  async confirmEmailChange(
    @Body() body: ConfirmEmailChangeDto,
  ): Promise<{ ok: true }> {
    await this.confirmEmailChangeUseCase.execute({ token: body.token });
    return { ok: true };
  }

  @Public()
  @HttpCode(200)
  @Post('invitations/accept')
  async invitationsAccept(
    @Body(new ZodValidationPipe(AcceptInvitationDto))
    body: AcceptInvitationDto,
  ): Promise<{ ok: true; userId: string; membershipId: string }> {
    const result = await this.acceptInvitation.execute(
      body.mode === 'existing-user'
        ? { tokenPlain: body.tokenPlain, mode: 'existing-user' }
        : {
            tokenPlain: body.tokenPlain,
            mode: 'register',
            name: body.name,
            password: body.password,
          },
    );
    return {
      ok: true,
      userId: result.userId,
      membershipId: result.membership.id,
    };
  }

  private async writeSessionCookies(
    res: Response,
    args: {
      userId: string;
      sessionId: string;
      organizationId: string;
      refreshTokenPlain?: string;
    },
  ): Promise<void> {
    const accessToken = await this.accessTokens.sign({
      sub: args.userId,
      sid: args.sessionId,
      org: args.organizationId,
    });
    res.cookie('access_token', accessToken, this.cookies.accessTokenCookieOptions());
    if (args.refreshTokenPlain) {
      res.cookie(
        'refresh_token',
        args.refreshTokenPlain,
        this.cookies.refreshTokenCookieOptions(),
      );
    }
    const csrfToken = this.tokens.generate(32).plain;
    res.cookie('csrf_token', csrfToken, this.cookies.csrfTokenCookieOptions());
  }

  private readCookie(req: Request, name: string): string | null {
    const header = req.headers.cookie;
    if (!header) return null;
    const cookies = parseCookies(header);
    return cookies[name] ?? null;
  }
}

class UnauthorizedRefreshError extends UnauthorizedException {
  constructor() {
    super({ error: 'unauthorized' });
  }
}
