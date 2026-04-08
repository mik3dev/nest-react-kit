# Plan 6b — `apps/web` Password Auth Pages Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the four password-based auth pages to `apps/web`: LoginPage (password + "Send magic link" button), RegisterPage, ForgotPasswordPage, ResetPasswordPage (reads token from URL). Includes manually-installed shadcn/ui primitives (Button, Input, Label, Card, Alert), a domain-error-to-friendly-message mapper, and React Hook Form integration using `@repo/shared` DTOs as zod resolvers.

**Architecture:** shadcn/ui components live under `src/components/ui/` and are hand-written (not installed via CLI) for deterministic execution. Pages use `react-hook-form` directly with `zodResolver(@repo/shared/DTO)` — no shadcn `Form` wrapper needed. API layer extended with `forgotPassword`, `resetPassword`, `requestMagicLink` functions and corresponding hooks. An `errorMessages.ts` helper maps `ApiError.code` values (from `DomainErrorFilter` in the backend) to human-friendly Spanish messages. Each page has a smoke test via React Testing Library that mocks the relevant API function.

**Tech Stack:** React 18, React Router v7, React Hook Form, `@hookform/resolvers/zod`, `@repo/shared` zod DTOs, Tailwind CSS v3, Vitest + RTL.

**Reference spec:** `docs/superpowers/specs/2026-04-07-auth-and-user-management-design.md` (§9 — Frontend, §6 — Domain errors)

**Milestone:** The four pages render and submit forms against mocked API handlers. Typing a wrong password on login shows "Email o contraseña incorrectos". Running `pnpm --filter @repo/web test` passes the new tests plus the existing 3 smoke tests. `pnpm build && pnpm lint` green.

**Out of scope (Plan 6c):** VerifyEmail, MagicLink (auto-consume), AcceptInvitation pages. Real end-to-end tests against the API.

---

## File Structure

```
apps/web/
├── src/
│   ├── lib/
│   │   └── error-messages.ts           # maps ApiError code → friendly message
│   ├── components/
│   │   └── ui/                         # manually copied shadcn primitives
│   │       ├── button.tsx
│   │       ├── input.tsx
│   │       ├── label.tsx
│   │       ├── card.tsx
│   │       └── alert.tsx
│   ├── features/auth/
│   │   ├── api.ts                      # + forgotPassword, resetPassword, requestMagicLink
│   │   └── hooks.ts                    # + useForgotPassword, useResetPassword, useRequestMagicLink
│   └── routes/
│       ├── login-page.tsx              # replaces the placeholder
│       ├── register-page.tsx           # new
│       ├── forgot-password-page.tsx    # new
│       ├── reset-password-page.tsx     # new (reads ?token=)
│       └── index.tsx                   # + 3 new routes
└── tests/
    └── auth-pages.test.tsx             # 4 new smoke tests (one per page)
```

---

## Task 1: shadcn/ui primitives (manual copy)

**Files:**
- Create: `apps/web/src/components/ui/button.tsx`
- Create: `apps/web/src/components/ui/input.tsx`
- Create: `apps/web/src/components/ui/label.tsx`
- Create: `apps/web/src/components/ui/card.tsx`
- Create: `apps/web/src/components/ui/alert.tsx`
- Modify: `apps/web/package.json` (add `@radix-ui/react-label`, `@radix-ui/react-slot`)

- [ ] **Step 1: Add Radix primitives**

Edit `apps/web/package.json` and add to `dependencies`:

```json
"@radix-ui/react-label": "^2.1.1",
"@radix-ui/react-slot": "^1.1.1"
```

Then:

```bash
pnpm install
```

- [ ] **Step 2: `button.tsx`**

```tsx
import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '../../lib/cn.js';

const buttonVariants = cva(
  'inline-flex items-center justify-center whitespace-nowrap rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 disabled:pointer-events-none disabled:opacity-50',
  {
    variants: {
      variant: {
        primary: 'bg-brand-600 text-white hover:bg-brand-700',
        secondary:
          'border border-neutral-200 bg-white text-neutral-900 hover:bg-neutral-50',
        ghost: 'text-neutral-700 hover:bg-neutral-100',
        danger: 'bg-danger-600 text-white hover:bg-danger-500',
      },
      size: {
        sm: 'h-8 px-3',
        md: 'h-10 px-4',
        lg: 'h-12 px-6 text-base',
      },
    },
    defaultVariants: {
      variant: 'primary',
      size: 'md',
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : 'button';
    return (
      <Comp
        ref={ref}
        className={cn(buttonVariants({ variant, size }), className)}
        {...props}
      />
    );
  },
);
Button.displayName = 'Button';

export { buttonVariants };
```

