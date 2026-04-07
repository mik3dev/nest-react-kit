import { describe, expect, it } from 'vitest';
import { UserNotFoundError } from '@repo/core';
import { buildTestEnv } from '../doubles/build-test-env.js';
import { CreateOrganization } from '../../src/use-cases/create-organization.js';

async function setup() {
  const env = buildTestEnv();
  const user = await env.users.create({
    email: 'miguel@example.com',
    hashedPassword: 'fake:pw',
    name: 'Miguel',
    emailVerifiedAt: null,
    failedLoginAttempts: 0,
    lockedUntil: null,
  });
  const useCase = new CreateOrganization(
    {
      users: env.users,
      organizations: env.organizations,
      memberships: env.memberships,
      uow: env.uow,
    },
    {},
    {},
  );
  return { env, useCase, user };
}

describe('CreateOrganization', () => {
  it('creates a non-personal organization and owner membership', async () => {
    const { env, useCase, user } = await setup();
    const { organization, membership } = await useCase.execute({
      userId: user.id,
      name: 'Acme Corp',
    });

    expect(organization.name).toBe('Acme Corp');
    expect(organization.slug).toBe('acme-corp');
    expect(organization.isPersonal).toBe(false);
    expect(membership.userId).toBe(user.id);
    expect(membership.organizationId).toBe(organization.id);
    expect(membership.role).toBe('owner');

    expect(env.organizations.organizations.size).toBe(1);
    expect(env.memberships.memberships.size).toBe(1);
  });

  it('generates a unique slug when the first choice is taken', async () => {
    const { env, useCase, user } = await setup();
    await useCase.execute({ userId: user.id, name: 'Acme Corp' });
    const { organization } = await useCase.execute({
      userId: user.id,
      name: 'Acme Corp',
    });
    expect(organization.slug).toBe('acme-corp-2');
    expect(env.organizations.organizations.size).toBe(2);
  });

  it('falls back to "workspace" when name produces an empty slug', async () => {
    const { useCase, user } = await setup();
    const { organization } = await useCase.execute({
      userId: user.id,
      name: '!!!',
    });
    expect(organization.slug).toBe('workspace');
  });

  it('throws UserNotFoundError when actor user is missing', async () => {
    const { useCase } = await setup();
    await expect(
      useCase.execute({ userId: 'nope', name: 'X' }),
    ).rejects.toBeInstanceOf(UserNotFoundError);
  });
});
