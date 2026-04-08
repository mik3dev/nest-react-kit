# Plan 6c — `apps/web` Token URL Auth Pages Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the three token-URL auth pages to `apps/web`: `VerifyEmailPage` (auto-confirms), `MagicLinkPage` (auto-consumes + redirects to `/`), and `AcceptInvitationPage` (tabbed UI for existing-user vs register modes). Extend the auth API + hooks with `confirmEmailVerification`, `consumeMagicLink`, `acceptInvitation`. Add smoke tests per page.

**Architecture:** Each token-URL page follows the same mechanical pattern: read `?token=` via `useSearchParams()`, invoke a `useMutation` on mount via a guarded `useEffect` (fires only once even under StrictMode double-mount via a `ref` guard). Render one of four UI states — `pending`, `success`, `error`, `missing-token`. `MagicLinkPage` additionally invalidates the `['me']` query and navigates to `/` on success. `AcceptInvitationPage` does NOT auto-fire — it has a mode selector and a form.

**Tech Stack:** React 18, React Router v7, React Hook Form, `@hookform/resolvers/zod`, `@repo/shared`, TanStack Query v5.

**Reference spec:** `docs/superpowers/specs/2026-04-07-auth-and-user-management-design.md` (§6 — Flows)

**Milestone:** Three new pages wired into the router, four new API functions + three new hooks, nine smoke tests passing. Total @repo/web test count: 10 + ~9 = ~19.

**Out of scope (Plan 6d):** Protected pages (dashboard, settings), AppLayout sidebar, OrganizationSwitcher.

---

## Task 1: Extend auth API + hooks

**Files:**
- Modify: `apps/web/src/features/auth/api.ts`
- Modify: `apps/web/src/features/auth/hooks.ts`

- [ ] **Step 1: Extend `api.ts`**

Append to the existing file (keep all current imports and functions). Update the `@repo/shared` type import block to include `AcceptInvitationDto`:

```ts
import type {
  AcceptInvitationDto,
  MagicLinkConsumeDto,
  VerifyEmailConfirmDto,
} from '@repo/shared';
```

Then add at the end of the file:

```ts
export async function confirmEmailVerification(
  input: VerifyEmailConfirmDto,
): Promise<{ ok: true }> {
  return apiFetch<{ ok: true }>('/auth/verify-email/confirm', {
    method: 'POST',
    body: input,
  });
}

export async function consumeMagicLink(
  input: MagicLinkConsumeDto,
): Promise<{ ok: true }> {
  return apiFetch<{ ok: true }>('/auth/magic-link/consume', {
    method: 'POST',
    body: input,
  });
}

export async function acceptInvitation(
  input: AcceptInvitationDto,
): Promise<{ ok: true; userId: string; membershipId: string }> {
  return apiFetch<{ ok: true; userId: string; membershipId: string }>(
    '/auth/invitations/accept',
    {
      method: 'POST',
      body: input,
    },
  );
}
```

- [ ] **Step 2: Extend `hooks.ts`**

Update the existing `@repo/shared` type import block to include the new DTOs:

```ts
import type {
  AcceptInvitationDto,
  MagicLinkConsumeDto,
  VerifyEmailConfirmDto,
} from '@repo/shared';
```

And add the new function imports to the existing `./api.js` import:

```ts
import {
  acceptInvitation,
  confirmEmailVerification,
  consumeMagicLink,
  // ... existing imports preserved
} from './api.js';
```

Then append the new hooks at the end:

```ts
export function useConfirmEmailVerification(): UseMutationResult<
  { ok: true },
  ApiError,
  VerifyEmailConfirmDto
> {
  return useMutation<{ ok: true }, ApiError, VerifyEmailConfirmDto>({
    mutationFn: confirmEmailVerification,
  });
}

export function useConsumeMagicLink(): UseMutationResult<
  { ok: true },
  ApiError,
  MagicLinkConsumeDto
> {
  const qc = useQueryClient();
  return useMutation<{ ok: true }, ApiError, MagicLinkConsumeDto>({
    mutationFn: consumeMagicLink,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ME_QUERY_KEY });
    },
  });
}

export function useAcceptInvitation(): UseMutationResult<
  { ok: true; userId: string; membershipId: string },
  ApiError,
  AcceptInvitationDto
> {
  return useMutation<
    { ok: true; userId: string; membershipId: string },
    ApiError,
    AcceptInvitationDto
  >({
    mutationFn: acceptInvitation,
  });
}
```

