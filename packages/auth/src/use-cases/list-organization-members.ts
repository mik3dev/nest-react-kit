import {
  NotAMemberError,
  type Id,
  type Membership,
  type MembershipRepository,
  type Timestamp,
  type UserRepository,
} from '@repo/core';

export interface MemberWithUser {
  membership: Membership;
  user: {
    id: Id;
    email: string;
    name: string;
    emailVerifiedAt: Timestamp | null;
  };
}

export interface ListOrganizationMembersRepos {
  memberships: MembershipRepository;
  users: UserRepository;
}

export type ListOrganizationMembersPorts = Record<string, never>;
export type ListOrganizationMembersConfig = Record<string, never>;

export interface ListOrganizationMembersInput {
  actorUserId: Id;
  organizationId: Id;
}

export interface ListOrganizationMembersOutput {
  members: MemberWithUser[];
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

    const membersWithUsers = await Promise.all(
      memberships.map(async (membership) => {
        const user = await this.repos.users.findById(membership.userId);
        if (!user) return null;
        return {
          membership,
          user: {
            id: user.id,
            email: user.email,
            name: user.name,
            emailVerifiedAt: user.emailVerifiedAt,
          },
        };
      }),
    );

    const members = membersWithUsers.filter(
      (m): m is MemberWithUser => m !== null,
    );

    return { members };
  }
}
