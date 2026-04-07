import type { Id, Session, SessionRepository } from '@repo/core';

export interface ListUserSessionsRepos {
  sessions: SessionRepository;
}

export type ListUserSessionsPorts = Record<string, never>;
export type ListUserSessionsConfig = Record<string, never>;

export interface ListUserSessionsInput {
  userId: Id;
}

export interface ListUserSessionsOutput {
  sessions: Session[];
}

export class ListUserSessions {
  constructor(
    private readonly repos: ListUserSessionsRepos,
    private readonly _ports: ListUserSessionsPorts,
    private readonly _config: ListUserSessionsConfig,
  ) {}

  async execute(
    input: ListUserSessionsInput,
  ): Promise<ListUserSessionsOutput> {
    const sessions = await this.repos.sessions.listByUser(input.userId);
    return { sessions };
  }
}
