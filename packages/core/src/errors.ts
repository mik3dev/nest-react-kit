export abstract class DomainError extends Error {
  abstract readonly code: string;
  constructor(message?: string) {
    super(message);
    this.name = this.constructor.name;
  }
}

export class InvalidCredentialsError extends DomainError {
  readonly code = 'invalid_credentials';
}
export class EmailAlreadyRegisteredError extends DomainError {
  readonly code = 'email_already_registered';
}
export class UserNotFoundError extends DomainError {
  readonly code = 'user_not_found';
}
export class UserLockedError extends DomainError {
  readonly code = 'account_locked';
  constructor(public readonly unlockAt: Date) {
    super('Account locked');
  }
}
export class EmailNotVerifiedError extends DomainError {
  readonly code = 'email_not_verified';
}
export class TokenExpiredError extends DomainError {
  readonly code = 'token_expired';
}
export class TokenAlreadyConsumedError extends DomainError {
  readonly code = 'token_already_consumed';
}
export class TokenNotFoundError extends DomainError {
  readonly code = 'token_not_found';
}
export class NotAMemberError extends DomainError {
  readonly code = 'not_a_member';
}
export class InsufficientScopeError extends DomainError {
  readonly code = 'insufficient_scope';
  constructor(public readonly required: string) {
    super(`Missing scope: ${required}`);
  }
}
export class ApiKeyRevokedError extends DomainError {
  readonly code = 'api_key_revoked';
}
export class ApiKeyExpiredError extends DomainError {
  readonly code = 'api_key_expired';
}
export class IpNotAllowedError extends DomainError {
  readonly code = 'ip_not_allowed';
}
export class OrganizationSlugTakenError extends DomainError {
  readonly code = 'organization_slug_taken';
}
export class CannotRemoveLastOwnerError extends DomainError {
  readonly code = 'cannot_remove_last_owner';
}
export class SessionNotFoundError extends DomainError {
  readonly code = 'session_not_found';
}
export class SessionExpiredError extends DomainError {
  readonly code = 'session_expired';
}
export class OrganizationNotFoundError extends DomainError {
  readonly code = 'organization_not_found';
}
export class InsufficientPermissionsError extends DomainError {
  readonly code = 'insufficient_permissions';
}
export class CannotModifyPersonalOrganizationError extends DomainError {
  readonly code = 'cannot_modify_personal_organization';
}
export class InvitationNotFoundError extends DomainError {
  readonly code = 'invitation_not_found';
}
export class InvitationAlreadyConsumedError extends DomainError {
  readonly code = 'invitation_already_consumed';
}
export class SameEmailError extends DomainError {
  readonly code = 'same_email';
}
export class EmailAlreadyInUseError extends DomainError {
  readonly code = 'email_already_in_use';
}
export class TokenRevokedError extends DomainError {
  readonly code = 'token_revoked';
}
export class CannotDeleteAccountLastOwnerError extends DomainError {
  readonly code = 'cannot_delete_account_last_owner';
  constructor(
    public readonly organizations: Array<{
      organizationId: string;
      organizationName: string;
    }>,
  ) {
    super('User is the sole owner of one or more organizations');
  }
}
export class AlreadyOwnerError extends DomainError {
  readonly code = 'already_owner';
}
