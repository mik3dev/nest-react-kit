import {
  NotAMemberError,
  SessionNotFoundError,
  type Id,
  type MembershipRepository,
  type SessionRepository,
} from '@repo/core';

export interface SwitchCurrentOrganizationRepos {
  sessions: SessionRepository;
  memberships: MembershipRepository;
}

export type SwitchCurrentOrganizationPorts = Record<string, never>;
export type SwitchCurrentOrganizationConfig = Record<string, never>;

export interface SwitchCurrentOrganizationInput {
  sessionId: Id;
  userId: Id;
  organizationId: Id;
}

export class SwitchCurrentOrganization {
  constructor(
    private readonly repos: SwitchCurrentOrganizationRepos,
    private readonly _ports: SwitchCurrentOrganizationPorts,
    private readonly _config: SwitchCurrentOrganizationConfig,
  ) {}

  async execute(input: SwitchCurrentOrganizationInput): Promise<void> {
    const session = await this.repos.sessions.findById(input.sessionId);
    if (!session || session.userId !== input.userId) {
      throw new SessionNotFoundError();
    }
    const membership = await this.repos.memberships.findByUserAndOrg(
      input.userId,
      input.organizationId,
    );
    if (!membership) throw new NotAMemberError();

    await this.repos.sessions.update(session.id, {
      currentOrganizationId: input.organizationId,
    });
  }
}
