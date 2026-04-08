import { SetMetadata } from '@nestjs/common';

export const REQUIRED_SCOPE_KEY = 'auth:required-scope';

export const RequireScope = (scope: string): MethodDecorator & ClassDecorator =>
  SetMetadata(REQUIRED_SCOPE_KEY, scope);
