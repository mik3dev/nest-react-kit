import {
  CanActivate,
  type ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import {
  ApiKeyExpiredError,
  ApiKeyRevokedError,
  DomainError,
  IpNotAllowedError,
} from '@repo/core';
import { AuthenticateApiKey } from '@repo/auth';

import { IS_PUBLIC_KEY } from '../decorators/public.decorator.js';
import type { RequestWithPrincipal } from '../principal/request-with-principal.js';

@Injectable()
export class ApiKeyAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly authenticate: Pick<AuthenticateApiKey, 'execute'>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<
      RequestWithPrincipal & { ip?: string }
    >();
    const plainKey = this.extractBearer(request.headers.authorization);
    if (!plainKey) {
      throw new UnauthorizedException('Missing API key');
    }

    try {
      const principal = await this.authenticate.execute({
        plainKey,
        ip: request.ip ?? null,
      });
      request.principal = principal;
      return true;
    } catch (error) {
      // Re-throw domain errors that have specific HTTP mappings so that
      // DomainErrorFilter can produce the correct error body (e.g. api_key_revoked).
      if (
        error instanceof ApiKeyRevokedError ||
        error instanceof ApiKeyExpiredError ||
        error instanceof IpNotAllowedError
      ) {
        throw error;
      }
      if (error instanceof DomainError) {
        throw new UnauthorizedException(error.code);
      }
      throw error;
    }
  }

  private extractBearer(header: string | string[] | undefined): string | null {
    if (!header) return null;
    const value = Array.isArray(header) ? header[0] : header;
    if (!value) return null;
    const match = /^Bearer\s+(.+)$/i.exec(value);
    return match ? (match[1] ?? null) : null;
  }
}
