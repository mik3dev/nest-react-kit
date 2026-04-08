# Plan 4 — `@repo/emails` react-email Package Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the isolated `@repo/emails` package using react-email + tailwind with a type-safe `renderEmail(name, props)` API and five templates: `magic-link`, `verify-email`, `reset-password`, `invitation`, `welcome`. Also create `@repo/design-tokens` for shared palette/typography consumed by emails today and `apps/web` in Plan 5+.

**Architecture:** `@repo/design-tokens` is a pure TypeScript package exposing constants (colors, font stacks, spacing). `@repo/emails` depends on `@repo/design-tokens` + `react` + `@react-email/components` + `@react-email/render` + `@react-email/tailwind`. Templates are React components in TSX; `renderEmail()` is a single type-safe entry point that maps template names to components and produces `{ html, text, subject }`. Tests use Vitest and call `renderEmail()` to assert output shape (HTML contains the link, text version is present, subject matches pattern). Backend consumers import `renderEmail` only — React runs only inside this package.

**Tech Stack:** TypeScript 5.6, React 18, Vitest, @react-email/components, @react-email/render, @react-email/tailwind, @repo/design-tokens.

**Reference spec:** `docs/superpowers/specs/2026-04-07-auth-and-user-management-design.md` (§8 — Emails)

**Milestone:** `pnpm --filter @repo/emails test` passes the rendering tests for all five templates. `pnpm --filter @repo/design-tokens build` compiles. `pnpm build` is 8/8 green. No regressions in any existing package.

---

## File Structure

```
packages/design-tokens/
├── package.json
├── tsconfig.json
└── src/
    ├── index.ts          barrel
    ├── colors.ts         brand + semantic palette
    ├── typography.ts     font families + sizes
    └── spacing.ts        spacing scale

packages/emails/
├── package.json
├── tsconfig.json
├── vitest.config.ts
├── src/
│   ├── index.ts                          renderEmail + types
│   ├── subjects.ts                       type-safe subject map
│   ├── components/
│   │   ├── layout.tsx                    Layout: header + body + footer
│   │   ├── button.tsx                    Styled CTA
│   │   └── code.tsx                      Token code box
│   └── templates/
│       ├── magic-link.tsx
│       ├── verify-email.tsx
│       ├── reset-password.tsx
│       ├── invitation.tsx
│       └── welcome.tsx
└── tests/
    └── render-email.test.ts              per-template render assertions
```

---

## Task 1: Scaffold `@repo/design-tokens`

**Files:**
- Create: `packages/design-tokens/package.json`
- Create: `packages/design-tokens/tsconfig.json`
- Create: `packages/design-tokens/src/index.ts`

- [ ] **Step 1: `package.json`**

```json
{
  "name": "@repo/design-tokens",
  "version": "0.0.1",
  "private": true,
  "type": "module",
  "main": "./src/index.ts",
  "types": "./src/index.ts",
  "exports": {
    ".": "./src/index.ts"
  },
  "scripts": {
    "build": "tsc -p tsconfig.json",
    "lint": "tsc --noEmit",
    "clean": "rm -rf dist .turbo"
  },
  "devDependencies": {
    "typescript": "^5.6.3"
  }
}
```

- [ ] **Step 2: `tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "lib": ["ES2022"],
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "noImplicitOverride": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "declaration": true,
    "outDir": "./dist",
    "rootDir": "./src"
  },
  "include": ["src/**/*"],
  "exclude": ["node_modules", "dist"]
}
```

- [ ] **Step 3: `src/index.ts` stub**

```ts
export {};
```

- [ ] **Step 4: Install + build**

```bash
pnpm install
pnpm --filter @repo/design-tokens build
```

- [ ] **Step 5: Commit**

```bash
git add packages/design-tokens pnpm-lock.yaml
git commit -m "feat(design-tokens): scaffold @repo/design-tokens package"
```

---

## Task 2: Define design tokens (colors, typography, spacing)

**Files:**
- Create: `packages/design-tokens/src/colors.ts`
- Create: `packages/design-tokens/src/typography.ts`
- Create: `packages/design-tokens/src/spacing.ts`
- Modify: `packages/design-tokens/src/index.ts`

- [ ] **Step 1: Colors**

