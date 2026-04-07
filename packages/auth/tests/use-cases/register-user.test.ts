import { describe, expect, it } from 'vitest';
import { EmailAlreadyRegisteredError } from '@repo/core';
import { buildTestEnv } from '../doubles/build-test-env.js';
import { RegisterUser } from '../../src/use-cases/register-user.js';

function makeUseCase(env = buildTestEnv()) {
  const useCase = new RegisterUser(
    {
      users: env.users,
      organizations: env.organizations,
      memberships: env.memberships,
      uow: env.uow,
    },
    { hasher: env.hasher, clock: env.clock },
    {},
  );
  return { env, useCase };
}

describe('RegisterUser', () => {
  it('creates a user, personal organization and owner membership', async () => {
    const { env, useCase } = makeUseCase();
    const { user, organization, membership } = await useCase.execute({
      email: 'Miguel@Example.com',
      password: 'correct-horse-battery',
      name: 'Miguel',
    });

    expect(user.email).toBe('miguel@example.com');
    expect(user.name).toBe('Miguel');
    expect(user.hashedPassword).toBe('fake:correct-horse-battery');
    expect(user.emailVerifiedAt).toBeNull();
    expect(user.failedLoginAttempts).toBe(0);
    expect(user.lockedUntil).toBeNull();

    expect(organization.isPersonal).toBe(true);
    expect(organization.name).toBe("Miguel's workspace");
    expect(organization.slug).toMatch(/^miguel/);

    expect(membership.userId).toBe(user.id);
    expect(membership.organizationId).toBe(organization.id);
    expect(membership.role).toBe('owner');

    expect(env.users.users.size).toBe(1);
    expect(env.organizations.organizations.size).toBe(1);
    expect(env.memberships.memberships.size).toBe(1);
  });

  it('normalises the email to lowercase before storing', async () => {
    const { env, useCase } = makeUseCase();
    await useCase.execute({
      email: 'UPPER@Example.COM',
      password: 'pw-at-least-8',
      name: 'Upper',
    });
    const stored = await env.users.findByEmail('upper@example.com');
    expect(stored).not.toBeNull();
  });

  it('rejects a duplicate email', async () => {
    const { useCase } = makeUseCase();
    await useCase.execute({
      email: 'dup@example.com',
      password: 'pw-at-least-8',
      name: 'Dup',
    });
    await expect(
      useCase.execute({
        email: 'dup@example.com',
        password: 'another-pw',
        name: 'Dup 2',
      }),
    ).rejects.toBeInstanceOf(EmailAlreadyRegisteredError);
  });

  it('rejects a duplicate email even when case differs', async () => {
    const { useCase } = makeUseCase();
    await useCase.execute({
      email: 'dup@example.com',
      password: 'pw-at-least-8',
      name: 'Dup',
    });
    await expect(
      useCase.execute({
        email: 'DUP@example.com',
        password: 'other-pw',
        name: 'Dup 2',
      }),
    ).rejects.toBeInstanceOf(EmailAlreadyRegisteredError);
  });

  it('generates unique slugs when the first choice is taken', async () => {
    const { env, useCase } = makeUseCase();
    await useCase.execute({
      email: 'miguel@one.com',
      password: 'pw-at-least-8',
      name: 'Miguel',
    });
    await useCase.execute({
      email: 'miguel@two.com',
      password: 'pw-at-least-8',
      name: 'Miguel',
    });
    const slugs = Array.from(env.organizations.organizations.values()).map(
      (o) => o.slug,
    );
    expect(new Set(slugs).size).toBe(2);
  });
});