- [ ] **Step 3: `input.tsx`**

```tsx
import * as React from 'react';

import { cn } from '../../lib/cn.js';

export type InputProps = React.InputHTMLAttributes<HTMLInputElement>;

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, ...props }, ref) => {
    return (
      <input
        type={type}
        ref={ref}
        className={cn(
          'flex h-10 w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm placeholder:text-neutral-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 disabled:cursor-not-allowed disabled:opacity-50',
          className,
        )}
        {...props}
      />
    );
  },
);
Input.displayName = 'Input';
```

- [ ] **Step 4: `label.tsx`**

```tsx
import * as React from 'react';
import * as LabelPrimitive from '@radix-ui/react-label';

import { cn } from '../../lib/cn.js';

export const Label = React.forwardRef<
  React.ElementRef<typeof LabelPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof LabelPrimitive.Root>
>(({ className, ...props }, ref) => (
  <LabelPrimitive.Root
    ref={ref}
    className={cn(
      'text-sm font-medium text-neutral-900 peer-disabled:cursor-not-allowed peer-disabled:opacity-70',
      className,
    )}
    {...props}
  />
));
Label.displayName = 'Label';
```

- [ ] **Step 5: `card.tsx`**

```tsx
import * as React from 'react';

import { cn } from '../../lib/cn.js';

export const Card = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
  <div
    ref={ref}
    className={cn(
      'rounded-lg border border-neutral-200 bg-white text-neutral-900 shadow-sm',
      className,
    )}
    {...props}
  />
));
Card.displayName = 'Card';

export const CardHeader = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
  <div ref={ref} className={cn('flex flex-col space-y-1 p-6', className)} {...props} />
));
CardHeader.displayName = 'CardHeader';

export const CardTitle = React.forwardRef<
  HTMLHeadingElement,
  React.HTMLAttributes<HTMLHeadingElement>
>(({ className, ...props }, ref) => (
  <h2
    ref={ref}
    className={cn('text-xl font-semibold leading-none tracking-tight', className)}
    {...props}
  />
));
CardTitle.displayName = 'CardTitle';

export const CardDescription = React.forwardRef<
  HTMLParagraphElement,
  React.HTMLAttributes<HTMLParagraphElement>
>(({ className, ...props }, ref) => (
  <p ref={ref} className={cn('text-sm text-neutral-500', className)} {...props} />
));
CardDescription.displayName = 'CardDescription';

export const CardContent = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
  <div ref={ref} className={cn('p-6 pt-0', className)} {...props} />
));
CardContent.displayName = 'CardContent';

export const CardFooter = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
  <div ref={ref} className={cn('flex items-center p-6 pt-0', className)} {...props} />
));
CardFooter.displayName = 'CardFooter';
```

- [ ] **Step 6: `alert.tsx`**

```tsx
import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '../../lib/cn.js';

const alertVariants = cva(
  'relative w-full rounded-lg border p-4 text-sm',
  {
    variants: {
      variant: {
        info: 'border-brand-500/30 bg-brand-50 text-brand-900',
        danger: 'border-danger-500/30 bg-danger-50 text-danger-600',
        success: 'border-success-500/30 bg-success-50 text-success-600',
      },
    },
    defaultVariants: {
      variant: 'info',
    },
  },
);

export interface AlertProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof alertVariants> {}

export const Alert = React.forwardRef<HTMLDivElement, AlertProps>(
  ({ className, variant, ...props }, ref) => (
    <div
      ref={ref}
      role="alert"
      className={cn(alertVariants({ variant }), className)}
      {...props}
    />
  ),
);
Alert.displayName = 'Alert';

export const AlertTitle = React.forwardRef<
  HTMLHeadingElement,
  React.HTMLAttributes<HTMLHeadingElement>
>(({ className, ...props }, ref) => (
  <h5
    ref={ref}
    className={cn('mb-1 font-medium leading-none', className)}
    {...props}
  />
));
AlertTitle.displayName = 'AlertTitle';

export const AlertDescription = React.forwardRef<
  HTMLParagraphElement,
  React.HTMLAttributes<HTMLParagraphElement>
>(({ className, ...props }, ref) => (
  <p ref={ref} className={cn('text-sm leading-relaxed', className)} {...props} />
));
AlertDescription.displayName = 'AlertDescription';
```