```ts
export const COLORS = {
  brand: {
    50: '#eef2ff',
    100: '#e0e7ff',
    500: '#6366f1',
    600: '#4f46e5',
    700: '#4338ca',
    900: '#312e81',
  },
  neutral: {
    0: '#ffffff',
    50: '#f9fafb',
    100: '#f3f4f6',
    200: '#e5e7eb',
    300: '#d1d5db',
    500: '#6b7280',
    700: '#374151',
    900: '#111827',
  },
  danger: {
    500: '#ef4444',
    600: '#dc2626',
  },
  success: {
    500: '#22c55e',
    600: '#16a34a',
  },
} as const;

export type ColorFamily = keyof typeof COLORS;
```

- [ ] **Step 2: Typography**

```ts
export const TYPOGRAPHY = {
  fontFamily: {
    sans: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
    mono: 'ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace',
  },
  fontSize: {
    xs: '12px',
    sm: '14px',
    base: '16px',
    lg: '18px',
    xl: '20px',
    '2xl': '24px',
    '3xl': '30px',
  },
  lineHeight: {
    tight: '1.25',
    normal: '1.5',
    relaxed: '1.75',
  },
  fontWeight: {
    normal: '400',
    medium: '500',
    semibold: '600',
    bold: '700',
  },
} as const;
```

- [ ] **Step 3: Spacing**

```ts
export const SPACING = {
  0: '0px',
  1: '4px',
  2: '8px',
  3: '12px',
  4: '16px',
  5: '20px',
  6: '24px',
  8: '32px',
  10: '40px',
  12: '48px',
  16: '64px',
} as const;

export const RADIUS = {
  none: '0px',
  sm: '4px',
  md: '6px',
  lg: '8px',
  xl: '12px',
  full: '9999px',
} as const;
```

- [ ] **Step 4: Update barrel**

Replace `packages/design-tokens/src/index.ts` with:

```ts
export * from './colors.js';
export * from './typography.js';
export * from './spacing.js';
```

- [ ] **Step 5: Build + commit**

```bash
pnpm --filter @repo/design-tokens build
git add packages/design-tokens/src
git commit -m "feat(design-tokens): add colors, typography and spacing tokens"
```

---

## Task 3: Scaffold `@repo/emails`

**Files:**
- Create: `packages/emails/package.json`
- Create: `packages/emails/tsconfig.json`
- Create: `packages/emails/vitest.config.ts`
- Create: `packages/emails/src/index.ts`

- [ ] **Step 1: `package.json`**

```json
{
  "name": "@repo/emails",
  "version": "0.0.1",
  "private": true,
  "type": "module",
  "main": "./src/index.ts",
  "types": "./src/index.ts",
  "exports": {
    ".": "./src/index.ts"
  },
  "scripts": {
    "build": "tsc -p tsconfig.json",
    "test": "vitest run",
    "test:watch": "vitest",
    "lint": "tsc --noEmit",
    "clean": "rm -rf dist .turbo"
  },
  "dependencies": {
    "@react-email/components": "^0.0.31",
    "@react-email/render": "^1.0.4",
    "@react-email/tailwind": "^1.0.4",
    "@repo/design-tokens": "workspace:*",
    "react": "^18.3.1"
  },
  "devDependencies": {
    "@types/react": "^18.3.12",
    "typescript": "^5.6.3",
    "vitest": "^2.1.8",
    "@vitest/coverage-v8": "^2.1.8"
  }
}
```

- [ ] **Step 2: `tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "lib": ["ES2022", "DOM"],
    "jsx": "react-jsx",
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "noImplicitOverride": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "declaration": true,
    "outDir": "./dist",
    "rootDir": "./src"
  },
  "include": ["src/**/*"],
  "exclude": ["node_modules", "dist", "tests"]
}
```

Note: `"jsx": "react-jsx"` is required so the `.tsx` templates compile without explicit React imports.

- [ ] **Step 3: `vitest.config.ts`**

```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    globals: false,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      include: ['src/**/*.{ts,tsx}'],
    },
  },
});
```

- [ ] **Step 4: `src/index.ts` stub**

```ts
export {};
```

- [ ] **Step 5: Install + build**

```bash
pnpm install
pnpm --filter @repo/emails build
```

Expected: all react-email deps install, build succeeds with an empty barrel.

