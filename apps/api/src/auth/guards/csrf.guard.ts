import { parse as parseCookies } from 'cookie';
import {
  CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { IS_PUBLIC_KEY } from '../decorators/public.decorator.js';
import type { RequestWithPrincipal } from '../principal/request-with-principal.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

@Injectable()
export class CsrfGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context
      .switchToHttp()
      .getRequest<RequestWithPrincipal & { method: string }>();

    if (SAFE_METHODS.has(request.method.toUpperCase())) return true;

    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const principal = request.principal;
    if (!principal) return true; // auth guard will reject earlier if required
    if (principal.type === 'api_key') return true;

    const header = this.extractHeader(request);
    const cookie = this.extractCookie(request);

    if (!header || !cookie || header !== cookie) {
      throw new ForbiddenException({ error: 'csrf_token_mismatch' });
    }
    return true;
  }

  private extractHeader(request: RequestWithPrincipal): string | null {
    const value = request.headers['x-csrf-token'];
    if (!value) return null;
    if (Array.isArray(value)) return value[0] ?? null;
    return value;
  }

  private extractCookie(request: RequestWithPrincipal): string | null {
    const header = request.headers.cookie;
    if (!header) return null;
    const cookies = parseCookies(header);
    return cookies.csrf_token ?? null;
  }
}
