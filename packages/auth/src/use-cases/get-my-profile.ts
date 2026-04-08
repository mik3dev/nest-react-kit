import {
  UserNotFoundError,
  type Id,
  type Membership,
  type MembershipRepository,
  type Organization,
  type OrganizationRepository,
  type User,
  type UserRepository,
} from '@repo/core';

export interface GetMyProfileRepos {
  users: UserRepository;
  memberships: MembershipRepository;
  organizations: OrganizationRepository;
}

export type GetMyProfilePorts = Record<string, never>;
export type GetMyProfileConfig = Record<string, never>;

export interface GetMyProfileInput {
  userId: Id;
}

export interface GetMyProfileOutput {
  user: User;
  memberships: Membership[];
  organizations: Organization[];
}

export class GetMyProfile {
  constructor(
    private readonly repos: GetMyProfileRepos,
    private readonly _ports: GetMyProfilePorts,
    private readonly _config: GetMyProfileConfig,
  ) {}

  async execute(input: GetMyProfileInput): Promise<GetMyProfileOutput> {
    const user = await this.repos.users.findById(input.userId);
    if (!user) throw new UserNotFoundError();

    const memberships = await this.repos.memberships.listByUser(user.id);
    const orgIds = memberships.map((m) => m.organizationId);
    const organizations = (
      await Promise.all(orgIds.map((id) => this.repos.organizations.findById(id)))
    ).filter((o): o is Organization => o !== null);

    return { user, memberships, organizations };
  }
}
