import {
  InvalidCredentialsError,
  UserNotFoundError,
  type AuditEventRepository,
  type Id,
  type PasswordHasher,
  type SessionRepository,
  type UnitOfWork,
  type UserRepository,
} from '@repo/core';

export interface ChangePasswordRepos {
  users: UserRepository;
  sessions: SessionRepository;
  uow: UnitOfWork;
  auditEvents: AuditEventRepository;
}

export interface ChangePasswordPorts {
  hasher: PasswordHasher;
}

export type ChangePasswordConfig = Record<string, never>;

export interface ChangePasswordInput {
  userId: Id;
  currentPassword: string;
  newPassword: string;
}

export class ChangePassword {
  constructor(
    private readonly repos: ChangePasswordRepos,
    private readonly ports: ChangePasswordPorts,
    private readonly _config: ChangePasswordConfig,
  ) {}

  async execute(input: ChangePasswordInput): Promise<void> {
    const user = await this.repos.users.findById(input.userId);
    if (!user) throw new UserNotFoundError();
    if (!user.hashedPassword) throw new InvalidCredentialsError();

    const ok = await this.ports.hasher.verify(
      input.currentPassword,
      user.hashedPassword,
    );
    if (!ok) throw new InvalidCredentialsError();

    const hashedPassword = await this.ports.hasher.hash(input.newPassword);

    await this.repos.uow.run(async () => {
      await this.repos.users.update(user.id, { hashedPassword });
      await this.repos.sessions.deleteAllForUser(user.id);
    });

    await this.repos.auditEvents.create({
      action: 'account.password_changed',
      actorType: 'user',
      actorId: input.userId,
      organizationId: null,
      targetType: 'user',
      targetId: input.userId,
      metadata: {},
      ip: null,
    });
  }
}
