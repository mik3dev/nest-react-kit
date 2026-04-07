import {
  InvalidCredentialsError,
  NotAMemberError,
  UserLockedError,
  type Clock,
  type MembershipRepository,
  type PasswordHasher,
  type Session,
  type SessionRepository,
  type TokenGenerator,
  type User,
  type UserRepository,
} from '@repo/core';

export interface LoginWithPasswordRepos {
  users: UserRepository;
  memberships: MembershipRepository;
  sessions: SessionRepository;
}

export interface LoginWithPasswordPorts {
  hasher: PasswordHasher;
  tokens: TokenGenerator;
  clock: Clock;
}

export interface LoginWithPasswordConfig {
  maxFailedAttempts: number;
  lockoutMinutes: number;
  refreshTtlDays: number;
}

export interface LoginWithPasswordInput {
  email: string;
  password: string;
  userAgent: string | null;
  ip: string | null;
}

export interface LoginWithPasswordOutput {
  user: User;
  session: Session;
  refreshTokenPlain: string;
  currentOrganizationId: string;
}

export class LoginWithPassword {
  constructor(
    private readonly repos: LoginWithPasswordRepos,
    private readonly ports: LoginWithPasswordPorts,
    private readonly config: LoginWithPasswordConfig,
  ) {}

  async execute(
    input: LoginWithPasswordInput,
  ): Promise<LoginWithPasswordOutput> {
    const email = input.email.toLowerCase().trim();
    const user = await this.repos.users.findByEmail(email);
    if (!user) throw new InvalidCredentialsError();

    if (
      user.lockedUntil &&
      user.lockedUntil.getTime() > this.ports.clock.now().getTime()
    ) {
      throw new UserLockedError(user.lockedUntil);
    }

    if (!user.hashedPassword) throw new InvalidCredentialsError();

    const ok = await this.ports.hasher.verify(
      input.password,
      user.hashedPassword,
    );
    if (!ok) {
      const attempts = await this.repos.users.incrementFailedAttempts(user.id);
      if (attempts >= this.config.maxFailedAttempts) {
        const unlockAt = new Date(
          this.ports.clock.now().getTime() +
            this.config.lockoutMinutes * 60_000,
        );
        await this.repos.users.update(user.id, { lockedUntil: unlockAt });
      }
      throw new InvalidCredentialsError();
    }

    await this.repos.users.resetFailedAttempts(user.id);

    const memberships = await this.repos.memberships.listByUser(user.id);
    if (memberships.length === 0) throw new NotAMemberError();
    const primary =
      memberships.find((m) => m.role === 'owner') ?? memberships[0]!;

    const refresh = this.ports.tokens.generate(32);
    const expiresAt = new Date(
      this.ports.clock.now().getTime() +
        this.config.refreshTtlDays * 86_400_000,
    );
    const session = await this.repos.sessions.create({
      userId: user.id,
      currentOrganizationId: primary.organizationId,
      hashedRefreshToken: refresh.hashed,
      userAgent: input.userAgent,
      ip: input.ip,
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
