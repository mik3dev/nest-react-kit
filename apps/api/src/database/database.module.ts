import { Global, Module, type DynamicModule } from '@nestjs/common';

import { MongooseInfraModule } from './mongoose-infra.module.js';
import { PrismaInfraModule } from './prisma-infra.module.js';

@Global()
@Module({})
export class DatabaseModule {
  static forRoot(): DynamicModule {
    const driver = process.env.DB_DRIVER;
    const infraModule =
      driver === 'mongoose' ? MongooseInfraModule : PrismaInfraModule;

    return {
      module: DatabaseModule,
      imports: [infraModule],
      exports: [infraModule],
    };
  }
}
