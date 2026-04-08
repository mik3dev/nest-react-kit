import type { ComponentType, FunctionComponent, ReactElement } from 'react';
import { render } from '@react-email/render';

import { InvitationEmail, type InvitationEmailProps } from './templates/invitation.js';
import { MagicLinkEmail, type MagicLinkEmailProps } from './templates/magic-link.js';
import { ResetPasswordEmail, type ResetPasswordEmailProps } from './templates/reset-password.js';
import { VerifyEmailEmail, type VerifyEmailEmailProps } from './templates/verify-email.js';
import { WelcomeEmail, type WelcomeEmailProps } from './templates/welcome.js';
import { SUBJECTS } from './subjects.js';

export type {
  InvitationEmailProps,
  MagicLinkEmailProps,
  ResetPasswordEmailProps,
  VerifyEmailEmailProps,
  WelcomeEmailProps,
};

export interface TemplatePropsMap {
  'magic-link': MagicLinkEmailProps;
  'verify-email': VerifyEmailEmailProps;
  'reset-password': ResetPasswordEmailProps;
  invitation: InvitationEmailProps;
  welcome: WelcomeEmailProps;
}

export type EmailName = keyof TemplatePropsMap;

export type EmailProps<N extends EmailName> = TemplatePropsMap[N];

export interface RenderedEmail {
  html: string;
  text: string;
  subject: string;
}

const TEMPLATES: {
  [N in EmailName]: ComponentType<TemplatePropsMap[N]>;
} = {
  'magic-link': MagicLinkEmail,
  'verify-email': VerifyEmailEmail,
  'reset-password': ResetPasswordEmail,
  invitation: InvitationEmail,
  welcome: WelcomeEmail,
};

export async function renderEmail<N extends EmailName>(
  name: N,
  props: TemplatePropsMap[N],
): Promise<RenderedEmail> {
  const Template = TEMPLATES[name] as FunctionComponent<TemplatePropsMap[N]>;
  const element = Template(props) as ReactElement;
  const html = await render(element);
  const text = await render(element, { plainText: true });
  const subject = SUBJECTS[name](props as never);
  return { html, text, subject };
}
