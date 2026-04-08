import { describe, expect, it, vi } from 'vitest';
import type { ArgumentsHost } from '@nestjs/common';
import {
  ApiKeyExpiredError,
  ApiKeyRevokedError,
  CannotRemoveLastOwnerError,
  DomainError,
  EmailAlreadyRegisteredError,
  EmailNotVerifiedError,
  InsufficientScopeError,
  InvalidCredentialsError,
  IpNotAllowedError,
  NotAMemberError,
  OrganizationSlugTakenError,
  TokenAlreadyConsumedError,
  TokenExpiredError,
  TokenNotFoundError,
  UserLockedError,
} from '@repo/core';

import { DomainErrorFilter } from '../../../src/auth/filters/domain-error.filter.js';

function makeHost(): {
  host: ArgumentsHost;
  status: ReturnType<typeof vi.fn>;
  json: ReturnType<typeof vi.fn>;
} {
  const status = vi.fn();
  const json = vi.fn();
  status.mockReturnValue({ json });
  const host: ArgumentsHost = {
    switchToHttp: () =>
      ({
        getResponse: () => ({ status }),
        getRequest: () => ({}),
        getNext: () => () => {},
      }) as never,
  } as unknown as ArgumentsHost;
  return { host, status, json };
}

describe('DomainErrorFilter', () => {
  const filter = new DomainErrorFilter();

  it.each([
    [new InvalidCredentialsError(), 401, { error: 'invalid_credentials' }],
    [
      new UserLockedError(new Date('2099-01-01T00:00:00.000Z')),
      423,
      {
        error: 'account_locked',
        unlockAt: '2099-01-01T00:00:00.000Z',
      },
    ],
    [
      new EmailAlreadyRegisteredError(),
      409,
      { error: 'email_already_registered' },
    ],
    [new EmailNotVerifiedError(), 403, { error: 'email_not_verified' }],
    [new TokenExpiredError(), 410, { error: 'token_expired' }],
    [new TokenAlreadyConsumedError(), 410, { error: 'token_already_consumed' }],
    [new TokenNotFoundError(), 410, { error: 'token_not_found' }],
    [
      new InsufficientScopeError('orders:write'),
      403,
      { error: 'insufficient_scope', required: 'orders:write' },
    ],
    [new NotAMemberError(), 403, { error: 'not_a_member' }],
    [new ApiKeyRevokedError(), 401, { error: 'api_key_revoked' }],
    [new ApiKeyExpiredError(), 401, { error: 'api_key_expired' }],
    [new IpNotAllowedError(), 403, { error: 'ip_not_allowed' }],
    [
      new OrganizationSlugTakenError(),
      409,
      { error: 'organization_slug_taken' },
    ],
    [
      new CannotRemoveLastOwnerError(),
      409,
      { error: 'cannot_remove_last_owner' },
    ],
  ] as const)(
    'maps %s to the correct HTTP response',
    (error, expectedStatus, expectedBody) => {
      const { host, status, json } = makeHost();
      filter.catch(error, host);
      expect(status).toHaveBeenCalledWith(expectedStatus);
      expect(json).toHaveBeenCalledWith(expectedBody);
    },
  );

  it('falls back to 500 for unknown DomainError subclasses', () => {
    class MysteryError extends DomainError {
      readonly code = 'mystery_error';
    }
    const { host, status, json } = makeHost();
    filter.catch(new MysteryError(), host);
    expect(status).toHaveBeenCalledWith(500);
    expect(json).toHaveBeenCalledWith({ error: 'mystery_error' });
  });
});
