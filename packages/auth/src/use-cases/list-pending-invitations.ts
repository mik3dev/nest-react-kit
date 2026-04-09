import {
  InsufficientPermissionsError,
  NotAMemberError,
  type Clock,
  type Id,
  type MembershipRepository,
  type Role,
  type Timestamp,
  type VerificationTokenRepository,
} from '@repo/core';

export interface PendingInvitation {
  id: Id;
  email: string;
  role: Role;
  inviterUserId: Id;
  expiresAt: Timestamp;
  createdAt: Timestamp;
}

export interface ListPendingInvitationsInput {
  actorUserId: Id;
  organizationId: Id;
}

export interface ListPendingInvitationsOutput {
  invitations: PendingInvitation[];
}

export class ListPendingInvitations {
  constructor(
    private readonly repos: {
      memberships: MembershipRepository;
      verificationTokens: VerificationTokenRepository;
    },
    private readonly ports: { clock: Clock },
    private readonly _config: Record<string, never>,
  ) {}

  async execute(
    input: ListPendingInvitationsInput,
  ): Promise<ListPendingInvitationsOutput> {
    const actor = await this.repos.memberships.findByUserAndOrg(
      input.actorUserId,
      input.organizationId,
    );
    if (!actor) throw new NotAMemberError();
    if (actor.role !== 'owner' && actor.role !== 'admin') {
      throw new InsufficientPermissionsError();
    }

    const tokens =
      await this.repos.verificationTokens.listPendingByOrganizationAndPurpose(
        input.organizationId,
        'organization_invitation',
        this.ports.clock.now(),
      );

    const invitations: PendingInvitation[] = tokens
      .filter((t) => t.email !== null)
      .map((t) => {
        const meta = t.metadata as { role?: Role; inviterUserId?: Id };
        return {
          id: t.id,
          email: t.email as string,
          role: meta.role ?? 'member',
          inviterUserId: meta.inviterUserId ?? '',
          expiresAt: t.expiresAt,
          createdAt: t.createdAt,
        };
      });

    return { invitations };
  }
}