- [ ] **Step 6: Commit**

```bash
git add packages/emails pnpm-lock.yaml
git commit -m "feat(emails): scaffold @repo/emails package with react-email deps"
```

---

## Task 4: Shared Layout / Button / Code components

**Files:**
- Create: `packages/emails/src/components/layout.tsx`
- Create: `packages/emails/src/components/button.tsx`
- Create: `packages/emails/src/components/code.tsx`

- [ ] **Step 1: Button**

Create `packages/emails/src/components/button.tsx`:

```tsx
import { Button as RButton } from '@react-email/components';
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from '@repo/design-tokens';

interface ButtonProps {
  href: string;
  children: React.ReactNode;
}

export function Button({ href, children }: ButtonProps) {
  return (
    <RButton
      href={href}
      style={{
        backgroundColor: COLORS.brand[600],
        color: COLORS.neutral[0],
        padding: `${SPACING[3]} ${SPACING[6]}`,
        borderRadius: RADIUS.md,
        fontFamily: TYPOGRAPHY.fontFamily.sans,
        fontWeight: TYPOGRAPHY.fontWeight.semibold,
        fontSize: TYPOGRAPHY.fontSize.base,
        textDecoration: 'none',
        display: 'inline-block',
      }}
    >
      {children}
    </RButton>
  );
}
```

- [ ] **Step 2: Code**

Create `packages/emails/src/components/code.tsx`:

```tsx
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from '@repo/design-tokens';

interface CodeProps {
  children: React.ReactNode;
}

export function Code({ children }: CodeProps) {
  return (
    <span
      style={{
        backgroundColor: COLORS.neutral[100],
        color: COLORS.neutral[900],
        padding: `${SPACING[1]} ${SPACING[2]}`,
        borderRadius: RADIUS.sm,
        fontFamily: TYPOGRAPHY.fontFamily.mono,
        fontSize: TYPOGRAPHY.fontSize.sm,
      }}
    >
      {children}
    </span>
  );
}
```

- [ ] **Step 3: Layout**

Create `packages/emails/src/components/layout.tsx`:

```tsx
import {
  Body,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Preview,
  Section,
  Text,
} from '@react-email/components';
import { COLORS, SPACING, TYPOGRAPHY } from '@repo/design-tokens';

interface LayoutProps {
  appName: string;
  preview: string;
  heading: string;
  children: React.ReactNode;
}

export function Layout({ appName, preview, heading, children }: LayoutProps) {
  return (
    <Html>
      <Head />
      <Preview>{preview}</Preview>
      <Body
        style={{
          backgroundColor: COLORS.neutral[50],
          fontFamily: TYPOGRAPHY.fontFamily.sans,
          margin: 0,
          padding: 0,
        }}
      >
        <Container
          style={{
            backgroundColor: COLORS.neutral[0],
            maxWidth: '560px',
            margin: '0 auto',
            padding: SPACING[8],
            borderRadius: '8px',
            marginTop: SPACING[8],
            marginBottom: SPACING[8],
          }}
        >
          <Section>
            <Text
              style={{
                color: COLORS.brand[600],
                fontSize: TYPOGRAPHY.fontSize.sm,
                fontWeight: TYPOGRAPHY.fontWeight.semibold,
                letterSpacing: '0.05em',
                textTransform: 'uppercase',
                marginTop: 0,
                marginBottom: SPACING[4],
              }}
            >
              {appName}
            </Text>
            <Heading
              as="h1"
              style={{
                color: COLORS.neutral[900],
                fontSize: TYPOGRAPHY.fontSize['2xl'],
                fontWeight: TYPOGRAPHY.fontWeight.bold,
                lineHeight: TYPOGRAPHY.lineHeight.tight,
                marginTop: 0,
                marginBottom: SPACING[6],
              }}
            >
              {heading}
            </Heading>
          </Section>
          <Section style={{ color: COLORS.neutral[700], fontSize: TYPOGRAPHY.fontSize.base, lineHeight: TYPOGRAPHY.lineHeight.relaxed }}>
            {children}
          </Section>
          <Hr style={{ borderColor: COLORS.neutral[200], marginTop: SPACING[8], marginBottom: SPACING[4] }} />
          <Text
            style={{
              color: COLORS.neutral[500],
              fontSize: TYPOGRAPHY.fontSize.xs,
              lineHeight: TYPOGRAPHY.lineHeight.normal,
              marginTop: 0,
            }}
          >
            You received this email because an action was requested on your {appName} account. If you did not expect this, you can safely ignore it.
          </Text>
        </Container>
      </Body>
    </Html>
  );
}
```

