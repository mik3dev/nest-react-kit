import {
  CanActivate,
  type ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';

import { ApiKeyAuthGuard } from './api-key-auth.guard.js';
import { SessionAuthGuard } from './session-auth.guard.js';

@Injectable()
export class AnyAuthGuard implements CanActivate {
  constructor(
    private readonly session: Pick<SessionAuthGuard, 'canActivate'>,
    private readonly apiKey: Pick<ApiKeyAuthGuard, 'canActivate'>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    try {
      if (await this.session.canActivate(context)) return true;
    } catch {
      // fall through to api key
    }

    const request = context.switchToHttp().getRequest<{
      headers?: { authorization?: string | string[] };
    }>();
    const hasBearer = Boolean(request.headers?.authorization);

    try {
      if (await this.apiKey.canActivate(context)) return true;
    } catch (error) {
      // When a bearer token was explicitly provided, propagate the specific
      // error so that callers (e.g. revoked / expired key) receive the correct
      // error code rather than a generic 401.
      if (hasBearer) {
        throw error;
      }
      // No bearer token — both methods failed for unrelated reasons.
    }
    throw new UnauthorizedException('Authentication required');
  }
}
