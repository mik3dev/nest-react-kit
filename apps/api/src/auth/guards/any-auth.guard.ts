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
    try {
      if (await this.apiKey.canActivate(context)) return true;
    } catch {
      // both failed
    }
    throw new UnauthorizedException('Authentication required');
  }
}
