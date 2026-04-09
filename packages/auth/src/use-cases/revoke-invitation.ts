import {
  InsufficientPermissionsError,
  InvitationAlreadyConsumedError,
  InvitationNotFoundError,
  NotAMemberError,
  type AuditEventRepository,
  type Clock,
  type Id,
  type MembershipRepository,
  type VerificationTokenRepository,
} from '@repo/core';

export interface RevokeInvitationInput {
  actorUserId: Id;
  organizationId: Id;
  invitationId: Id;
}

export class RevokeInvitation {
  constructor(
    private readonly repos: {
      memberships: MembershipRepository;
      verificationTokens: VerificationTokenRepository;
      auditEvents: AuditEventRepository;
    },
    private readonly ports: { clock: Clock },
    private readonly _config: Record<string, never>,
  ) {}

  async execute(input: RevokeInvitationInput): Promise<void> {
    const actor = await this.repos.memberships.findByUserAndOrg(
      input.actorUserId,
      input.organizationId,
    );
    if (!actor) throw new NotAMemberError();
    if (actor.role !== 'owner' && actor.role !== 'admin') {
      throw new InsufficientPermissionsError();
    }

    const token = await this.repos.verificationTokens.findById(
      input.invitationId,
    );
    if (!token || token.purpose !== 'organization_invitation') {
      throw new InvitationNotFoundError();
    }
    if (token.organizationId !== input.organizationId) {
      throw new InvitationNotFoundError(); // scope leak guard
    }
    if (token.consumedAt !== null) {
      throw new InvitationAlreadyConsumedError();
    }
    if (token.revokedAt !== null) {
      return; // idempotent
    }

    await this.repos.verificationTokens.revoke(
      input.invitationId,
      this.ports.clock.now(),
    );

    await this.repos.auditEvents.create({
      action: 'invitation.revoked',
      actorType: 'user',
      actorId: input.actorUserId,
      organizationId: input.organizationId,
      targetType: 'invitation',
      targetId: input.invitationId,
      metadata: {
        invitationId: input.invitationId,
        email: token.email ?? null,
      },
      ip: null,
    });
  }
}
