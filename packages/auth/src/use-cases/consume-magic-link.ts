import {
  NotAMemberError,
  TokenAlreadyConsumedError,
  TokenExpiredError,
  TokenNotFoundError,
  UserNotFoundError,
  type Clock,
  type MembershipRepository,
  type Session,
  type SessionRepository,
  type TokenGenerator,
  type User,
  type UserRepository,
  type VerificationTokenRepository,
} from '@repo/core';

export interface ConsumeMagicLinkRepos {
  users: UserRepository;
  memberships: MembershipRepository;
  sessions: SessionRepository;
  verificationTokens: VerificationTokenRepository;
}

export interface ConsumeMagicLinkPorts {
  tokens: TokenGenerator;
  clock: Clock;
}

export interface ConsumeMagicLinkConfig {
  refreshTtlDays: number;
}

export interface ConsumeMagicLinkInput {
  tokenPlain: string;
}

export interface ConsumeMagicLinkOutput {
  user: User;
  session: Session;
  refreshTokenPlain: string;
  currentOrganizationId: string;
}

export class ConsumeMagicLink {
  constructor(
    private readonly repos: ConsumeMagicLinkRepos,
    private readonly ports: ConsumeMagicLinkPorts,
    private readonly config: ConsumeMagicLinkConfig,
  ) {}

  async execute(input: ConsumeMagicLinkInput): Promise<ConsumeMagicLinkOutput> {
    const hashed = this.ports.tokens.hash(input.tokenPlain);
    const token = await this.repos.verificationTokens.findByHashedToken(hashed);
    if (!token || token.purpose !== 'magic_link') throw new TokenNotFoundError();

    if (token.consumedAt) throw new TokenAlreadyConsumedError();
    if (token.expiresAt.getTime() <= this.ports.clock.now().getTime()) {
      throw new TokenExpiredError();
    }

    if (!token.userId) throw new UserNotFoundError();
    const user = await this.repos.users.findById(token.userId);
    if (!user) throw new UserNotFoundError();

    const memberships = await this.repos.memberships.listByUser(user.id);
    if (memberships.length === 0) throw new NotAMemberError();
    const primary = memberships.find((m) => m.role === 'owner') ?? memberships[0]!;

    await this.repos.verificationTokens.consume(token.id);

    const refresh = this.ports.tokens.generate(32);
    const expiresAt = new Date(
      this.ports.clock.now().getTime() + this.config.refreshTtlDays * 86_400_000,
    );
    const session = await this.repos.sessions.create({
      userId: user.id,
      currentOrganizationId: primary.organizationId,
      hashedRefreshToken: refresh.hashed,
      userAgent: null,
      ip: null,
      expiresAt,
    });

    return {
      user,
      session,
      refreshTokenPlain: refresh.plain,
      currentOrganizationId: session.currentOrganizationId,
    };
  }
}
