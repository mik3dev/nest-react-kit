import { Global, Module, type DynamicModule } from '@nestjs/common';

import { parseEnv, type Env } from './env.schema.js';
import { EnvService } from './env.service.js';

@Global()
@Module({})
export class ConfigModule {
  static forRoot(): DynamicModule {
    const env: Env = parseEnv(process.env as Record<string, string | undefined>);
    const service = new EnvService(env);
    return {
      module: ConfigModule,
      providers: [
        { provide: EnvService, useValue: service },
      ],
      exports: [EnvService],
    };
  }
}
