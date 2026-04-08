import { seconds, type ThrottlerModuleOptions } from '@nestjs/throttler';

export const throttlerOptions: ThrottlerModuleOptions = {
  // Skip throttling in test environments so integration tests can make
  // multiple requests without hitting rate limits.
  skipIf: () => process.env.NODE_ENV === 'test',
  throttlers: [
    { name: 'short', ttl: seconds(60), limit: 60 },
    { name: 'hour', ttl: seconds(60 * 60), limit: 100 },
  ],
};
