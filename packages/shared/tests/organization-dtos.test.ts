import { describe, expect, it } from 'vitest';
import {
  AcceptInvitationDto,
  CreateApiKeyDto,
  CreateInvitationDto,
  CreateOrganizationDto,
  UpdateMemberRoleDto,
} from '../src/index.js';

describe('CreateOrganizationDto', () => {
  it('accepts a valid name', () => {
    expect(CreateOrganizationDto.parse({ name: 'Acme' }).name).toBe('Acme');
  });

  it('rejects an empty name', () => {
    expect(() => CreateOrganizationDto.parse({ name: '' })).toThrow();
  });
});

describe('UpdateMemberRoleDto', () => {
  it('accepts a valid role', () => {
    expect(UpdateMemberRoleDto.parse({ role: 'admin' }).role).toBe('admin');
  });

  it('rejects an unknown role', () => {
    expect(() => UpdateMemberRoleDto.parse({ role: 'superadmin' })).toThrow();
  });
});

describe('CreateInvitationDto', () => {
  it('accepts a valid payload', () => {
    const parsed = CreateInvitationDto.parse({
      email: 'new@example.com',
      role: 'member',
    });
    expect(parsed.email).toBe('new@example.com');
    expect(parsed.role).toBe('member');
  });

  it('normalises the email to lowercase', () => {
    expect(
      CreateInvitationDto.parse({
        email: 'NEW@Example.COM',
        role: 'admin',
      }).email,
    ).toBe('new@example.com');
  });

  it('rejects invalid email', () => {
    expect(() =>
      CreateInvitationDto.parse({ email: 'not-an-email', role: 'admin' }),
    ).toThrow();
  });

  it('rejects unknown role', () => {
    expect(() =>
      CreateInvitationDto.parse({ email: 'x@y.com', role: 'superadmin' }),
    ).toThrow();
  });
});

describe('AcceptInvitationDto', () => {
  it('accepts the existing-user mode', () => {
    const parsed = AcceptInvitationDto.parse({
      tokenPlain: 'abc',
      mode: 'existing-user',
    });
    expect(parsed.mode).toBe('existing-user');
  });

  it('accepts the register mode with name + password', () => {
    const parsed = AcceptInvitationDto.parse({
      tokenPlain: 'abc',
      mode: 'register',
      name: 'New',
      password: 'correct-horse',
    });
    expect(parsed.mode).toBe('register');
  });

  it('rejects register mode without password', () => {
    expect(() =>
      AcceptInvitationDto.parse({
        tokenPlain: 'abc',
        mode: 'register',
        name: 'New',
      }),
    ).toThrow();
  });
});

describe('CreateApiKeyDto', () => {
  it('accepts a minimal payload', () => {
    const parsed = CreateApiKeyDto.parse({ name: 'Backend' });
    expect(parsed.name).toBe('Backend');
    expect(parsed.scopes).toEqual([]);
    expect(parsed.ipAllowlist).toEqual([]);
    expect(parsed.expiresAt).toBeNull();
  });

  it('accepts full payload with scopes and ipAllowlist', () => {
    const parsed = CreateApiKeyDto.parse({
      name: 'Backend',
      scopes: ['orders:read', 'orders:write'],
      ipAllowlist: ['10.0.0.1'],
      expiresAt: '2099-01-01T00:00:00.000Z',
    });
    expect(parsed.scopes).toEqual(['orders:read', 'orders:write']);
    expect(parsed.ipAllowlist).toEqual(['10.0.0.1']);
    expect(parsed.expiresAt).toBeInstanceOf(Date);
  });

  it('rejects empty name', () => {
    expect(() => CreateApiKeyDto.parse({ name: '' })).toThrow();
  });
});
