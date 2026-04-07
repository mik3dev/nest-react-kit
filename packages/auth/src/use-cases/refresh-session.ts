import {
  SessionExpiredError,
  SessionNotFoundError,
  type Clock,
  type Session,
  type SessionRepository,
  type TokenGenerator,
} from '@repo/core';

export interface RefreshSessionRepos {
  sessions: SessionRepository;
}

export interface RefreshSessionPorts {
  tokens: TokenGenerator;
  clock: Clock;
}

export type RefreshSessionConfig = Record<string, never>;

export interface RefreshSessionInput {
  sessionId: string;
  refreshTokenPlain: string;
}

export interface RefreshSessionOutput {
  session: Session;
}

export class RefreshSession {
  constructor(
    private readonly repos: RefreshSessionRepos,
    private readonly ports: RefreshSessionPorts,
    private readonly _config: RefreshSessionConfig,
  ) {}

  async execute(input: RefreshSessionInput): Promise<RefreshSessionOutput> {
    const session = await this.repos.sessions.findById(input.sessionId);
    if (!session) throw new SessionNotFoundError();

    const expectedHash = this.ports.tokens.hash(input.refreshTokenPlain);
    if (expectedHash !== session.hashedRefreshToken) {
      throw new SessionNotFoundError();
    }

    if (session.expiresAt.getTime() <= this.ports.clock.now().getTime()) {
      throw new SessionExpiredError();
    }

    await this.repos.sessions.touch(session.id);
    const refreshed = await this.repos.sessions.findById(session.id);
    return { session: refreshed ?? session };
  }
}