- [ ] **Step 7: Update danger/success palette in `@repo/design-tokens`**

The Alert variants reference `bg-danger-50` and `bg-success-50`, but the current palette only has `500` and `600` variants. Add `50` entries in `packages/design-tokens/src/colors.ts`:

```ts
danger: {
  50: '#fef2f2',
  500: '#ef4444',
  600: '#dc2626',
},
success: {
  50: '#f0fdf4',
  500: '#22c55e',
  600: '#16a34a',
},
```

And add `50` + `900` to the brand palette if missing (check `colors.ts` — the Alert info variant uses `bg-brand-50 text-brand-900`). If already present, leave as is.

- [ ] **Step 8: Build + commit**

```bash
pnpm --filter @repo/design-tokens build
pnpm --filter @repo/web build
git add packages/design-tokens/src/colors.ts apps/web/src/components/ui apps/web/package.json pnpm-lock.yaml
git commit -m "feat(web): add shadcn-style UI primitives (Button, Input, Label, Card, Alert)"
```

---

## Task 2: Error message mapper

**Files:**
- Create: `apps/web/src/lib/error-messages.ts`

- [ ] **Step 1: Create the mapper**

```ts
import { ApiError } from './api-error.js';

const MESSAGES: Record<string, string> = {
  validation_failed: 'Revisa los campos del formulario.',
  invalid_credentials: 'Email o contraseña incorrectos.',
  email_already_registered: 'Ese email ya está registrado.',
  email_not_verified: 'Debes verificar tu email antes de continuar.',
  account_locked:
    'Cuenta bloqueada temporalmente por demasiados intentos fallidos.',
  token_expired: 'Este enlace expiró. Solicita uno nuevo.',
  token_already_consumed: 'Este enlace ya fue utilizado.',
  token_not_found: 'Enlace inválido o inexistente.',
  insufficient_scope: 'No tienes permiso para esta acción.',
  not_a_member: 'No eres miembro de esta organización.',
  api_key_revoked: 'Esta API key fue revocada.',
  api_key_expired: 'Esta API key expiró.',
  ip_not_allowed: 'Tu IP no está permitida para esta API key.',
  csrf_token_mismatch: 'Sesión expirada. Recarga la página.',
  organization_slug_taken: 'Ya existe una organización con ese nombre.',
  cannot_remove_last_owner: 'No puedes quitar al último owner de la organización.',
  throttled: 'Demasiados intentos. Intenta de nuevo en unos minutos.',
};

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 429) return MESSAGES.throttled!;
    const message = MESSAGES[error.code];
    if (message) return message;
  }
  return 'Ha ocurrido un error inesperado. Inténtalo de nuevo.';
}
```

- [ ] **Step 2: Build + commit**

```bash
pnpm --filter @repo/web build
git add apps/web/src/lib/error-messages.ts
git commit -m "feat(web): add errorMessage helper mapping ApiError codes to UI strings"
```

---

## Task 3: Extend auth API + hooks

**Files:**
- Modify: `apps/web/src/features/auth/api.ts`
- Modify: `apps/web/src/features/auth/hooks.ts`

- [ ] **Step 1: Extend `api.ts`**

Add these exports at the end of the existing file:

```ts
import type {
  ForgotPasswordDto,
  MagicLinkRequestDto,
  ResetPasswordDto,
} from '@repo/shared';

export async function forgotPassword(
  input: ForgotPasswordDto,
): Promise<{ ok: true }> {
  return apiFetch<{ ok: true }>('/auth/forgot-password', {
    method: 'POST',
    body: input,
  });
}

export async function resetPassword(
  input: ResetPasswordDto,
): Promise<{ ok: true }> {
  return apiFetch<{ ok: true }>('/auth/reset-password', {
    method: 'POST',
    body: input,
  });
}

export async function requestMagicLink(
  input: MagicLinkRequestDto,
): Promise<{ ok: true }> {
  return apiFetch<{ ok: true }>('/auth/magic-link/request', {
    method: 'POST',
    body: input,
  });
}
```

