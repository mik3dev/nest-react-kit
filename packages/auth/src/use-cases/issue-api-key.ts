import {
  NotAMemberError,
  OrganizationNotFoundError,
  type ApiKey,
  type ApiKeyRepository,
  type AuditEventRepository,
  type Clock,
  type Id,
  type MembershipRepository,
  type OrganizationRepository,
  type PasswordHasher,
  type TokenGenerator,
  type Timestamp,
} from '@repo/core';

export interface IssueApiKeyRepos {
  organizations: OrganizationRepository;
  memberships: MembershipRepository;
  apiKeys: ApiKeyRepository;
  auditEvents: AuditEventRepository;
}

export interface IssueApiKeyPorts {
  tokens: TokenGenerator;
  hasher: PasswordHasher;
  clock: Clock;
}

export interface IssueApiKeyConfig {
  keyPrefix: string;
}

export interface IssueApiKeyInput {
  actorUserId: Id;
  organizationId: Id;
  name: string;
  scopes: string[];
  ipAllowlist: string[];
  expiresAt: Timestamp | null;
}

export interface IssueApiKeyOutput {
  apiKey: ApiKey;
  plainKey: string;
}

export class IssueApiKey {
  constructor(
    private readonly repos: IssueApiKeyRepos,
    private readonly ports: IssueApiKeyPorts,
    private readonly config: IssueApiKeyConfig,
  ) {}

  async execute(input: IssueApiKeyInput): Promise<IssueApiKeyOutput> {
    const organization = await this.repos.organizations.findById(
      input.organizationId,
    );
    if (!organization) throw new OrganizationNotFoundError();

    const actorMembership = await this.repos.memberships.findByUserAndOrg(
      input.actorUserId,
      input.organizationId,
    );
    if (
      !actorMembership ||
      (actorMembership.role !== 'owner' && actorMembership.role !== 'admin')
    ) {
      throw new NotAMemberError();
    }

    const { plain } = this.ports.tokens.generate(32);
    const plainKey = `${this.config.keyPrefix}${plain}`;
    const hashedSecret = await this.ports.hasher.hash(plainKey);

    const apiKey = await this.repos.apiKeys.create({
      organizationId: organization.id,
      createdByUserId: input.actorUserId,
      name: input.name,
      prefix: plainKey,
      hashedSecret,
      scopes: input.scopes,
      ipAllowlist: input.ipAllowlist,
      expiresAt: input.expiresAt,
    });

    await this.repos.auditEvents.create({
      action: 'api_key.created',
      actorType: 'user',
      actorId: input.actorUserId,
      organizationId: organization.id,
      targetType: 'api_key',
      targetId: apiKey.id,
      metadata: { apiKeyId: apiKey.id, name: input.name, scopes: input.scopes },
      ip: null,
    });

    return { apiKey, plainKey };
  }
}
