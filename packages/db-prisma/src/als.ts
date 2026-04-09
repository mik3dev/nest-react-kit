import { AsyncLocalStorage } from 'node:async_hooks';
import type { Prisma } from '@prisma/client';

/**
 * AsyncLocalStorage that propagates the Prisma transaction client to all
 * repositories within a UnitOfWork.run() boundary. Repos call
 * `als.getStore() ?? rootClient` to transparently pick up the tx client.
 */
export const prismaTransactionAls = new AsyncLocalStorage<Prisma.TransactionClient>();
