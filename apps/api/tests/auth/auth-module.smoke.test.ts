import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Test, type TestingModule } from '@nestjs/testing';
import {
  AcceptInvitation,
  AuthenticateApiKey,
  ChangePassword,
  ConfirmEmailVerification,
  ConsumeMagicLink,
  ConsumePasswordReset,
  CreateOrganization,
  InviteToOrganization,
  IssueApiKey,
  ListApiKeys,
  ListOrganizationMembers,
  ListUserSessions,
  LoginWithPassword,
  Logout,
  LogoutAllSessions,
  RefreshSession,
  RegisterUser,
  RemoveMember,
  RequestEmailVerification,
  RequestMagicLink,
  RequestPasswordReset,
  RevokeApiKey,
  SwitchCurrentOrganization,
  UpdateMemberRole,
  UpdateUserProfile,
} from '@repo/auth';

const REQUIRED_ENV: Record<string, string> = {
  NODE_ENV: 'test',
  API_PORT: '3000',
  API_URL: 'http://localhost:3000',
  APP_URL: 'http://localhost:5173',
  CORS_ORIGINS: 'http://localhost:5173',
  DB_DRIVER: 'prisma',
  DB_PROVIDER: 'sqlite',
  DATABASE_URL: 'file:./test-smoke.db',
  JWT_ACCESS_SECRET: 'x'.repeat(32),
  JWT_ACCESS_TTL_SECONDS: '900',
  SESSION_REFRESH_TTL_DAYS: '30',
  PASSWORD_MIN_LENGTH: '8',
  MAX_FAILED_LOGIN_ATTEMPTS: '5',
  LOCKOUT_MINUTES: '15',
  MAGIC_LINK_TTL_MINUTES: '15',
  PASSWORD_RESET_TTL_MINUTES: '30',
  EMAIL_VERIFICATION_TTL_HOURS: '24',
  INVITATION_TTL_DAYS: '7',
  EMAIL_DRIVER: 'console',
  EMAIL_FROM: 'nest-react-kit <no-reply@localhost>',
  EMAIL_APP_NAME: 'nest-react-kit',
};

const ALL_USE_CASES = [
  RegisterUser,
  LoginWithPassword,
  RefreshSession,
  Logout,
  LogoutAllSessions,
  ChangePassword,
  RequestMagicLink,
  ConsumeMagicLink,
  RequestEmailVerification,
  ConfirmEmailVerification,
  RequestPasswordReset,
  ConsumePasswordReset,
  CreateOrganization,
  SwitchCurrentOrganization,
  InviteToOrganization,
  AcceptInvitation,
  UpdateMemberRole,
  RemoveMember,
  ListOrganizationMembers,
  IssueApiKey,
  RevokeApiKey,
  ListApiKeys,
  AuthenticateApiKey,
  UpdateUserProfile,
  ListUserSessions,
] as const;

describe('AuthModule resolution', () => {
  let moduleRef: TestingModule;
  let originalEnv: NodeJS.ProcessEnv;

  beforeAll(async () => {
    originalEnv = { ...process.env };
    Object.assign(process.env, REQUIRED_ENV);
    // Dynamic import so that AppModule (and ConfigModule.forRoot()) is evaluated
    // only after the required env vars are set in process.env.
    const { AppModule } = await import('../../src/app.module.js');
    moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
  });

  afterAll(async () => {
    if (moduleRef) await moduleRef.close();
    process.env = originalEnv;
  });

  it('exposes all 25 use case classes from the DI container', () => {
    expect(ALL_USE_CASES).toHaveLength(25);
    for (const UseCase of ALL_USE_CASES) {
      const instance = moduleRef.get(UseCase);
      expect(instance).toBeInstanceOf(UseCase);
    }
  });

  it.each(ALL_USE_CASES.map((u) => [u.name, u] as const))(
    'resolves %s as a singleton',
    (_name, UseCase) => {
      const a = moduleRef.get(UseCase);
      const b = moduleRef.get(UseCase);
      expect(a).toBe(b);
    },
  );
});