- [ ] **Step 2: Extend `hooks.ts`**

Add these exports at the end:

```ts
import type {
  ForgotPasswordDto,
  MagicLinkRequestDto,
  ResetPasswordDto,
} from '@repo/shared';

import {
  forgotPassword,
  requestMagicLink,
  resetPassword,
} from './api.js';

export function useForgotPassword(): UseMutationResult<
  { ok: true },
  ApiError,
  ForgotPasswordDto
> {
  return useMutation<{ ok: true }, ApiError, ForgotPasswordDto>({
    mutationFn: forgotPassword,
  });
}

export function useResetPassword(): UseMutationResult<
  { ok: true },
  ApiError,
  ResetPasswordDto
> {
  return useMutation<{ ok: true }, ApiError, ResetPasswordDto>({
    mutationFn: resetPassword,
  });
}

export function useRequestMagicLink(): UseMutationResult<
  { ok: true },
  ApiError,
  MagicLinkRequestDto
> {
  return useMutation<{ ok: true }, ApiError, MagicLinkRequestDto>({
    mutationFn: requestMagicLink,
  });
}
```

- [ ] **Step 3: Build + commit**

```bash
pnpm --filter @repo/web build
git add apps/web/src/features/auth
git commit -m "feat(web): add forgot/reset/magic-link API + hooks"
```

---

## Task 4: `LoginPage` with password + magic link button

**Files:**
- Modify: `apps/web/src/routes/login-page.tsx`

- [ ] **Step 1: Replace the placeholder**

Replace the contents of `apps/web/src/routes/login-page.tsx` with:

```tsx
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router-dom';
import { LoginDto } from '@repo/shared';

import { Alert, AlertDescription } from '../components/ui/alert.js';
import { Button } from '../components/ui/button.js';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '../components/ui/card.js';
import { Input } from '../components/ui/input.js';
import { Label } from '../components/ui/label.js';
import { useLogin, useRequestMagicLink } from '../features/auth/hooks.js';
import { errorMessage } from '../lib/error-messages.js';

type LoginFormValues = LoginDto;

export function LoginPage() {
  const navigate = useNavigate();
  const loginMutation = useLogin();
  const magicLinkMutation = useRequestMagicLink();
  const [magicLinkSent, setMagicLinkSent] = useState(false);

  const {
    register,
    handleSubmit,
    getValues,
    formState: { errors },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(LoginDto),
  });

  const onSubmit = handleSubmit(async (values) => {
    loginMutation.mutate(values, {
      onSuccess: () => navigate('/'),
    });
  });

  const onRequestMagicLink = () => {
    const email = getValues('email');
    if (!email) return;
    setMagicLinkSent(false);
    magicLinkMutation.mutate(
      { email },
      {
        onSuccess: () => setMagicLinkSent(true),
      },
    );
  };

  return (
    <Card className="w-full border-0 shadow-none">
      <CardHeader>
        <CardTitle>Sign in</CardTitle>
        <CardDescription>
          Ingresa a tu cuenta con email y contraseña, o recibe un enlace mágico.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              type="email"
              autoComplete="email"
              {...register('email')}
            />
            {errors.email ? (
              <p className="text-xs text-danger-600">{errors.email.message}</p>
            ) : null}
          </div>

          <div className="space-y-2">
            <Label htmlFor="password">Contraseña</Label>
            <Input
              id="password"
              type="password"
              autoComplete="current-password"
              {...register('password')}
            />
            {errors.password ? (
              <p className="text-xs text-danger-600">
                {errors.password.message}
              </p>
            ) : null}
          </div>

          {loginMutation.isError ? (
            <Alert variant="danger" role="alert">
              <AlertDescription>
                {errorMessage(loginMutation.error)}
              </AlertDescription>
            </Alert>
          ) : null}

          <Button
            type="submit"
            className="w-full"
            disabled={loginMutation.isPending}
          >
            {loginMutation.isPending ? 'Entrando…' : 'Entrar'}
          </Button>
        </form>

        <div className="mt-6 space-y-3">
          <div className="relative text-center text-xs uppercase text-neutral-500">
            <span className="bg-white px-2">o</span>
            <div className="absolute left-0 right-0 top-1/2 -z-10 h-px bg-neutral-200" />
          </div>

          <Button
            type="button"
            variant="secondary"
            className="w-full"
            disabled={magicLinkMutation.isPending}
            onClick={onRequestMagicLink}
          >
            {magicLinkMutation.isPending
              ? 'Enviando enlace…'
              : 'Enviarme un enlace mágico'}
          </Button>
          {magicLinkSent ? (
            <Alert variant="success">
              <AlertDescription>
                Si el email existe, te enviamos un enlace para iniciar sesión.
              </AlertDescription>
            </Alert>
          ) : null}
          {magicLinkMutation.isError ? (
            <Alert variant="danger">
              <AlertDescription>
                {errorMessage(magicLinkMutation.error)}
              </AlertDescription>
            </Alert>
          ) : null}
        </div>

        <p className="mt-6 text-center text-sm text-neutral-500">
          ¿No tienes cuenta?{' '}
          <Link
            to="/register"
            className="font-medium text-brand-600 hover:underline"
          >
            Regístrate
          </Link>
        </p>
        <p className="mt-2 text-center text-sm text-neutral-500">
          <Link
            to="/forgot-password"
            className="font-medium text-brand-600 hover:underline"
          >
            Olvidé mi contraseña
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
```