- [ ] **Step 4: Build + commit**

```bash
pnpm --filter @repo/emails build
git add packages/emails/src/components
git commit -m "feat(emails): add Layout, Button and Code shared components"
```

---

## Task 5: Magic-link template

**Files:**
- Create: `packages/emails/src/templates/magic-link.tsx`

- [ ] **Step 1: Template**

```tsx
import { Text } from '@react-email/components';

import { Button } from '../components/button.js';
import { Layout } from '../components/layout.js';

export interface MagicLinkEmailProps {
  appName: string;
  userName: string;
  link: string;
  ttlMinutes: number;
}

export function MagicLinkEmail({
  appName,
  userName,
  link,
  ttlMinutes,
}: MagicLinkEmailProps) {
  return (
    <Layout
      appName={appName}
      preview={`Your sign-in link for ${appName}`}
      heading="Sign in to your account"
    >
      <Text style={{ marginTop: 0 }}>Hi {userName},</Text>
      <Text>
        Click the button below to sign in to {appName}. This link will expire in{' '}
        {ttlMinutes} minutes and can be used once.
      </Text>
      <Text style={{ textAlign: 'center', margin: '32px 0' }}>
        <Button href={link}>Sign in to {appName}</Button>
      </Text>
      <Text>
        If the button above doesn&apos;t work, copy and paste the following link
        into your browser:
      </Text>
      <Text style={{ wordBreak: 'break-all', fontSize: '14px' }}>{link}</Text>
    </Layout>
  );
}

export default MagicLinkEmail;
```

- [ ] **Step 2: Build + commit**

```bash
pnpm --filter @repo/emails build
git add packages/emails/src/templates/magic-link.tsx
git commit -m "feat(emails): add magic-link template"
```

---

## Task 6: Verify-email, reset-password, invitation, welcome templates

**Files:**
- Create: `packages/emails/src/templates/verify-email.tsx`
- Create: `packages/emails/src/templates/reset-password.tsx`
- Create: `packages/emails/src/templates/invitation.tsx`
- Create: `packages/emails/src/templates/welcome.tsx`

- [ ] **Step 1: verify-email**

```tsx
import { Text } from '@react-email/components';

import { Button } from '../components/button.js';
import { Layout } from '../components/layout.js';

export interface VerifyEmailEmailProps {
  appName: string;
  userName: string;
  link: string;
  ttlHours: number;
}

export function VerifyEmailEmail({
  appName,
  userName,
  link,
  ttlHours,
}: VerifyEmailEmailProps) {
  return (
    <Layout
      appName={appName}
      preview={`Verify your email for ${appName}`}
      heading="Confirm your email address"
    >
      <Text style={{ marginTop: 0 }}>Hi {userName},</Text>
      <Text>
        Welcome to {appName}. Please confirm your email address so you can
        unlock the full features of your account. This link expires in{' '}
        {ttlHours} hours.
      </Text>
      <Text style={{ textAlign: 'center', margin: '32px 0' }}>
        <Button href={link}>Verify my email</Button>
      </Text>
      <Text>Or copy this URL into your browser:</Text>
      <Text style={{ wordBreak: 'break-all', fontSize: '14px' }}>{link}</Text>
    </Layout>
  );
}

export default VerifyEmailEmail;
```

- [ ] **Step 2: reset-password**

```tsx
import { Text } from '@react-email/components';

import { Button } from '../components/button.js';
import { Layout } from '../components/layout.js';

export interface ResetPasswordEmailProps {
  appName: string;
  userName: string;
  link: string;
  ttlMinutes: number;
}

export function ResetPasswordEmail({
  appName,
  userName,
  link,
  ttlMinutes,
}: ResetPasswordEmailProps) {
  return (
    <Layout
      appName={appName}
      preview={`Reset your ${appName} password`}
      heading="Reset your password"
    >
      <Text style={{ marginTop: 0 }}>Hi {userName},</Text>
      <Text>
        Someone requested a password reset for your {appName} account. If it
        was you, click the button below to set a new password. This link
        expires in {ttlMinutes} minutes.
      </Text>
      <Text style={{ textAlign: 'center', margin: '32px 0' }}>
        <Button href={link}>Reset password</Button>
      </Text>
      <Text>If you did not request this, you can safely ignore this email.</Text>
      <Text>Or copy this URL into your browser:</Text>
      <Text style={{ wordBreak: 'break-all', fontSize: '14px' }}>{link}</Text>
    </Layout>
  );
}

export default ResetPasswordEmail;
```

