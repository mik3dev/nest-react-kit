import {
  ApiKeyRevokedError,
  NotAMemberError,
  type ApiKeyRepository,
  type AuditEventRepository,
  type Id,
  type MembershipRepository,
} from '@repo/core';

export interface RevokeApiKeyRepos {
  memberships: MembershipRepository;
  apiKeys: ApiKeyRepository;
  auditEvents: AuditEventRepository;
}

export type RevokeApiKeyPorts = Record<string, never>;
export type RevokeApiKeyConfig = Record<string, never>;

export interface RevokeApiKeyInput {
  actorUserId: Id;
  organizationId: Id;
  apiKeyId: Id;
}

export class RevokeApiKey {
  constructor(
    private readonly repos: RevokeApiKeyRepos,
    private readonly _ports: RevokeApiKeyPorts,
    private readonly _config: RevokeApiKeyConfig,
  ) {}

  async execute(input: RevokeApiKeyInput): Promise<void> {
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

    const apiKey = await this.repos.apiKeys.findById(input.apiKeyId);
    if (!apiKey || apiKey.organizationId !== input.organizationId) {
      throw new ApiKeyRevokedError();
    }

    await this.repos.apiKeys.revoke(apiKey.id);

    await this.repos.auditEvents.create({
      action: 'api_key.revoked',
      actorType: 'user',
      actorId: input.actorUserId,
      organizationId: input.organizationId,
      targetType: 'api_key',
      targetId: apiKey.id,
      metadata: { apiKeyId: apiKey.id },
      ip: null,
    });
  }
}
