import { describe, it, expectTypeOf } from 'vitest';
import type {
  User,
  Organization,
  Membership,
  Role,
  Session,
  ApiKey,
  VerificationToken,
  VerificationPurpose,
  UserRepository,
  OrganizationRepository,
  MembershipRepository,
  SessionRepository,
  ApiKeyRepository,
  VerificationTokenRepository,
  UnitOfWork,
  TransactionContext,
  PasswordHasher,
  TokenGenerator,
  GeneratedToken,
  IdGenerator,
  Id,
  Clock,
  Timestamp,
} from '../src/index.js';

describe('type smoke', () => {
  it('all types are importable from the barrel', () => {
    expectTypeOf<Id>().toEqualTypeOf<string>();
    expectTypeOf<Timestamp>().toEqualTypeOf<Date>();
    expectTypeOf<Role>().toEqualTypeOf<'owner' | 'admin' | 'member'>();
    expectTypeOf<VerificationPurpose>().toEqualTypeOf<
      'email_verification' | 'password_reset' | 'magic_link' | 'organization_invitation'
    >();
  });

  it('entity and repository types are usable', () => {
    expectTypeOf<User>().toBeObject();
    expectTypeOf<Organization>().toBeObject();
    expectTypeOf<Membership>().toBeObject();
    expectTypeOf<Session>().toBeObject();
    expectTypeOf<ApiKey>().toBeObject();
    expectTypeOf<VerificationToken>().toBeObject();
    expectTypeOf<UserRepository>().toBeObject();
    expectTypeOf<OrganizationRepository>().toBeObject();
    expectTypeOf<MembershipRepository>().toBeObject();
    expectTypeOf<SessionRepository>().toBeObject();
    expectTypeOf<ApiKeyRepository>().toBeObject();
    expectTypeOf<VerificationTokenRepository>().toBeObject();
    expectTypeOf<UnitOfWork>().toBeObject();
    expectTypeOf<TransactionContext>().toBeObject();
    expectTypeOf<PasswordHasher>().toBeObject();
    expectTypeOf<TokenGenerator>().toBeObject();
    expectTypeOf<GeneratedToken>().toBeObject();
    expectTypeOf<IdGenerator>().toBeObject();
    expectTypeOf<Clock>().toBeObject();
  });
});