- [ ] **Step 3: invitation**

```tsx
import { Text } from '@react-email/components';

import { Button } from '../components/button.js';
import { Layout } from '../components/layout.js';

export interface InvitationEmailProps {
  appName: string;
  organizationName: string;
  inviterName: string;
  role: string;
  link: string;
  ttlDays: number;
}

export function InvitationEmail({
  appName,
  organizationName,
  inviterName,
  role,
  link,
  ttlDays,
}: InvitationEmailProps) {
  return (
    <Layout
      appName={appName}
      preview={`${inviterName} invited you to ${organizationName}`}
      heading={`Join ${organizationName}`}
    >
      <Text style={{ marginTop: 0 }}>Hi,</Text>
      <Text>
        <strong>{inviterName}</strong> invited you to join{' '}
        <strong>{organizationName}</strong> on {appName} as{' '}
        <strong>{role}</strong>. Accept the invitation below to get started.
        This invitation expires in {ttlDays} days.
      </Text>
      <Text style={{ textAlign: 'center', margin: '32px 0' }}>
        <Button href={link}>Accept invitation</Button>
      </Text>
      <Text>Or copy this URL into your browser:</Text>
      <Text style={{ wordBreak: 'break-all', fontSize: '14px' }}>{link}</Text>
    </Layout>
  );
}

export default InvitationEmail;
```

- [ ] **Step 4: welcome**

```tsx
import { Text } from '@react-email/components';

import { Button } from '../components/button.js';
import { Layout } from '../components/layout.js';

export interface WelcomeEmailProps {
  appName: string;
  userName: string;
  appUrl: string;
}

export function WelcomeEmail({
  appName,
  userName,
  appUrl,
}: WelcomeEmailProps) {
  return (
    <Layout
      appName={appName}
      preview={`Welcome to ${appName}`}
      heading={`Welcome to ${appName}`}
    >
      <Text style={{ marginTop: 0 }}>Hi {userName},</Text>
      <Text>
        Your email has been verified and your account is ready to go. You can
        sign in to {appName} using the button below.
      </Text>
      <Text style={{ textAlign: 'center', margin: '32px 0' }}>
        <Button href={appUrl}>Open {appName}</Button>
      </Text>
      <Text>Thanks for joining us — we&apos;re glad you&apos;re here.</Text>
    </Layout>
  );
}

export default WelcomeEmail;
```

- [ ] **Step 5: Build + commit**

```bash
pnpm --filter @repo/emails build
git add packages/emails/src/templates
git commit -m "feat(emails): add verify-email, reset-password, invitation, welcome templates"
```

---

## Task 7: `renderEmail` type-safe API (TDD)

**Files:**
- Create: `packages/emails/src/subjects.ts`
- Create: `packages/emails/tests/render-email.test.ts`
- Modify: `packages/emails/src/index.ts`

- [ ] **Step 1: Failing test**

