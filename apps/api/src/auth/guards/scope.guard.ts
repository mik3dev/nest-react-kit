import {
  CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { can } from '@repo/auth';

import { REQUIRED_SCOPE_KEY } from '../decorators/require-scope.decorator.js';
import type { RequestWithPrincipal } from '../principal/request-with-principal.js';

@Injectable()
export class ScopeGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredScope = this.reflector.getAllAndOverride<string | undefined>(
      REQUIRED_SCOPE_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!requiredScope) return true;

    const request = context
      .switchToHttp()
      .getRequest<RequestWithPrincipal>();
    if (!request.principal) {
      throw new UnauthorizedException('Principal required');
    }

    if (!can(request.principal, requiredScope)) {
      throw new ForbiddenException(`Missing scope: ${requiredScope}`);
    }
    return true;
  }
}
