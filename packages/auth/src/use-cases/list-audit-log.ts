import {
  InsufficientPermissionsError,
  NotAMemberError,
  type AuditEvent,
  type AuditEventRepository,
  type Id,
  type MembershipRepository,
} from '@repo/core';

export interface ListAuditLogRepos {
  memberships: MembershipRepository;
  auditEvents: AuditEventRepository;
}

export type ListAuditLogPorts = Record<string, never>;
export type ListAuditLogConfig = Record<string, never>;

export interface ListAuditLogInput {
  actorUserId: Id;
  organizationId: Id;
  limit?: number;
  offset?: number;
}

export interface ListAuditLogOutput {
  events: AuditEvent[];
}

export class ListAuditLog {
  constructor(
    private readonly repos: ListAuditLogRepos,
    private readonly _ports: ListAuditLogPorts,
    private readonly _config: ListAuditLogConfig,
  ) {}

  async execute(input: ListAuditLogInput): Promise<ListAuditLogOutput> {
    const actor = await this.repos.memberships.findByUserAndOrg(
      input.actorUserId,
      input.organizationId,
    );
    if (!actor) throw new NotAMemberError();
    if (actor.role !== 'owner' && actor.role !== 'admin') {
      throw new InsufficientPermissionsError();
    }

    const events = await this.repos.auditEvents.listByOrganization(
      input.organizationId,
      {
        limit: input.limit ?? 50,
        offset: input.offset ?? 0,
      },
    );

    return { events };
  }
}