- [ ] **Step 3: Build + commit**

```bash
pnpm --filter @repo/web build
git add apps/web/src/features/auth
git commit -m "feat(web): add confirm-email, consume-magic-link, accept-invitation API + hooks"
```

---

## Task 2: `VerifyEmailPage`

**Files:**
- Create: `apps/web/src/routes/verify-email-page.tsx`

- [ ] **Step 1: Create the page**

```tsx
import { useEffect, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import { Alert, AlertDescription } from '../components/ui/alert.js';
import { Button } from '../components/ui/button.js';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '../components/ui/card.js';
import { useConfirmEmailVerification } from '../features/auth/hooks.js';
import { errorMessage } from '../lib/error-messages.js';

export function VerifyEmailPage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const mutation = useConfirmEmailVerification();
  const firedRef = useRef(false);

  useEffect(() => {
    if (!token) return;
    if (firedRef.current) return;
    firedRef.current = true;
    mutation.mutate({ token });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  if (!token) {
    return (
      <Card className="w-full border-0 shadow-none">
        <CardHeader>
          <CardTitle>Enlace inválido</CardTitle>
          <CardDescription>
            Falta el token en la URL.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild variant="secondary" className="w-full">
            <Link to="/login">Volver al login</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="w-full border-0 shadow-none">
      <CardHeader>
        <CardTitle>Verificar email</CardTitle>
        <CardDescription>
          {mutation.isPending
            ? 'Confirmando tu email…'
            : mutation.isSuccess
              ? 'Tu email fue verificado correctamente.'
              : 'Tu enlace no pudo ser procesado.'}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {mutation.isError ? (
          <Alert variant="danger">
            <AlertDescription>{errorMessage(mutation.error)}</AlertDescription>
          </Alert>
        ) : null}

        {mutation.isSuccess ? (
          <Alert variant="success">
            <AlertDescription>
              Ya puedes iniciar sesión con tu cuenta verificada.
            </AlertDescription>
          </Alert>
        ) : null}

        {!mutation.isPending ? (
          <Button asChild className="w-full">
            <Link to="/login">Ir al login</Link>
          </Button>
        ) : null}
      </CardContent>
    </Card>
  );
}
```

- [ ] **Step 2: Build + commit**

```bash
pnpm --filter @repo/web build
git add apps/web/src/routes/verify-email-page.tsx
git commit -m "feat(web): implement VerifyEmailPage (auto-confirm on mount)"
```

---

## Task 3: `MagicLinkPage`

**Files:**
- Create: `apps/web/src/routes/magic-link-page.tsx`

- [ ] **Step 1: Create the page**

```tsx
import { useEffect, useRef } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';

import { Alert, AlertDescription } from '../components/ui/alert.js';
import { Button } from '../components/ui/button.js';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '../components/ui/card.js';
import { useConsumeMagicLink } from '../features/auth/hooks.js';
import { errorMessage } from '../lib/error-messages.js';

export function MagicLinkPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = params.get('token') ?? '';
  const mutation = useConsumeMagicLink();
  const firedRef = useRef(false);

  useEffect(() => {
    if (!token) return;
    if (firedRef.current) return;
    firedRef.current = true;
    mutation.mutate(
      { token },
      {
        onSuccess: () => {
          navigate('/', { replace: true });
        },
      },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, navigate]);

  if (!token) {
    return (
      <Card className="w-full border-0 shadow-none">
        <CardHeader>
          <CardTitle>Enlace inválido</CardTitle>
          <CardDescription>Falta el token en la URL.</CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild variant="secondary" className="w-full">
            <Link to="/login">Volver al login</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="w-full border-0 shadow-none">
      <CardHeader>
        <CardTitle>Iniciando sesión</CardTitle>
        <CardDescription>
          {mutation.isPending
            ? 'Procesando tu enlace mágico…'
            : mutation.isError
              ? 'Tu enlace no pudo ser procesado.'
              : 'Listo.'}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {mutation.isError ? (
          <>
            <Alert variant="danger">
              <AlertDescription>
                {errorMessage(mutation.error)}
              </AlertDescription>
            </Alert>
            <Button asChild variant="secondary" className="w-full">
              <Link to="/login">Volver al login</Link>
            </Button>
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}
```

