import type { Request } from 'express';
import type { Principal } from '@repo/auth';

export interface RequestWithPrincipal extends Request {
  principal?: Principal;
}
