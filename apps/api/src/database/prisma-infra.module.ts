import {
  Module,
  OnApplicationShutdown,
  type OnModuleInit,
  type Provider,
} from '@nestjs/common';

import {
  PrismaApiKeyRepository,
  PrismaAuditEventRepository,
  PrismaClient,
  PrismaMembershipRepository,
  PrismaOrganizationRepository,
  PrismaSessionRepository,
  PrismaUnitOfWork,
  PrismaUserRepository,
  PrismaVerificationTokenRepository,
  prismaTransactionAls,
} from '@repo/db-prisma';

import { EnvService } from '../config/env.service.js';
import {
  API_KEY_REPOSITORY,
  AUDIT_EVENT_REPOSITORY,
  MEMBERSHIP_REPOSITORY,
  ORGANIZATION_REPOSITORY,
  SESSION_REPOSITORY,
  UNIT_OF_WORK,
  USER_REPOSITORY,
  VERIFICATION_TOKEN_REPOSITORY,
} from './database.tokens.js';

const PRISMA_CLIENT = Symbol('PRISMA_CLIENT');

const providers: Provider[] = [
  {
    provide: PRISMA_CLIENT,
    inject: [EnvService],
    useFactory: (env: EnvService) => {
      const rawUrl = env.get('DATABASE_URL');
      // Add connection_limit and socket_timeout for SQLite to allow longer operations.
      const url = rawUrl ?? undefined;
      return new PrismaClient({
        datasources: url ? { db: { url } } : undefined,
        transactionOptions: { timeout: 30_000, maxWait: 30_000 },
      });
    },
  },
  {
    provide: USER_REPOSITORY,
    inject: [PRISMA_CLIENT],
    useFactory: (client: PrismaClient) =>
      new PrismaUserRepository(client, prismaTransactionAls),
  },
  {
    provide: ORGANIZATION_REPOSITORY,
    inject: [PRISMA_CLIENT],
    useFactory: (client: PrismaClient) =>
      new PrismaOrganizationRepository(client, prismaTransactionAls),
  },
  {
    provide: MEMBERSHIP_REPOSITORY,
    inject: [PRISMA_CLIENT],
    useFactory: (client: PrismaClient) =>
      new PrismaMembershipRepository(client, prismaTransactionAls),
  },
  {
    provide: SESSION_REPOSITORY,
    inject: [PRISMA_CLIENT],
    useFactory: (client: PrismaClient) =>
      new PrismaSessionRepository(client, prismaTransactionAls),
  },
  {
    provide: API_KEY_REPOSITORY,
    inject: [PRISMA_CLIENT],
    useFactory: (client: PrismaClient) =>
      new PrismaApiKeyRepository(client, prismaTransactionAls),
  },
  {
    provide: VERIFICATION_TOKEN_REPOSITORY,
    inject: [PRISMA_CLIENT],
    useFactory: (client: PrismaClient) =>
      new PrismaVerificationTokenRepository(client, prismaTransactionAls),
  },
  {
    provide: UNIT_OF_WORK,
    inject: [PRISMA_CLIENT],
    useFactory: (client: PrismaClient) =>
      new PrismaUnitOfWork(client, prismaTransactionAls),
  },
  {
    provide: AUDIT_EVENT_REPOSITORY,
    inject: [PRISMA_CLIENT],
    useFactory: (client: PrismaClient) =>
      new PrismaAuditEventRepository(client, prismaTransactionAls),
  },
];

@Module({
  providers,
  exports: [
    USER_REPOSITORY,
    ORGANIZATION_REPOSITORY,
    MEMBERSHIP_REPOSITORY,
    SESSION_REPOSITORY,
    API_KEY_REPOSITORY,
    VERIFICATION_TOKEN_REPOSITORY,
    UNIT_OF_WORK,
    AUDIT_EVENT_REPOSITORY,
  ],
})
export class PrismaInfraModule
  implements OnModuleInit, OnApplicationShutdown
{
  constructor() {}

  async onModuleInit(): Promise<void> {
    // PrismaClient connects lazily on first query; nothing to do here.
  }

  async onApplicationShutdown(): Promise<void> {
    // Disconnect handled by PrismaClient on SIGTERM; keep this empty for now.
  }
}
