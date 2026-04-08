import { parse as parseCookies } from 'cookie';
import {
  CanActivate,
  type ExecutionContext,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import type {
  MembershipRepository,
  SessionRepository,
} from '@repo/core';
import type { Principal } from '@repo/auth';

import {
  MEMBERSHIP_REPOSITORY,
  SESSION_REPOSITORY,
} from '../../database/database.tokens.js';
import { JwtAccessTokenSigner } from '../../infra/tokens/jwt-access-token-signer.js';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator.js';
import type { RequestWithPrincipal } from '../principal/request-with-principal.js';

@Injectable()
export class SessionAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly signer: JwtAccessTokenSigner,
    @Inject(SESSION_REPOSITORY)
    private readonly sessions: SessionRepository,
    @Inject(MEMBERSHIP_REPOSITORY)
    private readonly memberships: MembershipRepository,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context
      .switchToHttp()
      .getRequest<RequestWithPrincipal>();

    const token = this.extractToken(request);
    if (!token) {
      throw new UnauthorizedException('Missing access token');
    }

    let claims;
    try {
      claims = await this.signer.verify(token);
    } catch {
      throw new UnauthorizedException('Invalid access token');
    }

    const session = await this.sessions.findById(claims.sid);
    if (!session || session.userId !== claims.sub) {
      throw new UnauthorizedException('Session not found');
    }
    if (session.expiresAt.getTime() <= Date.now()) {
      throw new UnauthorizedException('Session expired');
    }

    const membership = await this.memberships.findByUserAndOrg(
      session.userId,
      session.currentOrganizationId,
    );
    if (!membership) {
      throw new UnauthorizedException('Not a member of the active organization');
    }

    const principal: Principal = {
      type: 'user',
      userId: session.userId,
      sessionId: session.id,
      organizationId: session.currentOrganizationId,
      role: membership.role,
    };
    request.principal = principal;
    return true;
  }

  private extractToken(
    request: RequestWithPrincipal,
  ): string | null {
    const header = request.headers.cookie;
    if (!header) return null;
    const cookies = parseCookies(header);
    return cookies.access_token ?? null;
  }
}
