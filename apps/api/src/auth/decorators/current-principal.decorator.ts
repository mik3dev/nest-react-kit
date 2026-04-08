import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Principal } from '@repo/auth';

import type { RequestWithPrincipal } from '../principal/request-with-principal.js';

export const CurrentPrincipal = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): Principal | undefined => {
    const request = ctx.switchToHttp().getRequest<RequestWithPrincipal>();
    return request.principal;
  },
);
