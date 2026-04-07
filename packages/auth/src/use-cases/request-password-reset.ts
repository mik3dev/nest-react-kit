import {
  type Clock,
  type TokenGenerator,
  type UserRepository,
  type VerificationTokenRepository,
} from '@repo/core';
import type { EmailSender } from '../ports/email-sender.js';

export interface RequestPasswordResetRepos {
  users: UserRepository;
  verificationTokens: VerificationTokenRepository;
}

export interface RequestPasswordResetPorts {
  tokens: TokenGenerator;
  clock: Clock;
  emailSender: EmailSender;
}

export interface RequestPasswordResetConfig {
  appName: string;
  appUrl: string;
  ttlMinutes: number;
}

export interface RequestPasswordResetInput {
  email: string;
}

export class RequestPasswordReset {
  constructor(
    private readonly repos: RequestPasswordResetRepos,
    private readonly ports: RequestPasswordResetPorts,
    private readonly config: RequestPasswordResetConfig,
  ) {}

  async execute(input: RequestPasswordResetInput): Promise<void> {
    const email = input.email.toLowerCase().trim();
    const user = await this.repos.users.findByEmail(email);
    if (!user) return; // silent success to prevent enumeration

    await this.repos.verificationTokens.deletePendingByUserAndPurpose(
      user.id,
      'password_reset',
    );

    const { plain, hashed } = this.ports.tokens.generate(32);
    const expiresAt = new Date(
      this.ports.clock.now().getTime() + this.config.ttlMinutes * 60_000,
    );
    await this.repos.verificationTokens.create({
      purpose: 'password_reset',
      hashedToken: hashed,
      userId: user.id,
      email: null,
      organizationId: null,
      metadata: {},
      expiresAt,
    });

    const link = `${this.config.appUrl}/reset-password?token=${plain}`;
    await this.ports.emailSender.send({
      to: user.email,
      subject: `Reset your ${this.config.appName} password`,
      html: `<p>Hi ${escapeHtml(user.name)},</p><p>A password reset was requested for your ${escapeHtml(
        this.config.appName,
      )} account. If this was you, click the link below. It expires in ${this.config.ttlMinutes} minutes.</p><p><a href="${link}">${link}</a></p><p>If you did not request this, you can ignore this email.</p>`,
      text: `Hi ${user.name},\n\nA password reset was requested for your ${this.config.appName} account. If this was you, click the link below. It expires in ${this.config.ttlMinutes} minutes.\n\n${link}\n\nIf you did not request this, you can ignore this email.\n`,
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
