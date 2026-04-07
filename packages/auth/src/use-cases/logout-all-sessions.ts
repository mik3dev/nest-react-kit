import type { Id, SessionRepository } from '@repo/core';

export interface LogoutAllSessionsRepos {
  sessions: SessionRepository;
}

export type LogoutAllSessionsPorts = Record<string, never>;
export type LogoutAllSessionsConfig = Record<string, never>;

export interface LogoutAllSessionsInput {
  userId: Id;
}

export class LogoutAllSessions {
  constructor(
    private readonly repos: LogoutAllSessionsRepos,
    private readonly _ports: LogoutAllSessionsPorts,
    private readonly _config: LogoutAllSessionsConfig,
  ) {}

  async execute(input: LogoutAllSessionsInput): Promise<void> {
    await this.repos.sessions.deleteAllForUser(input.userId);
  }
}
