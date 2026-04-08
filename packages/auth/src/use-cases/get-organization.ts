import {
  NotAMemberError,
  OrganizationNotFoundError,
  type Id,
  type Membership,
  type MembershipRepository,
  type Organization,
  type OrganizationRepository,
} from '@repo/core';

export interface GetOrganizationRepos {
  organizations: OrganizationRepository;
  memberships: MembershipRepository;
}

export type GetOrganizationPorts = Record<string, never>;
export type GetOrganizationConfig = Record<string, never>;

export interface GetOrganizationInput {
  actorUserId: Id;
  organizationId: Id;
}

export interface GetOrganizationOutput {
  organization: Organization;
  membership: Membership;
}

export class GetOrganization {
  constructor(
    private readonly repos: GetOrganizationRepos,
    private readonly _ports: GetOrganizationPorts,
    private readonly _config: GetOrganizationConfig,
  ) {}

  async execute(input: GetOrganizationInput): Promise<GetOrganizationOutput> {
    const organization = await this.repos.organizations.findById(
      input.organizationId,
    );
    if (!organization) throw new OrganizationNotFoundError();

    const membership = await this.repos.memberships.findByUserAndOrg(
      input.actorUserId,
      organization.id,
    );
    if (!membership) throw new NotAMemberError();

    return { organization, membership };
  }
}