Create `packages/emails/tests/render-email.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { renderEmail } from '../src/index.js';

const APP = 'nest-react-kit';

describe('renderEmail', () => {
  it('renders the magic-link template', async () => {
    const result = await renderEmail('magic-link', {
      appName: APP,
      userName: 'Miguel',
      link: 'https://app.test/magic-link?token=abc',
      ttlMinutes: 15,
    });
    expect(result.html).toContain('https://app.test/magic-link?token=abc');
    expect(result.html).toContain('Miguel');
    expect(result.text).toContain('https://app.test/magic-link?token=abc');
    expect(result.subject).toContain(APP);
    expect(result.subject.toLowerCase()).toContain('sign-in');
  });

  it('renders the verify-email template', async () => {
    const result = await renderEmail('verify-email', {
      appName: APP,
      userName: 'Miguel',
      link: 'https://app.test/verify-email?token=abc',
      ttlHours: 24,
    });
    expect(result.html).toContain('https://app.test/verify-email?token=abc');
    expect(result.text).toContain('https://app.test/verify-email?token=abc');
    expect(result.subject.toLowerCase()).toContain('verify');
    expect(result.subject).toContain(APP);
  });

  it('renders the reset-password template', async () => {
    const result = await renderEmail('reset-password', {
      appName: APP,
      userName: 'Miguel',
      link: 'https://app.test/reset-password?token=abc',
      ttlMinutes: 30,
    });
    expect(result.html).toContain('https://app.test/reset-password?token=abc');
    expect(result.text).toContain('https://app.test/reset-password?token=abc');
    expect(result.subject.toLowerCase()).toContain('reset');
    expect(result.subject).toContain(APP);
  });

  it('renders the invitation template', async () => {
    const result = await renderEmail('invitation', {
      appName: APP,
      organizationName: 'Acme',
      inviterName: 'Alice',
      role: 'admin',
      link: 'https://app.test/accept-invitation?token=abc',
      ttlDays: 7,
    });
    expect(result.html).toContain('Acme');
    expect(result.html).toContain('Alice');
    expect(result.html).toContain('admin');
    expect(result.html).toContain('https://app.test/accept-invitation?token=abc');
    expect(result.text).toContain('Acme');
    expect(result.subject).toContain('Acme');
  });

  it('renders the welcome template', async () => {
    const result = await renderEmail('welcome', {
      appName: APP,
      userName: 'Miguel',
      appUrl: 'https://app.test',
    });
    expect(result.html).toContain('Miguel');
    expect(result.html).toContain('https://app.test');
    expect(result.text).toContain('Miguel');
    expect(result.subject.toLowerCase()).toContain('welcome');
    expect(result.subject).toContain(APP);
  });
});
```

- [ ] **Step 2: Run — verify FAILS**

```bash
pnpm --filter @repo/emails test
```

Expected: FAIL — `renderEmail` is not exported from `../src/index.js`.

- [ ] **Step 3: Create `subjects.ts`**

```ts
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
```

- [ ] **Step 4: Implement `renderEmail`**

Replace `packages/emails/src/index.ts` with:

```ts
import type { ComponentType, ReactElement } from 'react';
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
  const Template = TEMPLATES[name] as ComponentType<TemplatePropsMap[N]>;
  const element = Template(props) as ReactElement;
  const html = await render(element);
  const text = await render(element, { plainText: true });
  const subject = SUBJECTS[name](props as never);
  return { html, text, subject };
}
```

- [ ] **Step 5: Run — verify PASSES**

```bash
pnpm --filter @repo/emails test
```

Expected: all 5 tests pass.

- [ ] **Step 6: Build**

```bash
pnpm --filter @repo/emails build
```

- [ ] **Step 7: Commit**

```bash
git add packages/emails/src/index.ts packages/emails/src/subjects.ts packages/emails/tests
git commit -m "feat(emails): add type-safe renderEmail API and tests"
```

---

## Task 8: Final verification

- [ ] **Step 1: Full monorepo build**

```bash
pnpm build
```

Expected: 8/8 successful (includes `@repo/design-tokens` and `@repo/emails` on top of the existing 6).

- [ ] **Step 2: Email test run**

```bash
pnpm --filter @repo/emails test
```

Expected: 5 render tests pass.

- [ ] **Step 3: Regression checks**

```bash
pnpm --filter @repo/auth test
pnpm --filter @repo/db-prisma test
pnpm --filter @repo/db-mongoose test
```

Expected: 138 / 46 / 46 tests all still green.

- [ ] **Step 4: Barrel smoke check**

```bash
node --input-type=module --eval "import('@repo/emails').then(m => console.log(Object.keys(m).sort().join('\n')));"
```

Expected to include:

```
renderEmail
```

(Type-only exports like `EmailName`, `MagicLinkEmailProps`, etc. do not appear at runtime — this is expected.)

- [ ] **Step 5: Plan complete**

`@repo/emails` is ready. `apps/api` in Plan 5 will depend on it via `import { renderEmail } from '@repo/emails'` and pass the rendered HTML + text + subject to its `EmailSender` implementations (console / SMTP / file).
