import {
  TokenAlreadyConsumedError,
  TokenExpiredError,
  TokenNotFoundError,
  UserNotFoundError,
  type Clock,
  type PasswordHasher,
  type SessionRepository,
  type TokenGenerator,
  type UserRepository,
  type VerificationTokenRepository,
} from '@repo/core';

export interface ConsumePasswordResetRepos {
  users: UserRepository;
  sessions: SessionRepository;
  verificationTokens: VerificationTokenRepository;
}

export interface ConsumePasswordResetPorts {
  hasher: PasswordHasher;
  tokens: TokenGenerator;
  clock: Clock;
}

export type ConsumePasswordResetConfig = Record<string, never>;

export interface ConsumePasswordResetInput {
  tokenPlain: string;
  newPassword: string;
}

export class ConsumePasswordReset {
  constructor(
    private readonly repos: ConsumePasswordResetRepos,
    private readonly ports: ConsumePasswordResetPorts,
    private readonly _config: ConsumePasswordResetConfig,
  ) {}

  async execute(input: ConsumePasswordResetInput): Promise<void> {
    const hashed = this.ports.tokens.hash(input.tokenPlain);
    const token = await this.repos.verificationTokens.findByHashedToken(hashed);
    if (!token || token.purpose !== 'password_reset') {
      throw new TokenNotFoundError();
    }
    if (token.consumedAt) throw new TokenAlreadyConsumedError();
    if (token.expiresAt.getTime() <= this.ports.clock.now().getTime()) {
      throw new TokenExpiredError();
    }

    if (!token.userId) throw new UserNotFoundError();
    const user = await this.repos.users.findById(token.userId);
    if (!user) throw new UserNotFoundError();

    const hashedPassword = await this.ports.hasher.hash(input.newPassword);
    await this.repos.users.update(user.id, {
      hashedPassword,
      failedLoginAttempts: 0,
      lockedUntil: null,
    });
    await this.repos.verificationTokens.consume(token.id);
    await this.repos.sessions.deleteAllForUser(user.id);
  }
}