- [ ] **Step 2: Build + commit**

```bash
pnpm --filter @repo/web build
git add apps/web/src/routes/magic-link-page.tsx
git commit -m "feat(web): implement MagicLinkPage (auto-consume and redirect)"
```

---

## Task 4: `AcceptInvitationPage`

**Files:**
- Create: `apps/web/src/routes/accept-invitation-page.tsx`

- [ ] **Step 1: Create the page**

This page uses a controlled `mode` state to toggle between "existing user" and "register new". Both modes submit to `useAcceptInvitation` but with different DTO shapes.

```tsx
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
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
import { useAcceptInvitation } from '../features/auth/hooks.js';
import { errorMessage } from '../lib/error-messages.js';

type Mode = 'existing-user' | 'register';

const RegisterFormSchema = z.object({
  name: z.string().min(1).max(100),
  password: z.string().min(8).max(128),
});

type RegisterFormValues = z.infer<typeof RegisterFormSchema>;

export function AcceptInvitationPage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>('existing-user');
  const mutation = useAcceptInvitation();

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<RegisterFormValues>({
    resolver: zodResolver(RegisterFormSchema),
  });

  if (!token) {
    return (
      <Card className="w-full border-0 shadow-none">
        <CardHeader>
          <CardTitle>Enlace inválido</CardTitle>
          <CardDescription>Falta el token en la URL.</CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild variant="secondary" className="w-full">
            <Link to="/login">Volver al login</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  const submitExisting = () => {
    mutation.mutate(
      { tokenPlain: token, mode: 'existing-user' },
      {
        onSuccess: () => navigate('/login'),
      },
    );
  };

  const submitRegister = handleSubmit((values) => {
    mutation.mutate(
      {
        tokenPlain: token,
        mode: 'register',
        name: values.name,
        password: values.password,
      },
      {
        onSuccess: () => navigate('/login'),
      },
    );
  });

  return (
    <Card className="w-full border-0 shadow-none">
      <CardHeader>
        <CardTitle>Aceptar invitación</CardTitle>
        <CardDescription>
          Fuiste invitado a unirte a una organización.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex gap-2 rounded-md bg-neutral-100 p-1">
          <button
            type="button"
            onClick={() => setMode('existing-user')}
            className={`flex-1 rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
              mode === 'existing-user'
                ? 'bg-white text-neutral-900 shadow-sm'
                : 'text-neutral-600 hover:text-neutral-900'
            }`}
          >
            Ya tengo cuenta
          </button>
          <button
            type="button"
            onClick={() => setMode('register')}
            className={`flex-1 rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
              mode === 'register'
                ? 'bg-white text-neutral-900 shadow-sm'
                : 'text-neutral-600 hover:text-neutral-900'
            }`}
          >
            Crear cuenta nueva
          </button>
        </div>

        {mode === 'existing-user' ? (
          <div className="space-y-4">
            <p className="text-sm text-neutral-500">
              Al aceptar, se te añadirá a la organización. Después inicia
              sesión con tu cuenta.
            </p>
            {mutation.isError ? (
              <Alert variant="danger">
                <AlertDescription>
                  {errorMessage(mutation.error)}
                </AlertDescription>
              </Alert>
            ) : null}
            <Button
              type="button"
              className="w-full"
              disabled={mutation.isPending}
              onClick={submitExisting}
            >
              {mutation.isPending ? 'Aceptando…' : 'Aceptar invitación'}
            </Button>
          </div>
        ) : (
          <form onSubmit={submitRegister} className="space-y-4" noValidate>
            <div className="space-y-2">
              <Label htmlFor="name">Nombre</Label>
              <Input id="name" autoComplete="name" {...register('name')} />
              {errors.name ? (
                <p className="text-xs text-danger-600">{errors.name.message}</p>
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

            {mutation.isError ? (
              <Alert variant="danger">
                <AlertDescription>
                  {errorMessage(mutation.error)}
                </AlertDescription>
              </Alert>
            ) : null}

            <Button
              type="submit"
              className="w-full"
              disabled={mutation.isPending}
            >
              {mutation.isPending ? 'Creando cuenta…' : 'Crear cuenta y aceptar'}
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
```