- [ ] **Step 2: Build + commit**

```bash
pnpm --filter @repo/web build
git add apps/web/src/routes/login-page.tsx
git commit -m "feat(web): implement LoginPage with password and magic link"
```

---

## Task 5: `RegisterPage`

**Files:**
- Create: `apps/web/src/routes/register-page.tsx`

- [ ] **Step 1: Create the page**

```tsx
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router-dom';
import { RegisterDto } from '@repo/shared';

import { Alert, AlertDescription } from '../components/ui/alert.js';
import { Button } from '../components/ui/button.js';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '../components/ui/card.js';
import { Input } from '../components/ui/input.js';
import { Label } from '../components/ui/label.js';
import { useLogin, useRegister } from '../features/auth/hooks.js';
import { errorMessage } from '../lib/error-messages.js';

type RegisterFormValues = RegisterDto;

export function RegisterPage() {
  const navigate = useNavigate();
  const registerMutation = useRegister();
  const loginMutation = useLogin();

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<RegisterFormValues>({
    resolver: zodResolver(RegisterDto),
  });

  const onSubmit = handleSubmit(async (values) => {
    registerMutation.mutate(values, {
      onSuccess: () => {
        loginMutation.mutate(
          { email: values.email, password: values.password },
          { onSuccess: () => navigate('/') },
        );
      },
    });
  });

  const isPending = registerMutation.isPending || loginMutation.isPending;
  const errorToShow = registerMutation.error ?? loginMutation.error;

  return (
    <Card className="w-full border-0 shadow-none">
      <CardHeader>
        <CardTitle>Crear cuenta</CardTitle>
        <CardDescription>
          Regístrate para empezar a usar la plataforma.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <div className="space-y-2">
            <Label htmlFor="name">Nombre</Label>
            <Input id="name" autoComplete="name" {...register('name')} />
            {errors.name ? (
              <p className="text-xs text-danger-600">{errors.name.message}</p>
            ) : null}
          </div>

          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              type="email"
              autoComplete="email"
              {...register('email')}
            />
            {errors.email ? (
              <p className="text-xs text-danger-600">{errors.email.message}</p>
            ) : null}
          </div>

          <div className="space-y-2">
            <Label htmlFor="password">Contraseña</Label>
            <Input
              id="password"
              type="password"
              autoComplete="new-password"
              {...register('password')}
            />
            {errors.password ? (
              <p className="text-xs text-danger-600">
                {errors.password.message}
              </p>
            ) : null}
          </div>

          {errorToShow ? (
            <Alert variant="danger">
              <AlertDescription>{errorMessage(errorToShow)}</AlertDescription>
            </Alert>
          ) : null}

          <Button type="submit" className="w-full" disabled={isPending}>
            {isPending ? 'Creando cuenta…' : 'Crear cuenta'}
          </Button>
        </form>

        <p className="mt-6 text-center text-sm text-neutral-500">
          ¿Ya tienes cuenta?{' '}
          <Link to="/login" className="font-medium text-brand-600 hover:underline">
            Inicia sesión
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
```

