import {
  NotAMemberError,
  type Id,
  type Membership,
  type MembershipRepository,
} from '@repo/core';

export interface ListOrganizationMembersRepos {
  memberships: MembershipRepository;
}

export type ListOrganizationMembersPorts = Record<string, never>;
export type ListOrganizationMembersConfig = Record<string, never>;

export interface ListOrganizationMembersInput {
  actorUserId: Id;
  organizationId: Id;
}

export interface ListOrganizationMembersOutput {
  memberships: Membership[];
}

export class ListOrganizationMembers {
  constructor(
    private readonly repos: ListOrganizationMembersRepos,
    private readonly _ports: ListOrganizationMembersPorts,
    private readonly _config: ListOrganizationMembersConfig,
  ) {}

  async execute(
    input: ListOrganizationMembersInput,
  ): Promise<ListOrganizationMembersOutput> {
    const actor = await this.repos.memberships.findByUserAndOrg(
      input.actorUserId,
      input.organizationId,
    );
    if (!actor) throw new NotAMemberError();

    const memberships = await this.repos.memberships.listByOrganization(
      input.organizationId,
    );
    return { memberships };
  }
}