- [ ] **Step 2: Build + commit**

```bash
pnpm --filter @repo/web build
git add apps/web/src/routes/accept-invitation-page.tsx
git commit -m "feat(web): implement AcceptInvitationPage with mode switcher"
```

---

## Task 5: Add routes to the router

**Files:**
- Modify: `apps/web/src/routes/index.tsx`

- [ ] **Step 1: Update the router**

Replace the entire file with:

```tsx
import { createBrowserRouter } from 'react-router-dom';

import { RequireAuth } from '../components/common/RequireAuth.js';
import { AcceptInvitationPage } from './accept-invitation-page.js';
import { AppLayout } from './app-layout.js';
import { AuthLayout } from './auth-layout.js';
import { DashboardPage } from './dashboard-page.js';
import { ForgotPasswordPage } from './forgot-password-page.js';
import { LoginPage } from './login-page.js';
import { MagicLinkPage } from './magic-link-page.js';
import { RegisterPage } from './register-page.js';
import { ResetPasswordPage } from './reset-password-page.js';
import { VerifyEmailPage } from './verify-email-page.js';

export const router = createBrowserRouter([
  {
    element: <AuthLayout />,
    children: [
      { path: '/login', element: <LoginPage /> },
      { path: '/register', element: <RegisterPage /> },
      { path: '/forgot-password', element: <ForgotPasswordPage /> },
      { path: '/reset-password', element: <ResetPasswordPage /> },
      { path: '/verify-email', element: <VerifyEmailPage /> },
      { path: '/magic-link', element: <MagicLinkPage /> },
      { path: '/accept-invitation', element: <AcceptInvitationPage /> },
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

- [ ] **Step 2: Build + commit**

```bash
pnpm --filter @repo/web build
git add apps/web/src/routes/index.tsx
git commit -m "feat(web): wire VerifyEmail, MagicLink, AcceptInvitation routes"
```

---

## Task 6: Smoke tests

**Files:**
- Create: `apps/web/tests/token-pages.test.tsx`

- [ ] **Step 1: Test file**

```tsx
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';

import { AcceptInvitationPage } from '../src/routes/accept-invitation-page.js';
import { AuthLayout } from '../src/routes/auth-layout.js';
import { MagicLinkPage } from '../src/routes/magic-link-page.js';
import { VerifyEmailPage } from '../src/routes/verify-email-page.js';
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
          { path: '/verify-email', element: <VerifyEmailPage /> },
          { path: '/magic-link', element: <MagicLinkPage /> },
          { path: '/accept-invitation', element: <AcceptInvitationPage /> },
          { path: '/login', element: <div>Login placeholder</div> },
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

