import type { SessionRepository } from '@repo/core';

export interface LogoutRepos {
  sessions: SessionRepository;
}

export type LogoutPorts = Record<string, never>;
export type LogoutConfig = Record<string, never>;

export interface LogoutInput {
  sessionId: string;
}

export class Logout {
  constructor(
    private readonly repos: LogoutRepos,
    private readonly _ports: LogoutPorts,
    private readonly _config: LogoutConfig,
  ) {}

  async execute(input: LogoutInput): Promise<void> {
    await this.repos.sessions.delete(input.sessionId);
  }
}
