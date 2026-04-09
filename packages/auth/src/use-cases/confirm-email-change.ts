import {
  EmailAlreadyInUseError,
  TokenAlreadyConsumedError,
  TokenExpiredError,
  TokenNotFoundError,
  TokenRevokedError,
  type AuditEventRepository,
  type Clock,
  type Id,
  type TokenGenerator,
  type UnitOfWork,
  type UserRepository,
  type VerificationTokenRepository,
} from '@repo/core';

export interface ConfirmEmailChangeRepos {
  users: UserRepository;
  verificationTokens: VerificationTokenRepository;
  uow: UnitOfWork;
  auditEvents: AuditEventRepository;
}

export interface ConfirmEmailChangePorts {
  tokens: TokenGenerator;
  clock: Clock;
}

export interface ConfirmEmailChangeInput {
  token: string; // plain token
}

export interface ConfirmEmailChangeOutput {
  userId: Id;
  newEmail: string;
}

export class ConfirmEmailChange {
  constructor(
    private readonly repos: ConfirmEmailChangeRepos,
    private readonly ports: ConfirmEmailChangePorts,
    private readonly _config: Record<string, never>,
  ) {}

  async execute(
    input: ConfirmEmailChangeInput,
  ): Promise<ConfirmEmailChangeOutput> {
    const hashed = this.ports.tokens.hash(input.token);
    const record = await this.repos.verificationTokens.findByHashedToken(hashed);
    if (!record || record.purpose !== 'email_change') {
      throw new TokenNotFoundError();
    }
    if (record.consumedAt !== null) throw new TokenAlreadyConsumedError();
    if (record.revokedAt !== null) throw new TokenRevokedError();
    if (record.expiresAt.getTime() <= this.ports.clock.now().getTime()) {
      throw new TokenExpiredError();
    }
    if (!record.userId || !record.email) throw new TokenNotFoundError();

    // Double-check the new email is still free (race condition)
    const collision = await this.repos.users.findByEmail(record.email);
    if (collision && collision.id !== record.userId) {
      throw new EmailAlreadyInUseError();
    }

    const userId = record.userId;
    const newEmail = record.email;

    const existingUser = await this.repos.users.findById(userId);
    const oldEmail = existingUser?.email ?? null;

    await this.repos.uow.run(async () => {
      await this.repos.users.update(userId, {
        email: newEmail,
        emailVerifiedAt: this.ports.clock.now(),
      });
      await this.repos.verificationTokens.consume(record.id);
    });

    await this.repos.auditEvents.create({
      action: 'account.email_changed',
      actorType: 'user',
      actorId: userId,
      organizationId: null,
      targetType: 'user',
      targetId: userId,
      metadata: { oldEmail, newEmail },
      ip: null,
    });

    return { userId, newEmail };
  }
}