describe('Token auth pages', () => {
  beforeEach(() => vi.restoreAllMocks());
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  describe('VerifyEmailPage', () => {
    it('renders invalid-link fallback when token is missing', () => {
      renderAt('/verify-email');
      expect(
        screen.getByRole('heading', { name: /enlace inválido/i }),
      ).toBeInTheDocument();
    });

    it('auto-confirms and shows success on valid token', async () => {
      vi.spyOn(authApi, 'confirmEmailVerification').mockResolvedValue({
        ok: true,
      });
      renderAt('/verify-email?token=abc');
      await waitFor(() =>
        expect(
          screen.getByText(/tu email fue verificado correctamente/i),
        ).toBeInTheDocument(),
      );
    });

    it('shows a token_expired error', async () => {
      vi.spyOn(authApi, 'confirmEmailVerification').mockRejectedValue(
        new ApiError(410, { error: 'token_expired' }),
      );
      renderAt('/verify-email?token=abc');
      await waitFor(() =>
        expect(screen.getByText(/este enlace expiró/i)).toBeInTheDocument(),
      );
    });
  });

  describe('MagicLinkPage', () => {
    it('renders invalid-link fallback when token is missing', () => {
      renderAt('/magic-link');
      expect(
        screen.getByRole('heading', { name: /enlace inválido/i }),
      ).toBeInTheDocument();
    });

    it('redirects to dashboard on successful consume', async () => {
      vi.spyOn(authApi, 'consumeMagicLink').mockResolvedValue({ ok: true });
      renderAt('/magic-link?token=abc');
      await waitFor(() =>
        expect(screen.getByText(/dashboard/i)).toBeInTheDocument(),
      );
    });

    it('shows an error on invalid token', async () => {
      vi.spyOn(authApi, 'consumeMagicLink').mockRejectedValue(
        new ApiError(410, { error: 'token_not_found' }),
      );
      renderAt('/magic-link?token=abc');
      await waitFor(() =>
        expect(
          screen.getByText(/enlace inválido o inexistente/i),
        ).toBeInTheDocument(),
      );
    });
  });

  describe('AcceptInvitationPage', () => {
    it('renders invalid-link fallback when token is missing', () => {
      renderAt('/accept-invitation');
      expect(
        screen.getByRole('heading', { name: /enlace inválido/i }),
      ).toBeInTheDocument();
    });

    it('renders the mode switcher by default (existing-user)', () => {
      renderAt('/accept-invitation?token=abc');
      expect(
        screen.getByRole('heading', { name: /aceptar invitación/i }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: /aceptar invitación/i }),
      ).toBeInTheDocument();
    });

    it('submits existing-user mode and redirects to /login', async () => {
      const user = userEvent.setup();
      vi.spyOn(authApi, 'acceptInvitation').mockResolvedValue({
        ok: true,
        userId: 'u1',
        membershipId: 'm1',
      });
      renderAt('/accept-invitation?token=abc');
      await user.click(
        screen.getByRole('button', { name: /aceptar invitación/i }),
      );
      await waitFor(() =>
        expect(screen.getByText(/login placeholder/i)).toBeInTheDocument(),
      );
    });

    it('switches to register mode and reveals the name/password form', async () => {
      const user = userEvent.setup();
      renderAt('/accept-invitation?token=abc');
      await user.click(
        screen.getByRole('button', { name: /crear cuenta nueva/i }),
      );
      expect(screen.getByLabelText(/nombre/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/contraseña/i)).toBeInTheDocument();
    });

    it('shows token_already_consumed error from the API', async () => {
      const user = userEvent.setup();
      vi.spyOn(authApi, 'acceptInvitation').mockRejectedValue(
        new ApiError(410, { error: 'token_already_consumed' }),
      );
      renderAt('/accept-invitation?token=abc');
      await user.click(
        screen.getByRole('button', { name: /aceptar invitación/i }),
      );
      await waitFor(() =>
        expect(
          screen.getByText(/este enlace ya fue utilizado/i),
        ).toBeInTheDocument(),
      );
    });
  });
});
```

- [ ] **Step 2: Run + commit**

```bash
pnpm --filter @repo/web test
```

Expected: ~10 existing + 10 new = ~20 tests passing.

```bash
git add apps/web/tests/token-pages.test.tsx
git commit -m "test(web): add smoke tests for verify-email/magic-link/accept-invitation pages"
```

---

## Task 7: Final verification

- [ ] **Step 1: Full monorepo checks**

```bash
pnpm build    # 9/9
pnpm lint     # 9/9
pnpm test     # all green, ~20 @repo/web tests
```

- [ ] **Step 2: Manual dev routes**

```bash
pnpm --filter @repo/web dev > /tmp/web.log 2>&1 &
WEB_PID=$!
sleep 3
for path in "/verify-email?token=abc" "/magic-link?token=abc" "/accept-invitation?token=abc"; do
  code=$(/usr/bin/curl -sS -o /dev/null -w "%{http_code}" "http://localhost:5173$path")
  echo "  $path → $code"
done
kill $WEB_PID 2>/dev/null
wait $WEB_PID 2>/dev/null
```

All 3 should return 200.

- [ ] **Step 3: Plan complete**

`apps/web` now exposes all 7 public auth routes: login, register, forgot-password, reset-password, verify-email, magic-link, accept-invitation. Plan 6d adds the protected area: AppLayout sidebar, DashboardPage content, and the four Settings pages (profile, security, organization, api-keys).
