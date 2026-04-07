import {
  CannotRemoveLastOwnerError,
  NotAMemberError,
  type Id,
  type MembershipRepository,
  type Role,
} from '@repo/core';

export interface UpdateMemberRoleRepos {
  memberships: MembershipRepository;
}

export type UpdateMemberRolePorts = Record<string, never>;
export type UpdateMemberRoleConfig = Record<string, never>;

export interface UpdateMemberRoleInput {
  actorUserId: Id;
  organizationId: Id;
  membershipId: Id;
  role: Role;
}

export class UpdateMemberRole {
  constructor(
    private readonly repos: UpdateMemberRoleRepos,
    private readonly _ports: UpdateMemberRolePorts,
    private readonly _config: UpdateMemberRoleConfig,
  ) {}

  async execute(input: UpdateMemberRoleInput): Promise<void> {
    const actorMembership = await this.repos.memberships.findByUserAndOrg(
      input.actorUserId,
      input.organizationId,
    );
    if (!actorMembership || actorMembership.role !== 'owner') {
      throw new NotAMemberError();
    }

    const target = await this.repos.memberships.findById(input.membershipId);
    if (!target || target.organizationId !== input.organizationId) {
      throw new NotAMemberError();
    }

    if (target.role === 'owner' && input.role !== 'owner') {
      const ownerCount = await this.repos.memberships.countOwners(
        input.organizationId,
      );
      if (ownerCount <= 1) throw new CannotRemoveLastOwnerError();
    }

    await this.repos.memberships.updateRole(target.id, input.role);
  }
}