- [ ] **Step 2: Build + commit**

```bash
pnpm --filter @repo/web build
git add apps/web/src/routes/register-page.tsx
git commit -m "feat(web): implement RegisterPage with auto-login after signup"
```

---

## Task 6: `ForgotPasswordPage` + `ResetPasswordPage`

**Files:**
- Create: `apps/web/src/routes/forgot-password-page.tsx`
- Create: `apps/web/src/routes/reset-password-page.tsx`

- [ ] **Step 1: `forgot-password-page.tsx`**

```tsx
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
import { ForgotPasswordDto } from '@repo/shared';

import { Alert, AlertDescription } from '../components/ui/alert.js';
import { Button } from '../components/ui/button.js';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '../components/ui/card.js';
import { Input } from '../components/ui/input.js';
import { Label } from '../components/ui/label.js';
import { useForgotPassword } from '../features/auth/hooks.js';
import { errorMessage } from '../lib/error-messages.js';

type FormValues = ForgotPasswordDto;

export function ForgotPasswordPage() {
  const mutation = useForgotPassword();
  const [sent, setSent] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FormValues>({ resolver: zodResolver(ForgotPasswordDto) });

  const onSubmit = handleSubmit((values) => {
    setSent(false);
    mutation.mutate(values, { onSuccess: () => setSent(true) });
  });

  return (
    <Card className="w-full border-0 shadow-none">
      <CardHeader>
        <CardTitle>Recuperar contraseña</CardTitle>
        <CardDescription>
          Ingresa tu email y te enviaremos un enlace para cambiar tu contraseña.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              type="email"
              autoComplete="email"
              {...register('email')}
            />
            {errors.email ? (
              <p className="text-xs text-danger-600">{errors.email.message}</p>
            ) : null}
          </div>

          {mutation.isError ? (
            <Alert variant="danger">
              <AlertDescription>{errorMessage(mutation.error)}</AlertDescription>
            </Alert>
          ) : null}

          {sent ? (
            <Alert variant="success">
              <AlertDescription>
                Si el email existe, te enviamos un enlace para cambiar tu
                contraseña.
              </AlertDescription>
            </Alert>
          ) : null}

          <Button type="submit" className="w-full" disabled={mutation.isPending}>
            {mutation.isPending ? 'Enviando…' : 'Enviar enlace'}
          </Button>
        </form>

        <p className="mt-6 text-center text-sm text-neutral-500">
          <Link to="/login" className="font-medium text-brand-600 hover:underline">
            Volver al login
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
```

- [ ] **Step 2: `reset-password-page.tsx`**

```tsx
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { z } from 'zod';

import { Alert, AlertDescription } from '../components/ui/alert.js';
import { Button } from '../components/ui/button.js';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '../components/ui/card.js';
import { Input } from '../components/ui/input.js';
import { Label } from '../components/ui/label.js';
import { useResetPassword } from '../features/auth/hooks.js';
import { errorMessage } from '../lib/error-messages.js';

const FormSchema = z.object({
  newPassword: z.string().min(8).max(128),
});

type FormValues = z.infer<typeof FormSchema>;

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = params.get('token') ?? '';
  const mutation = useResetPassword();

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FormValues>({ resolver: zodResolver(FormSchema) });

  const onSubmit = handleSubmit((values) => {
    if (!token) return;
    mutation.mutate(
      { token, newPassword: values.newPassword },
      {
        onSuccess: () => navigate('/login'),
      },
    );
  });

  if (!token) {
    return (
      <Card className="w-full border-0 shadow-none">
        <CardHeader>
          <CardTitle>Enlace inválido</CardTitle>
          <CardDescription>
            Falta el token en la URL. Solicita un nuevo enlace desde la página
            de recuperación.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Link
            to="/forgot-password"
            className="text-sm font-medium text-brand-600 hover:underline"
          >
            Solicitar nuevo enlace
          </Link>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="w-full border-0 shadow-none">
      <CardHeader>
        <CardTitle>Nueva contraseña</CardTitle>
        <CardDescription>
          Ingresa tu nueva contraseña. Mínimo 8 caracteres.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <div className="space-y-2">
            <Label htmlFor="newPassword">Nueva contraseña</Label>
            <Input
              id="newPassword"
              type="password"
              autoComplete="new-password"
              {...register('newPassword')}
            />
            {errors.newPassword ? (
              <p className="text-xs text-danger-600">
                {errors.newPassword.message}
              </p>
            ) : null}
          </div>

          {mutation.isError ? (
            <Alert variant="danger">
              <AlertDescription>
                {errorMessage(mutation.error)}
              </AlertDescription>
            </Alert>
          ) : null}

          <Button type="submit" className="w-full" disabled={mutation.isPending}>
            {mutation.isPending ? 'Guardando…' : 'Guardar'}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
```

