import {
  EmailAlreadyRegisteredError,
  type Clock,
  type Membership,
  type MembershipRepository,
  type Organization,
  type OrganizationRepository,
  type PasswordHasher,
  type UnitOfWork,
  type User,
  type UserRepository,
} from '@repo/core';

export interface RegisterUserRepos {
  users: UserRepository;
  organizations: OrganizationRepository;
  memberships: MembershipRepository;
  uow: UnitOfWork;
}

export interface RegisterUserPorts {
  hasher: PasswordHasher;
  clock: Clock;
}

export type RegisterUserConfig = Record<string, never>;

export interface RegisterUserInput {
  email: string;
  password: string;
  name: string;
}

export interface RegisterUserOutput {
  user: User;
  organization: Organization;
  membership: Membership;
}

export class RegisterUser {
  constructor(
    private readonly repos: RegisterUserRepos,
    private readonly ports: RegisterUserPorts,
    private readonly _config: RegisterUserConfig,
  ) {}

  async execute(input: RegisterUserInput): Promise<RegisterUserOutput> {
    const email = input.email.toLowerCase().trim();
    const existing = await this.repos.users.findByEmail(email);
    if (existing) throw new EmailAlreadyRegisteredError();

    const hashedPassword = await this.ports.hasher.hash(input.password);

    return this.repos.uow.run(async () => {
      const user = await this.repos.users.create({
        email,
        hashedPassword,
        name: input.name,
        emailVerifiedAt: null,
        failedLoginAttempts: 0,
        lockedUntil: null,
      });

      const slug = await this.pickAvailableSlug(input.name);
      const organization = await this.repos.organizations.create({
        name: `${input.name}'s workspace`,
        slug,
        isPersonal: true,
      });

      const membership = await this.repos.memberships.create({
        userId: user.id,
        organizationId: organization.id,
        role: 'owner',
      });

      return { user, organization, membership };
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
