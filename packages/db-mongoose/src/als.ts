import { AsyncLocalStorage } from 'node:async_hooks';
import type { ClientSession } from 'mongoose';

/**
 * AsyncLocalStorage that propagates the Mongoose ClientSession to all
 * repositories within a UnitOfWork.run() boundary. Repos call
 * `als.getStore() ?? null` to pick up the active session.
 */
export const mongooseSessionAls: AsyncLocalStorage<ClientSession> =
  new AsyncLocalStorage<ClientSession>();