- [ ] **Step 3: Build + commit**

```bash
pnpm --filter @repo/web build
git add apps/web/src/routes/forgot-password-page.tsx apps/web/src/routes/reset-password-page.tsx
git commit -m "feat(web): implement ForgotPasswordPage and ResetPasswordPage"
```

---

## Task 7: Add routes + smoke tests

**Files:**
- Modify: `apps/web/src/routes/index.tsx`
- Create: `apps/web/tests/auth-pages.test.tsx`

- [ ] **Step 1: Update the router**

Replace `apps/web/src/routes/index.tsx` with:

```tsx
import { createBrowserRouter } from 'react-router-dom';

import { RequireAuth } from '../components/common/RequireAuth.js';
import { AppLayout } from './app-layout.js';
import { AuthLayout } from './auth-layout.js';
import { DashboardPage } from './dashboard-page.js';
import { ForgotPasswordPage } from './forgot-password-page.js';
import { LoginPage } from './login-page.js';
import { RegisterPage } from './register-page.js';
import { ResetPasswordPage } from './reset-password-page.js';

export const router = createBrowserRouter([
  {
    element: <AuthLayout />,
    children: [
      { path: '/login', element: <LoginPage /> },
      { path: '/register', element: <RegisterPage /> },
      { path: '/forgot-password', element: <ForgotPasswordPage /> },
      { path: '/reset-password', element: <ResetPasswordPage /> },
    ],
  },
  {
    element: <RequireAuth />,
    children: [
      {
        element: <AppLayout />,
        children: [
          { path: '/', element: <DashboardPage /> },
        ],
      },
    ],
  },
]);
```

- [ ] **Step 2: Create smoke tests**

Create `apps/web/tests/auth-pages.test.tsx`:

