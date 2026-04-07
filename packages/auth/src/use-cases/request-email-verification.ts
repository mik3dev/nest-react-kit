import {
  UserNotFoundError,
  type Clock,
  type Id,
  type TokenGenerator,
  type UserRepository,
  type VerificationTokenRepository,
} from '@repo/core';
import type { EmailSender } from '../ports/email-sender.js';

export interface RequestEmailVerificationRepos {
  users: UserRepository;
  verificationTokens: VerificationTokenRepository;
}

export interface RequestEmailVerificationPorts {
  tokens: TokenGenerator;
  clock: Clock;
  emailSender: EmailSender;
}

export interface RequestEmailVerificationConfig {
  appName: string;
  appUrl: string;
  ttlHours: number;
}

export interface RequestEmailVerificationInput {
  userId: Id;
}

export class RequestEmailVerification {
  constructor(
    private readonly repos: RequestEmailVerificationRepos,
    private readonly ports: RequestEmailVerificationPorts,
    private readonly config: RequestEmailVerificationConfig,
  ) {}

  async execute(input: RequestEmailVerificationInput): Promise<void> {
    const user = await this.repos.users.findById(input.userId);
    if (!user) throw new UserNotFoundError();

    await this.repos.verificationTokens.deletePendingByUserAndPurpose(
      user.id,
      'email_verification',
    );

    const { plain, hashed } = this.ports.tokens.generate(32);
    const expiresAt = new Date(
      this.ports.clock.now().getTime() + this.config.ttlHours * 60 * 60_000,
    );
    await this.repos.verificationTokens.create({
      purpose: 'email_verification',
      hashedToken: hashed,
      userId: user.id,
      email: null,
      organizationId: null,
      metadata: {},
      expiresAt,
    });

    const link = `${this.config.appUrl}/verify-email?token=${plain}`;
    await this.ports.emailSender.send({
      to: user.email,
      subject: `Verify your email for ${this.config.appName}`,
      html: `<p>Hi ${escapeHtml(user.name)},</p><p>Please verify your email address for ${escapeHtml(
        this.config.appName,
      )}. This link expires in ${this.config.ttlHours} hours.</p><p><a href="${link}">${link}</a></p>`,
      text: `Hi ${user.name},\n\nPlease verify your email address for ${this.config.appName}. This link expires in ${this.config.ttlHours} hours.\n\n${link}\n`,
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
