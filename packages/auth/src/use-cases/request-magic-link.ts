import {
  UserNotFoundError,
  type Clock,
  type TokenGenerator,
  type UserRepository,
  type VerificationTokenRepository,
} from '@repo/core';
import type { EmailSender } from '../ports/email-sender.js';

export interface RequestMagicLinkRepos {
  users: UserRepository;
  verificationTokens: VerificationTokenRepository;
}

export interface RequestMagicLinkPorts {
  tokens: TokenGenerator;
  clock: Clock;
  emailSender: EmailSender;
}

export interface RequestMagicLinkConfig {
  appName: string;
  appUrl: string;
  ttlMinutes: number;
}

export interface RequestMagicLinkInput {
  email: string;
}

export class RequestMagicLink {
  constructor(
    private readonly repos: RequestMagicLinkRepos,
    private readonly ports: RequestMagicLinkPorts,
    private readonly config: RequestMagicLinkConfig,
  ) {}

  async execute(input: RequestMagicLinkInput): Promise<void> {
    const email = input.email.toLowerCase().trim();
    const user = await this.repos.users.findByEmail(email);
    if (!user) throw new UserNotFoundError();

    await this.repos.verificationTokens.deletePendingByUserAndPurpose(
      user.id,
      'magic_link',
    );

    const { plain, hashed } = this.ports.tokens.generate(32);
    const expiresAt = new Date(
      this.ports.clock.now().getTime() + this.config.ttlMinutes * 60_000,
    );
    await this.repos.verificationTokens.create({
      purpose: 'magic_link',
      hashedToken: hashed,
      userId: user.id,
      email: null,
      organizationId: null,
      metadata: {},
      expiresAt,
    });

    const link = `${this.config.appUrl}/magic-link?token=${plain}`;
    await this.ports.emailSender.send({
      to: user.email,
      subject: `Your ${this.config.appName} sign-in link`,
      html: `<p>Hi ${escapeHtml(user.name)},</p><p>Click the link below to sign in to ${escapeHtml(
        this.config.appName,
      )}. It expires in ${this.config.ttlMinutes} minutes.</p><p><a href="${link}">${link}</a></p>`,
      text: `Hi ${user.name},\n\nClick the link below to sign in to ${this.config.appName}. It expires in ${this.config.ttlMinutes} minutes.\n\n${link}\n`,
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
