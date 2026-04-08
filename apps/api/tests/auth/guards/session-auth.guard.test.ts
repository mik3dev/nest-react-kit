import { describe, expect, it, vi } from 'vitest';
import { Reflector } from '@nestjs/core';
import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import type { Session, SessionRepository, MembershipRepository } from '@repo/core';

import { JwtAccessTokenSigner } from '../../../src/infra/tokens/jwt-access-token-signer.js';
import { SessionAuthGuard } from '../../../src/auth/guards/session-auth.guard.js';
import { IS_PUBLIC_KEY } from '../../../src/auth/decorators/public.decorator.js';

function makeContext(cookieHeader?: string, handler: unknown = {}, cls: unknown = {}): ExecutionContext {
  const request: Record<string, unknown> = {
    headers: cookieHeader ? { cookie: cookieHeader } : {},
  };
  return {
    switchToHttp: () => ({
      getRequest: () => request,
      getResponse: () => ({}),
      getNext: () => () => {},
    }),
    getHandler: () => handler,
    getClass: () => cls,
  } as unknown as ExecutionContext;
}

function fakeReflector(isPublic = false): Reflector {
  return {
    getAllAndOverride: () => (isPublic ? true : undefined),
  } as unknown as Reflector;
}

function fakeSessionRepo(session: Session | null): SessionRepository {
  return {
    findById: vi.fn().mockResolvedValue(session),
    create: vi.fn(),
    update: vi.fn(),
    touch: vi.fn(),
    delete: vi.fn(),
    deleteAllForUser: vi.fn(),
    listByUser: vi.fn(),
  };
}

function fakeMembershipRepo(role: 'owner' | 'admin' | 'member' = 'owner'): MembershipRepository {
  return {
    findById: vi.fn(),
    findByUserAndOrg: vi.fn().mockResolvedValue({
      id: 'm1',
      userId: 'u1',
      organizationId: 'o1',
      role,
      createdAt: new Date(),
    }),
    listByUser: vi.fn(),
    listByOrganization: vi.fn(),
    create: vi.fn(),
    updateRole: vi.fn(),
    delete: vi.fn(),
    countOwners: vi.fn(),
  };
}

const SECRET = 'x'.repeat(32);
const signer = new JwtAccessTokenSigner({
  secret: SECRET,
  ttlSeconds: 900,
  issuer: 'nrk-test',
});

async function issueValidToken(overrides: Partial<{ sub: string; sid: string; org: string }> = {}) {
  return signer.sign({
    sub: overrides.sub ?? 'u1',
    sid: overrides.sid ?? 's1',
    org: overrides.org ?? 'o1',
  });
}

function buildSession(overrides: Partial<Session> = {}): Session {
  return {
    id: 's1',
    userId: 'u1',
    currentOrganizationId: 'o1',
    hashedRefreshToken: 'h',
    userAgent: null,
    ip: null,
    expiresAt: new Date(Date.now() + 3600_000),
    createdAt: new Date(),
    lastUsedAt: new Date(),
    ...overrides,
  };
}

describe('SessionAuthGuard', () => {
  it('skips authentication when @Public is set and returns true', async () => {
    const guard = new SessionAuthGuard(
      fakeReflector(true),
      signer,
      fakeSessionRepo(null),
      fakeMembershipRepo(),
    );
    const ok = await guard.canActivate(makeContext(undefined));
    expect(ok).toBe(true);
  });

  it('throws UnauthorizedException when no cookie is present', async () => {
    const guard = new SessionAuthGuard(
      fakeReflector(false),
      signer,
      fakeSessionRepo(null),
      fakeMembershipRepo(),
    );
    await expect(guard.canActivate(makeContext(undefined))).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('throws when the cookie is present but no access_token is set', async () => {
    const guard = new SessionAuthGuard(
      fakeReflector(false),
      signer,
      fakeSessionRepo(null),
      fakeMembershipRepo(),
    );
    await expect(
      guard.canActivate(makeContext('other=1;')),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('throws when the JWT is invalid', async () => {
    const guard = new SessionAuthGuard(
      fakeReflector(false),
      signer,
      fakeSessionRepo(null),
      fakeMembershipRepo(),
    );
    await expect(
      guard.canActivate(makeContext('access_token=not-a-jwt')),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('throws when the JWT is valid but the session does not exist in DB', async () => {
    const token = await issueValidToken();
    const guard = new SessionAuthGuard(
      fakeReflector(false),
      signer,
      fakeSessionRepo(null),
      fakeMembershipRepo(),
    );
    await expect(
      guard.canActivate(makeContext(`access_token=${token}`)),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('throws when the session has expired even if the JWT is still valid', async () => {
    const token = await issueValidToken();
    const expired = buildSession({
      expiresAt: new Date(Date.now() - 1000),
    });
    const guard = new SessionAuthGuard(
      fakeReflector(false),
      signer,
      fakeSessionRepo(expired),
      fakeMembershipRepo(),
    );
    await expect(
      guard.canActivate(makeContext(`access_token=${token}`)),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('attaches a user Principal to the request on success', async () => {
    const token = await issueValidToken();
    const session = buildSession();
    const guard = new SessionAuthGuard(
      fakeReflector(false),
      signer,
      fakeSessionRepo(session),
      fakeMembershipRepo('admin'),
    );
    const ctx = makeContext(`access_token=${token}`);
    await guard.canActivate(ctx);
    const request = ctx.switchToHttp().getRequest() as Record<string, unknown>;
    expect(request.principal).toEqual({
      type: 'user',
      userId: 'u1',
      sessionId: 's1',
      organizationId: 'o1',
      role: 'admin',
    });
  });
});
