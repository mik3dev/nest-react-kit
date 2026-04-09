import {
  Module,
  OnApplicationShutdown,
  type OnModuleInit,
  type Provider,
} from '@nestjs/common';
import mongoose, { type Connection } from 'mongoose';

import {
  MongooseApiKeyRepository,
  MongooseAuditEventRepository,
  MongooseMembershipRepository,
  MongooseOrganizationRepository,
  MongooseSessionRepository,
  MongooseUnitOfWork,
  MongooseUserRepository,
  MongooseVerificationTokenRepository,
  mongooseSessionAls,
} from '@repo/db-mongoose';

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

const MONGOOSE_CONNECTION = Symbol('MONGOOSE_CONNECTION');

const providers: Provider[] = [
  {
    provide: MONGOOSE_CONNECTION,
    inject: [EnvService],
    useFactory: async (env: EnvService): Promise<Connection> => {
      const url = env.get('MONGO_URL');
      if (!url) {
        throw new Error('MONGO_URL is not set (should have been validated)');
      }
      const connection = mongoose.createConnection(url);
      await connection.asPromise();
      return connection;
    },
  },
  {
    provide: USER_REPOSITORY,
    inject: [MONGOOSE_CONNECTION],
    useFactory: (connection: Connection) =>
      new MongooseUserRepository(connection, mongooseSessionAls),
  },
  {
    provide: ORGANIZATION_REPOSITORY,
    inject: [MONGOOSE_CONNECTION],
    useFactory: (connection: Connection) =>
      new MongooseOrganizationRepository(connection, mongooseSessionAls),
  },
  {
    provide: MEMBERSHIP_REPOSITORY,
    inject: [MONGOOSE_CONNECTION],
    useFactory: (connection: Connection) =>
      new MongooseMembershipRepository(connection, mongooseSessionAls),
  },
  {
    provide: SESSION_REPOSITORY,
    inject: [MONGOOSE_CONNECTION],
    useFactory: (connection: Connection) =>
      new MongooseSessionRepository(connection, mongooseSessionAls),
  },
  {
    provide: API_KEY_REPOSITORY,
    inject: [MONGOOSE_CONNECTION],
    useFactory: (connection: Connection) =>
      new MongooseApiKeyRepository(connection, mongooseSessionAls),
  },
  {
    provide: VERIFICATION_TOKEN_REPOSITORY,
    inject: [MONGOOSE_CONNECTION],
    useFactory: (connection: Connection) =>
      new MongooseVerificationTokenRepository(connection, mongooseSessionAls),
  },
  {
    provide: UNIT_OF_WORK,
    inject: [MONGOOSE_CONNECTION],
    useFactory: (connection: Connection) =>
      new MongooseUnitOfWork(connection, mongooseSessionAls),
  },
  {
    provide: AUDIT_EVENT_REPOSITORY,
    inject: [MONGOOSE_CONNECTION],
    useFactory: (connection: Connection) =>
      new MongooseAuditEventRepository(connection, mongooseSessionAls),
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
export class MongooseInfraModule
  implements OnModuleInit, OnApplicationShutdown
{
  async onModuleInit(): Promise<void> {
    // Connection is established in the factory above.
  }

  async onApplicationShutdown(): Promise<void> {
    // Connection cleanup happens when the Nest app closes the module.
  }
}
