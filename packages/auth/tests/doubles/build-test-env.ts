import { CollectingEmailSender } from './collecting-email-sender.js';
import { DeterministicTokenGenerator } from './deterministic-token-generator.js';
import { FakePasswordHasher } from './fake-password-hasher.js';
import { FixedClock } from './fixed-clock.js';
import { InMemoryApiKeyRepository } from './in-memory-api-key-repository.js';
import { InMemoryAuditEventRepository } from './in-memory-audit-event-repository.js';
import { InMemoryMembershipRepository } from './in-memory-membership-repository.js';
import { InMemoryOrganizationRepository } from './in-memory-organization-repository.js';
import { InMemorySessionRepository } from './in-memory-session-repository.js';
import { InMemoryUnitOfWork } from './in-memory-unit-of-work.js';
import { InMemoryUserRepository } from './in-memory-user-repository.js';
import { InMemoryVerificationTokenRepository } from './in-memory-verification-token-repository.js';
import { SequenceIdGenerator } from './sequence-id-generator.js';

export interface TestEnv {
  users: InMemoryUserRepository;
  organizations: InMemoryOrganizationRepository;
  memberships: InMemoryMembershipRepository;
  sessions: InMemorySessionRepository;
  apiKeys: InMemoryApiKeyRepository;
  verificationTokens: InMemoryVerificationTokenRepository;
  auditEvents: InMemoryAuditEventRepository;
  uow: InMemoryUnitOfWork;
  hasher: FakePasswordHasher;
  tokens: DeterministicTokenGenerator;
  clock: FixedClock;
  ids: SequenceIdGenerator;
  emails: CollectingEmailSender;
}

export interface BuildTestEnvOptions {
  now?: Date;
  idPrefix?: string;
}

export function buildTestEnv(options: BuildTestEnvOptions = {}): TestEnv {
  const now = options.now ?? new Date('2026-04-07T12:00:00.000Z');
  return {
    users: new InMemoryUserRepository(),
    organizations: new InMemoryOrganizationRepository(),
    memberships: new InMemoryMembershipRepository(),
    sessions: new InMemorySessionRepository(),
    apiKeys: new InMemoryApiKeyRepository(),
    verificationTokens: new InMemoryVerificationTokenRepository(),
    auditEvents: new InMemoryAuditEventRepository(),
    uow: new InMemoryUnitOfWork(),
    hasher: new FakePasswordHasher(),
    tokens: new DeterministicTokenGenerator(),
    clock: new FixedClock(now),
    ids: new SequenceIdGenerator(options.idPrefix ?? 'id'),
    emails: new CollectingEmailSender(),
  };
}
