import {
  NotAMemberError,
  OrganizationNotFoundError,
  type AuditEventRepository,
  type Clock,
  type Id,
  type MembershipRepository,
  type OrganizationRepository,
  type Role,
  type TokenGenerator,
  type UserRepository,
  type VerificationTokenRepository,
} from '@repo/core';
import type { EmailSender } from '../ports/email-sender.js';

export interface InviteToOrganizationRepos {
  users: UserRepository;
  organizations: OrganizationRepository;
  memberships: MembershipRepository;
  verificationTokens: VerificationTokenRepository;
  auditEvents: AuditEventRepository;
}

export interface InviteToOrganizationPorts {
  tokens: TokenGenerator;
  clock: Clock;
  emailSender: EmailSender;
}

export interface InviteToOrganizationConfig {
  appName: string;
  appUrl: string;
  ttlDays: number;
}

export interface InviteToOrganizationInput {
  actorUserId: Id;
  organizationId: Id;
  email: string;
  role: Role;
}

export class InviteToOrganization {
  constructor(
    private readonly repos: InviteToOrganizationRepos,
    private readonly ports: InviteToOrganizationPorts,
    private readonly config: InviteToOrganizationConfig,
  ) {}

  async execute(input: InviteToOrganizationInput): Promise<void> {
    const organization = await this.repos.organizations.findById(
      input.organizationId,
    );
    if (!organization) throw new OrganizationNotFoundError();

    const actorMembership = await this.repos.memberships.findByUserAndOrg(
      input.actorUserId,
      input.organizationId,
    );
    if (!actorMembership || (actorMembership.role !== 'owner' && actorMembership.role !== 'admin')) {
      throw new NotAMemberError();
    }

    const email = input.email.toLowerCase().trim();
    const { plain, hashed } = this.ports.tokens.generate(32);
    const expiresAt = new Date(
      this.ports.clock.now().getTime() + this.config.ttlDays * 86_400_000,
    );
    await this.repos.verificationTokens.create({
      purpose: 'organization_invitation',
      hashedToken: hashed,
      userId: null,
      email,
      organizationId: organization.id,
      metadata: { role: input.role, inviterUserId: input.actorUserId },
      expiresAt,
    });

    const link = `${this.config.appUrl}/accept-invitation?token=${plain}`;
    await this.ports.emailSender.send({
      to: email,
      subject: `You have been invited to ${organization.name} on ${this.config.appName}`,
      html: `<p>Hi,</p><p>You have been invited to join <strong>${escapeHtml(
        organization.name,
      )}</strong> on ${escapeHtml(this.config.appName)} as <strong>${escapeHtml(
        input.role,
      )}</strong>. The invitation expires in ${this.config.ttlDays} days.</p><p><a href="${link}">${link}</a></p>`,
      text: `Hi,\n\nYou have been invited to join ${organization.name} on ${this.config.appName} as ${input.role}. The invitation expires in ${this.config.ttlDays} days.\n\n${link}\n`,
    });

    await this.repos.auditEvents.create({
      action: 'member.invited',
      actorType: 'user',
      actorId: input.actorUserId,
      organizationId: organization.id,
      targetType: 'invitation',
      targetId: null,
      metadata: { email, role: input.role },
      ip: null,
    });
  }
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
