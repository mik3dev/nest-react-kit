import {
  ApiKeyExpiredError,
  ApiKeyRevokedError,
  IpNotAllowedError,
  type ApiKeyRepository,
  type Clock,
  type PasswordHasher,
} from '@repo/core';
import type { ApiKeyPrincipal } from '../authorization/principal.js';

export interface AuthenticateApiKeyRepos {
  apiKeys: ApiKeyRepository;
}

export interface AuthenticateApiKeyPorts {
  hasher: PasswordHasher;
  clock: Clock;
}

export type AuthenticateApiKeyConfig = Record<string, never>;

export interface AuthenticateApiKeyInput {
  plainKey: string;
  ip: string | null;
}

export class AuthenticateApiKey {
  constructor(
    private readonly repos: AuthenticateApiKeyRepos,
    private readonly ports: AuthenticateApiKeyPorts,
    private readonly _config: AuthenticateApiKeyConfig,
  ) {}

  async execute(input: AuthenticateApiKeyInput): Promise<ApiKeyPrincipal> {
    const apiKey = await this.repos.apiKeys.findByPrefix(input.plainKey);
    if (!apiKey) throw new ApiKeyRevokedError();

    const matches = await this.ports.hasher.verify(
      input.plainKey,
      apiKey.hashedSecret,
    );
    if (!matches) throw new ApiKeyRevokedError();

    if (apiKey.revokedAt) throw new ApiKeyRevokedError();
    if (apiKey.expiresAt && apiKey.expiresAt.getTime() <= this.ports.clock.now().getTime()) {
      throw new ApiKeyExpiredError();
    }

    if (apiKey.ipAllowlist.length > 0) {
      if (!input.ip || !apiKey.ipAllowlist.includes(input.ip)) {
        throw new IpNotAllowedError();
      }
    }

    await this.repos.apiKeys.touch(apiKey.id);

    return {
      type: 'api_key',
      apiKeyId: apiKey.id,
      organizationId: apiKey.organizationId,
      scopes: apiKey.scopes,
    };
  }
}
