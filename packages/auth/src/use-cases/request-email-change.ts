import {
  EmailAlreadyInUseError,
  InvalidCredentialsError,
  SameEmailError,
  UserNotFoundError,
  type Clock,
  type Id,
  type PasswordHasher,
  type TokenGenerator,
  type UserRepository,
  type VerificationTokenRepository,
} from '@repo/core';
import type { EmailSender } from '../ports/email-sender.js';

export interface RequestEmailChangeRepos {
  users: UserRepository;
  verificationTokens: VerificationTokenRepository;
}

export interface RequestEmailChangePorts {
  hasher: PasswordHasher;
  tokens: TokenGenerator;
  clock: Clock;
  emailSender: EmailSender;
}

export interface RequestEmailChangeConfig {
  appName: string;
  appUrl: string;
  ttlMinutes: number;
}

export interface RequestEmailChangeInput {
  userId: Id;
  newEmail: string;
  currentPassword: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export class RequestEmailChange {
  constructor(
    private readonly repos: RequestEmailChangeRepos,
    private readonly ports: RequestEmailChangePorts,
    private readonly config: RequestEmailChangeConfig,
  ) {}

  async execute(input: RequestEmailChangeInput): Promise<void> {
    const user = await this.repos.users.findById(input.userId);
    if (!user) throw new UserNotFoundError();
    if (!user.hashedPassword) throw new InvalidCredentialsError();

    const ok = await this.ports.hasher.verify(
      input.currentPassword,
      user.hashedPassword,
    );
    if (!ok) throw new InvalidCredentialsError();

    const newEmail = input.newEmail.toLowerCase().trim();
    if (newEmail === user.email) {
      throw new SameEmailError();
    }

    const existing = await this.repos.users.findByEmail(newEmail);
    if (existing) {
      throw new EmailAlreadyInUseError();
    }

    // Drop any pending email_change tokens for this user
    await this.repos.verificationTokens.deletePendingByUserAndPurpose(
      user.id,
      'email_change',
    );

    const { plain, hashed } = this.ports.tokens.generate(32);
    const expiresAt = new Date(
      this.ports.clock.now().getTime() + this.config.ttlMinutes * 60_000,
    );
    await this.repos.verificationTokens.create({
      purpose: 'email_change',
      hashedToken: hashed,
      userId: user.id,
      email: newEmail,
      organizationId: null,
      metadata: { oldEmail: user.email },
      expiresAt,
    });

    const link = `${this.config.appUrl}/confirm-email-change?token=${plain}`;
    await this.ports.emailSender.send({
      to: newEmail,
      subject: `Confirm your new email for ${this.config.appName}`,
      html: `<p>Hi ${escapeHtml(user.name)},</p><p>Please confirm your new email address for ${escapeHtml(
        this.config.appName,
      )}. This link expires in ${this.config.ttlMinutes} minutes.</p><p><a href="${link}">${link}</a></p>`,
      text: `Hi ${user.name},\n\nPlease confirm your new email address for ${this.config.appName}.\n\n${link}\n\n(expires in ${this.config.ttlMinutes} minutes)\n`,
    });
  }
}
