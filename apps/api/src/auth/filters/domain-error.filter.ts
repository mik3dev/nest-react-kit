import {
  ArgumentsHost,
  Catch,
  type ExceptionFilter,
} from '@nestjs/common';
import type { Response } from 'express';

import {
  AlreadyOwnerError,
  ApiKeyExpiredError,
  ApiKeyRevokedError,
  CannotDeleteAccountLastOwnerError,
  CannotModifyPersonalOrganizationError,
  CannotRemoveLastOwnerError,
  DomainError,
  EmailAlreadyInUseError,
  EmailAlreadyRegisteredError,
  EmailNotVerifiedError,
  InsufficientPermissionsError,
  InsufficientScopeError,
  InvalidCredentialsError,
  InvitationAlreadyConsumedError,
  InvitationNotFoundError,
  IpNotAllowedError,
  NotAMemberError,
  OrganizationSlugTakenError,
  SameEmailError,
  TokenAlreadyConsumedError,
  TokenExpiredError,
  TokenNotFoundError,
  UserLockedError,
} from '@repo/core';

interface MappedResponse {
  status: number;
  body: Record<string, unknown>;
}

@Catch(DomainError)
export class DomainErrorFilter implements ExceptionFilter {
  catch(error: DomainError, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const { status, body } = this.map(error);
    response.status(status).json(body);
  }

  private map(error: DomainError): MappedResponse {
    if (error instanceof InvalidCredentialsError) {
      return { status: 401, body: { error: 'invalid_credentials' } };
    }
    if (error instanceof UserLockedError) {
      return {
        status: 423,
        body: {
          error: 'account_locked',
          unlockAt: error.unlockAt.toISOString(),
        },
      };
    }
    if (error instanceof EmailAlreadyRegisteredError) {
      return { status: 409, body: { error: 'email_already_registered' } };
    }
    if (error instanceof EmailNotVerifiedError) {
      return { status: 403, body: { error: 'email_not_verified' } };
    }
    if (error instanceof TokenExpiredError) {
      return { status: 410, body: { error: 'token_expired' } };
    }
    if (error instanceof TokenAlreadyConsumedError) {
      return { status: 410, body: { error: 'token_already_consumed' } };
    }
    if (error instanceof TokenNotFoundError) {
      return { status: 410, body: { error: 'token_not_found' } };
    }
    if (error instanceof InsufficientScopeError) {
      return {
        status: 403,
        body: { error: 'insufficient_scope', required: error.required },
      };
    }
    if (error instanceof NotAMemberError) {
      return { status: 403, body: { error: 'not_a_member' } };
    }
    if (error instanceof ApiKeyRevokedError) {
      return { status: 401, body: { error: 'api_key_revoked' } };
    }
    if (error instanceof ApiKeyExpiredError) {
      return { status: 401, body: { error: 'api_key_expired' } };
    }
    if (error instanceof IpNotAllowedError) {
      return { status: 403, body: { error: 'ip_not_allowed' } };
    }
    if (error instanceof OrganizationSlugTakenError) {
      return { status: 409, body: { error: 'organization_slug_taken' } };
    }
    if (error instanceof CannotRemoveLastOwnerError) {
      return { status: 409, body: { error: 'cannot_remove_last_owner' } };
    }
    if (error instanceof InsufficientPermissionsError) {
      return { status: 403, body: { error: 'insufficient_permissions' } };
    }
    if (error instanceof CannotModifyPersonalOrganizationError) {
      return {
        status: 422,
        body: { error: 'cannot_modify_personal_organization' },
      };
    }
    if (error instanceof InvitationNotFoundError) {
      return { status: 404, body: { error: 'invitation_not_found' } };
    }
    if (error instanceof InvitationAlreadyConsumedError) {
      return { status: 410, body: { error: 'invitation_already_consumed' } };
    }
    if (error instanceof SameEmailError) {
      return { status: 422, body: { error: 'same_email' } };
    }
    if (error instanceof EmailAlreadyInUseError) {
      return { status: 409, body: { error: 'email_already_in_use' } };
    }
    if (error instanceof CannotDeleteAccountLastOwnerError) {
      return {
        status: 409,
        body: {
          error: 'cannot_delete_account_last_owner',
          details: { organizations: error.organizations },
        },
      };
    }
    if (error instanceof AlreadyOwnerError) {
      return { status: 422, body: { error: 'already_owner' } };
    }
    return { status: 500, body: { error: error.code } };
  }
}
