import {
  UserNotFoundError,
  type Id,
  type Membership,
  type MembershipRepository,
  type Organization,
  type OrganizationRepository,
  type UnitOfWork,
  type UserRepository,
} from '@repo/core';

export interface CreateOrganizationRepos {
  users: UserRepository;
  organizations: OrganizationRepository;
  memberships: MembershipRepository;
  uow: UnitOfWork;
}

export type CreateOrganizationPorts = Record<string, never>;
export type CreateOrganizationConfig = Record<string, never>;

export interface CreateOrganizationInput {
  userId: Id;
  name: string;
}

export interface CreateOrganizationOutput {
  organization: Organization;
  membership: Membership;
}

export class CreateOrganization {
  constructor(
    private readonly repos: CreateOrganizationRepos,
    private readonly _ports: CreateOrganizationPorts,
    private readonly _config: CreateOrganizationConfig,
  ) {}

  async execute(
    input: CreateOrganizationInput,
  ): Promise<CreateOrganizationOutput> {
    const user = await this.repos.users.findById(input.userId);
    if (!user) throw new UserNotFoundError();

    return this.repos.uow.run(async () => {
      const slug = await this.pickAvailableSlug(input.name);
      const organization = await this.repos.organizations.create({
        name: input.name,
        slug,
        isPersonal: false,
      });
      const membership = await this.repos.memberships.create({
        userId: user.id,
        organizationId: organization.id,
        role: 'owner',
      });
      return { organization, membership };
    });
  }

  private async pickAvailableSlug(name: string): Promise<string> {
    const base = slugify(name) || 'workspace';
    let candidate = base;
    let attempt = 1;
    while (await this.repos.organizations.findBySlug(candidate)) {
      attempt += 1;
      candidate = `${base}-${attempt}`;
    }
    return candidate;
  }
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}
