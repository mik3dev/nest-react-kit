import {
  EmailAlreadyRegisteredError,
  TokenAlreadyConsumedError,
  TokenExpiredError,
  TokenNotFoundError,
  type Clock,
  type Id,
  type Membership,
  type MembershipRepository,
  type OrganizationRepository,
  type PasswordHasher,
  type Role,
  type TokenGenerator,
  type UnitOfWork,
  type UserRepository,
  type VerificationTokenRepository,
} from '@repo/core';

export interface AcceptInvitationRepos {
  users: UserRepository;
  organizations: OrganizationRepository;
  memberships: MembershipRepository;
  verificationTokens: VerificationTokenRepository;
  uow: UnitOfWork;
}

export interface AcceptInvitationPorts {
  hasher: PasswordHasher;
  tokens: TokenGenerator;
  clock: Clock;
}

export type AcceptInvitationConfig = Record<string, never>;

export type AcceptInvitationInput =
  | { tokenPlain: string; mode: 'existing-user' }
  | {
      tokenPlain: string;
      mode: 'register';
      name: string;
      password: string;
    };

export interface AcceptInvitationOutput {
  userId: Id;
  membership: Membership;
}

export class AcceptInvitation {
  constructor(
    private readonly repos: AcceptInvitationRepos,
    private readonly ports: AcceptInvitationPorts,
    private readonly _config: AcceptInvitationConfig,
  ) {}

  async execute(input: AcceptInvitationInput): Promise<AcceptInvitationOutput> {
    const hashed = this.ports.tokens.hash(input.tokenPlain);
    const token = await this.repos.verificationTokens.findByHashedToken(hashed);
    if (!token || token.purpose !== 'organization_invitation') {
      throw new TokenNotFoundError();
    }
    if (token.consumedAt) throw new TokenAlreadyConsumedError();
    if (token.expiresAt.getTime() <= this.ports.clock.now().getTime()) {
      throw new TokenExpiredError();
    }
    if (!token.email || !token.organizationId) throw new TokenNotFoundError();

    const role = (token.metadata as { role?: Role }).role ?? 'member';
    const email = token.email;
    const organizationId = token.organizationId;

    return this.repos.uow.run(async () => {
      let userId: Id;

      if (input.mode === 'existing-user') {
        const existing = await this.repos.users.findByEmail(email);
        if (!existing) throw new TokenNotFoundError();
        userId = existing.id;
      } else {
        const existing = await this.repos.users.findByEmail(email);
        if (existing) throw new EmailAlreadyRegisteredError();
        const hashedPassword = await this.ports.hasher.hash(input.password);
        const created = await this.repos.users.create({
          email,
          hashedPassword,
          name: input.name,
          emailVerifiedAt: null,
          failedLoginAttempts: 0,
          lockedUntil: null,
        });
        userId = created.id;
      }

      const membership = await this.repos.memberships.create({
        userId,
        organizationId,
        role,
      });

      await this.repos.verificationTokens.consume(token.id);

      return { userId, membership };
    });
  }
}
