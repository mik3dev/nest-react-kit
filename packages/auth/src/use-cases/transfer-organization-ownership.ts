import {
  AlreadyOwnerError,
  CannotModifyPersonalOrganizationError,
  InsufficientPermissionsError,
  NotAMemberError,
  OrganizationNotFoundError,
  type AuditEventRepository,
  type Id,
  type MembershipRepository,
  type OrganizationRepository,
  type UnitOfWork,
} from '@repo/core';

export interface TransferOrganizationOwnershipInput {
  actorUserId: Id;
  organizationId: Id;
  targetMembershipId: Id;
}

export class TransferOrganizationOwnership {
  constructor(
    private readonly repos: {
      memberships: MembershipRepository;
      organizations: OrganizationRepository;
      auditEvents: AuditEventRepository;
    },
    private readonly _ports: Record<string, never>,
    private readonly config: { uow: UnitOfWork },
  ) {}

  async execute(input: TransferOrganizationOwnershipInput): Promise<void> {
    await this.config.uow.run(async () => {
      const actor = await this.repos.memberships.findByUserAndOrg(
        input.actorUserId,
        input.organizationId,
      );
      if (!actor || actor.role !== 'owner') throw new InsufficientPermissionsError();

      const org = await this.repos.organizations.findById(input.organizationId);
      if (!org) throw new OrganizationNotFoundError();
      if (org.isPersonal) throw new CannotModifyPersonalOrganizationError();

      const target = await this.repos.memberships.findById(input.targetMembershipId);
      if (!target || target.organizationId !== input.organizationId) {
        throw new NotAMemberError();
      }
      if (target.role === 'owner') {
        throw new AlreadyOwnerError();
      }

      await this.repos.memberships.updateRole(target.id, 'owner');
      await this.repos.memberships.updateRole(actor.id, 'admin');

      await this.repos.auditEvents.create({
        action: 'organization.ownership_transferred',
        actorType: 'user',
        actorId: input.actorUserId,
        organizationId: input.organizationId,
        targetType: 'membership',
        targetId: target.id,
        metadata: {
          fromMembershipId: actor.id,
          toMembershipId: target.id,
        },
        ip: null,
      });
    });
  }
}
