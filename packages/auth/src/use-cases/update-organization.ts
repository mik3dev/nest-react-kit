import {
  CannotModifyPersonalOrganizationError,
  InsufficientPermissionsError,
  NotAMemberError,
  OrganizationNotFoundError,
  type AuditEventRepository,
  type Id,
  type MembershipRepository,
  type Organization,
  type OrganizationRepository,
} from '@repo/core';

export interface UpdateOrganizationInput {
  actorUserId: Id;
  organizationId: Id;
  name: string;
}

export interface UpdateOrganizationOutput {
  organization: Organization;
}

export interface UpdateOrganizationRepos {
  organizations: OrganizationRepository;
  memberships: MembershipRepository;
  auditEvents: AuditEventRepository;
}

export class UpdateOrganization {
  constructor(
    private readonly repos: UpdateOrganizationRepos,
    private readonly _ports: Record<string, never>,
    private readonly _config: Record<string, never>,
  ) {}

  async execute(
    input: UpdateOrganizationInput,
  ): Promise<UpdateOrganizationOutput> {
    const actor = await this.repos.memberships.findByUserAndOrg(
      input.actorUserId,
      input.organizationId,
    );
    if (!actor) throw new NotAMemberError();
    if (actor.role !== 'owner') throw new InsufficientPermissionsError();

    const org = await this.repos.organizations.findById(input.organizationId);
    if (!org) throw new OrganizationNotFoundError();

    if (org.isPersonal) {
      throw new CannotModifyPersonalOrganizationError();
    }

    const oldName = org.name;
    const updated = await this.repos.organizations.update(
      input.organizationId,
      { name: input.name },
    );

    await this.repos.auditEvents.create({
      action: 'organization.updated',
      actorType: 'user',
      actorId: input.actorUserId,
      organizationId: input.organizationId,
      targetType: 'organization',
      targetId: input.organizationId,
      metadata: { oldName, newName: input.name },
      ip: null,
    });

    return { organization: updated };
  }
}
