import type { InvitationEmailProps } from './templates/invitation.js';
import type { MagicLinkEmailProps } from './templates/magic-link.js';
import type { ResetPasswordEmailProps } from './templates/reset-password.js';
import type { VerifyEmailEmailProps } from './templates/verify-email.js';
import type { WelcomeEmailProps } from './templates/welcome.js';

export interface SubjectBuilders {
  'magic-link': (props: MagicLinkEmailProps) => string;
  'verify-email': (props: VerifyEmailEmailProps) => string;
  'reset-password': (props: ResetPasswordEmailProps) => string;
  invitation: (props: InvitationEmailProps) => string;
  welcome: (props: WelcomeEmailProps) => string;
}

export const SUBJECTS: SubjectBuilders = {
  'magic-link': (p) => `Your ${p.appName} sign-in link`,
  'verify-email': (p) => `Verify your email for ${p.appName}`,
  'reset-password': (p) => `Reset your ${p.appName} password`,
  invitation: (p) =>
    `${p.inviterName} invited you to ${p.organizationName} on ${p.appName}`,
  welcome: (p) => `Welcome to ${p.appName}`,
};
