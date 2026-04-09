import {
  CannotDeleteAccountLastOwnerError,
  InvalidCredentialsError,
  UserNotFoundError,
  type ApiKeyRepository,
  type AuditEventRepository,
  type Id,
  type MembershipRepository,
  type OrganizationRepository,
  type PasswordHasher,
  type SessionRepository,
  type UnitOfWork,
  type UserRepository,
  type VerificationTokenRepository,
} from '@repo/core';

export interface DeleteAccountRepos {
  users: UserRepository;
  memberships: MembershipRepository;
  organizations: OrganizationRepository;
  sessions: SessionRepository;
  verificationTokens: VerificationTokenRepository;
  apiKeys: ApiKeyRepository;
  uow: UnitOfWork;
  auditEvents: AuditEventRepository;
}

export interface DeleteAccountPorts {
  hasher: PasswordHasher;
}

export interface DeleteAccountInput {
  userId: Id;
  currentPassword: string;
}

export class DeleteAccount {
  constructor(
    private readonly repos: DeleteAccountRepos,
    private readonly ports: DeleteAccountPorts,
    private readonly _config: Record<string, never>,
  ) {}

  async execute(input: DeleteAccountInput): Promise<void> {
    const user = await this.repos.users.findById(input.userId);
    if (!user) throw new UserNotFoundError();
    if (!user.hashedPassword) throw new InvalidCredentialsError();

    const ok = await this.ports.hasher.verify(
      input.currentPassword,
      user.hashedPassword,
    );
    if (!ok) throw new InvalidCredentialsError();

    // Collect all memberships for this user
    const memberships = await this.repos.memberships.listByUser(user.id);

    // Check for non-personal orgs where the user is the sole owner
    const blockers: { organizationId: Id; organizationName: string }[] = [];
    for (const m of memberships) {
      if (m.role !== 'owner') continue;
      const org = await this.repos.organizations.findById(m.organizationId);
      if (!org || org.isPersonal) continue;
      const members = await this.repos.memberships.listByOrganization(
        m.organizationId,
      );
      const otherOwners = members.filter(
        (x) => x.role === 'owner' && x.userId !== user.id,
      );
      if (otherOwners.length === 0) {
        blockers.push({
          organizationId: org.id,
          organizationName: org.name,
        });
      }
    }
    if (blockers.length > 0) {
      throw new CannotDeleteAccountLastOwnerError(blockers);
    }

    // Cascade deletions — all writes wrapped in a single atomic transaction
    await this.repos.uow.run(async () => {
      // Audit event BEFORE user is deleted, within the same UoW
      await this.repos.auditEvents.create({
        action: 'account.deleted',
        actorType: 'user',
        actorId: user.id,
        organizationId: null,
        targetType: 'user',
        targetId: user.id,
        metadata: { email: user.email },
        ip: null,
      });

      await this.repos.apiKeys.deleteByCreatedByUserId(user.id);
      await this.repos.sessions.deleteAllForUser(user.id);
      await this.repos.verificationTokens.deleteAllForUser(user.id);

      for (const m of memberships) {
        const org = await this.repos.organizations.findById(m.organizationId);
        await this.repos.memberships.delete(m.id);
        if (org?.isPersonal) {
          await this.repos.organizations.delete(org.id);
        }
      }

      await this.repos.users.delete(user.id);
    });
  }
}
