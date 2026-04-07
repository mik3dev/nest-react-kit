import {
  NotAMemberError,
  type ApiKey,
  type ApiKeyRepository,
  type Id,
  type MembershipRepository,
} from '@repo/core';

export interface ListApiKeysRepos {
  memberships: MembershipRepository;
  apiKeys: ApiKeyRepository;
}

export type ListApiKeysPorts = Record<string, never>;
export type ListApiKeysConfig = Record<string, never>;

export interface ListApiKeysInput {
  actorUserId: Id;
  organizationId: Id;
}

export interface ListApiKeysOutput {
  apiKeys: ApiKey[];
}

export class ListApiKeys {
  constructor(
    private readonly repos: ListApiKeysRepos,
    private readonly _ports: ListApiKeysPorts,
    private readonly _config: ListApiKeysConfig,
  ) {}

  async execute(input: ListApiKeysInput): Promise<ListApiKeysOutput> {
    const actor = await this.repos.memberships.findByUserAndOrg(
      input.actorUserId,
      input.organizationId,
    );
    if (!actor || (actor.role !== 'owner' && actor.role !== 'admin')) {
      throw new NotAMemberError();
    }

    const apiKeys = await this.repos.apiKeys.listByOrganization(
      input.organizationId,
    );
    return { apiKeys };
  }
}
