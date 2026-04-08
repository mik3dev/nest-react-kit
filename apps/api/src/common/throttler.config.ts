import { seconds, type ThrottlerModuleOptions } from '@nestjs/throttler';

export const throttlerOptions: ThrottlerModuleOptions = {
  throttlers: [
    { name: 'short', ttl: seconds(60), limit: 60 },
    { name: 'hour', ttl: seconds(60 * 60), limit: 100 },
  ],
};
