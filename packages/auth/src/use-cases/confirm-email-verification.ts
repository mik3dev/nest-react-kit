import {
  TokenAlreadyConsumedError,
  TokenExpiredError,
  TokenNotFoundError,
  UserNotFoundError,
  type Clock,
  type TokenGenerator,
  type UnitOfWork,
  type UserRepository,
  type VerificationTokenRepository,
} from '@repo/core';
import type { EmailSender } from '../ports/email-sender.js';

export interface ConfirmEmailVerificationRepos {
  users: UserRepository;
  verificationTokens: VerificationTokenRepository;
  uow: UnitOfWork;
}

export interface ConfirmEmailVerificationPorts {
  tokens: TokenGenerator;
  clock: Clock;
  emailSender: EmailSender;
}

export interface ConfirmEmailVerificationConfig {
  appName: string;
  appUrl: string;
}

export interface ConfirmEmailVerificationInput {
  tokenPlain: string;
}

export class ConfirmEmailVerification {
  constructor(
    private readonly repos: ConfirmEmailVerificationRepos,
    private readonly ports: ConfirmEmailVerificationPorts,
    private readonly config: ConfirmEmailVerificationConfig,
  ) {}

  async execute(input: ConfirmEmailVerificationInput): Promise<void> {
    const hashed = this.ports.tokens.hash(input.tokenPlain);
    const token = await this.repos.verificationTokens.findByHashedToken(hashed);
    if (!token || token.purpose !== 'email_verification') {
      throw new TokenNotFoundError();
    }
    if (token.consumedAt) throw new TokenAlreadyConsumedError();
    if (token.expiresAt.getTime() <= this.ports.clock.now().getTime()) {
      throw new TokenExpiredError();
    }

    if (!token.userId) throw new UserNotFoundError();
    const user = await this.repos.users.findById(token.userId);
    if (!user) throw new UserNotFoundError();

    await this.repos.uow.run(async () => {
      await this.repos.users.update(user.id, {
        emailVerifiedAt: this.ports.clock.now(),
      });
      await this.repos.verificationTokens.consume(token.id);
    });

    await this.ports.emailSender.send({
      to: user.email,
      subject: `Welcome to ${this.config.appName}`,
      html: `<p>Hi ${escapeHtml(user.name)},</p><p>Your email has been verified. Welcome to ${escapeHtml(
        this.config.appName,
      )}! You can sign in at <a href="${this.config.appUrl}">${this.config.appUrl}</a>.</p>`,
      text: `Hi ${user.name},\n\nYour email has been verified. Welcome to ${this.config.appName}! You can sign in at ${this.config.appUrl}.\n`,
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