```tsx
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';

import { AuthLayout } from '../src/routes/auth-layout.js';
import { LoginPage } from '../src/routes/login-page.js';
import { RegisterPage } from '../src/routes/register-page.js';
import { ForgotPasswordPage } from '../src/routes/forgot-password-page.js';
import { ResetPasswordPage } from '../src/routes/reset-password-page.js';
import { createTestQueryClient } from '../src/test/test-query-client.js';
import { ApiError } from '../src/lib/api-error.js';
import * as authApi from '../src/features/auth/api.js';

function renderAt(path: string) {
  const client = createTestQueryClient();
  const router = createMemoryRouter(
    [
      {
        element: <AuthLayout />,
        children: [
          { path: '/login', element: <LoginPage /> },
          { path: '/register', element: <RegisterPage /> },
          { path: '/forgot-password', element: <ForgotPasswordPage /> },
          { path: '/reset-password', element: <ResetPasswordPage /> },
        ],
      },
      { path: '/', element: <div>Dashboard</div> },
    ],
    { initialEntries: [path] },
  );
  return render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

describe('Auth pages', () => {
  beforeEach(() => vi.restoreAllMocks());
  afterEach(() => vi.restoreAllMocks());

  describe('LoginPage', () => {
    it('renders the form with email and password fields', () => {
      renderAt('/login');
      expect(screen.getByRole('heading', { name: /sign in/i })).toBeInTheDocument();
      expect(screen.getByLabelText(/email/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/contraseña/i)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /entrar/i })).toBeInTheDocument();
    });

    it('shows a friendly error on invalid credentials', async () => {
      const user = userEvent.setup();
      vi.spyOn(authApi, 'login').mockRejectedValue(
        new ApiError(401, { error: 'invalid_credentials' }),
      );
      renderAt('/login');
      await user.type(screen.getByLabelText(/email/i), 'a@b.com');
      await user.type(screen.getByLabelText(/contraseña/i), 'wrong-password');
      await user.click(screen.getByRole('button', { name: /entrar/i }));
      await waitFor(() =>
        expect(
          screen.getByText(/email o contraseña incorrectos/i),
        ).toBeInTheDocument(),
      );
    });
  });

  describe('RegisterPage', () => {
    it('renders name, email and password fields', () => {
      renderAt('/register');
      expect(
        screen.getByRole('heading', { name: /crear cuenta/i }),
      ).toBeInTheDocument();
      expect(screen.getByLabelText(/nombre/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/email/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/contraseña/i)).toBeInTheDocument();
    });

    it('shows email already registered error', async () => {
      const user = userEvent.setup();
      vi.spyOn(authApi, 'register').mockRejectedValue(
        new ApiError(409, { error: 'email_already_registered' }),
      );
      renderAt('/register');
      await user.type(screen.getByLabelText(/nombre/i), 'Miguel');
      await user.type(screen.getByLabelText(/email/i), 'dup@example.com');
      await user.type(screen.getByLabelText(/contraseña/i), 'correct-horse');
      await user.click(screen.getByRole('button', { name: /crear cuenta/i }));
      await waitFor(() =>
        expect(
          screen.getByText(/ese email ya está registrado/i),
        ).toBeInTheDocument(),
      );
    });
  });

  describe('ForgotPasswordPage', () => {
    it('shows a success message after submitting', async () => {
      const user = userEvent.setup();
      vi.spyOn(authApi, 'forgotPassword').mockResolvedValue({ ok: true });
      renderAt('/forgot-password');
      await user.type(screen.getByLabelText(/email/i), 'a@b.com');
      await user.click(screen.getByRole('button', { name: /enviar enlace/i }));
      await waitFor(() =>
        expect(
          screen.getByText(/si el email existe/i),
        ).toBeInTheDocument(),
      );
    });
  });

  describe('ResetPasswordPage', () => {
    it('shows an invalid link message when no token is present', () => {
      renderAt('/reset-password');
      expect(
        screen.getByRole('heading', { name: /enlace inválido/i }),
      ).toBeInTheDocument();
    });

    it('shows a token_expired error mapped from the API', async () => {
      const user = userEvent.setup();
      vi.spyOn(authApi, 'resetPassword').mockRejectedValue(
        new ApiError(410, { error: 'token_expired' }),
      );
      renderAt('/reset-password?token=abc');
      await user.type(
        screen.getByLabelText(/nueva contraseña/i),
        'brand-new-pw',
      );
      await user.click(screen.getByRole('button', { name: /guardar/i }));
      await waitFor(() =>
        expect(
          screen.getByText(/este enlace expiró/i),
        ).toBeInTheDocument(),
      );
    });
  });
});
```

- [ ] **Step 3: Run tests + commit**

```bash
pnpm --filter @repo/web test
```

Expected: 3 existing + ~9 new = ~12 tests passing.

```bash
git add apps/web/src/routes/index.tsx apps/web/tests/auth-pages.test.tsx
git commit -m "test(web): add smoke tests for login/register/forgot/reset pages"
```

---

## Task 8: Final verification

- [ ] **Step 1: Full monorepo checks**

```bash
pnpm build    # 9/9
pnpm lint     # 9/9
pnpm test     # all green, +9 new web tests
```

- [ ] **Step 2: Manual dev**

```bash
pnpm --filter @repo/web dev &
WEB_PID=$!
sleep 3
curl -sS -o /dev/null -w "%{http_code}\n" http://localhost:5173/login
curl -sS -o /dev/null -w "%{http_code}\n" http://localhost:5173/register
curl -sS -o /dev/null -w "%{http_code}\n" http://localhost:5173/forgot-password
curl -sS -o /dev/null -w "%{http_code}\n" http://localhost:5173/reset-password?token=abc
kill $WEB_PID 2>/dev/null
```

Each should return 200.

- [ ] **Step 3: Plan complete**

`apps/web` now has Login, Register, Forgot-password, and Reset-password pages with real forms, validation via `@repo/shared` DTOs, and error mapping. Plan 6c adds the token-based pages (VerifyEmail, MagicLink, AcceptInvitation). Plan 6d adds the protected pages (Dashboard, Settings).
