import {
  CannotRemoveLastOwnerError,
  NotAMemberError,
  type AuditEventRepository,
  type Id,
  type MembershipRepository,
} from '@repo/core';

export interface RemoveMemberRepos {
  memberships: MembershipRepository;
  auditEvents: AuditEventRepository;
}

export type RemoveMemberPorts = Record<string, never>;
export type RemoveMemberConfig = Record<string, never>;

export interface RemoveMemberInput {
  actorUserId: Id;
  organizationId: Id;
  membershipId: Id;
}

export class RemoveMember {
  constructor(
    private readonly repos: RemoveMemberRepos,
    private readonly _ports: RemoveMemberPorts,
    private readonly _config: RemoveMemberConfig,
  ) {}

  async execute(input: RemoveMemberInput): Promise<void> {
    const actorMembership = await this.repos.memberships.findByUserAndOrg(
      input.actorUserId,
      input.organizationId,
    );
    if (
      !actorMembership ||
      (actorMembership.role !== 'owner' && actorMembership.role !== 'admin')
    ) {
      throw new NotAMemberError();
    }

    const target = await this.repos.memberships.findById(input.membershipId);
    if (!target || target.organizationId !== input.organizationId) {
      throw new NotAMemberError();
    }

    if (target.role === 'owner') {
      const ownerCount = await this.repos.memberships.countOwners(
        input.organizationId,
      );
      if (ownerCount <= 1) throw new CannotRemoveLastOwnerError();
    }

    const removedUserId = target.userId;
    await this.repos.memberships.delete(target.id);

    await this.repos.auditEvents.create({
      action: 'member.removed',
      actorType: 'user',
      actorId: input.actorUserId,
      organizationId: input.organizationId,
      targetType: 'membership',
      targetId: target.id,
      metadata: { membershipId: target.id, removedUserId },
      ip: null,
    });
  }
}
