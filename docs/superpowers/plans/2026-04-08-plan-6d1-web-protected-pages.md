# Plan 6d-1 — `apps/web` Protected Pages (Layout + Dashboard + Profile + Security) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the authenticated area of `apps/web`: a real `AppLayout` with sidebar navigation, a working `DashboardPage` showing user info and organizations, a `ProfilePage` at `/settings/profile` (edit name, display email, resend verification), and a `SecurityPage` at `/settings/security` (change password, list active sessions, delete individual sessions, logout all). Adds all missing API functions + hooks.

**Architecture:** The existing `AppLayout` (currently a minimal header with logout) is replaced with a two-column layout: a left sidebar with NavLinks + a main content area that renders `<Outlet />`. All protected routes live under `RequireAuth > AppLayout`. Settings pages are siblings of the dashboard (no nested settings layout — the sidebar already provides navigation). Every new page uses `useCurrentUser` for the authenticated user context and the new mutation hooks for writes. Sessions list uses the new `useSessions` query which auto-invalidates after delete/logout-all.

**Tech Stack:** React 18, React Router v7 NavLink, React Hook Form + zodResolver, TanStack Query v5, `@repo/shared` DTOs, Lucide icons.

**Reference spec:** `docs/superpowers/specs/2026-04-07-auth-and-user-management-design.md` (§9 — Frontend, §5 — `/me` flows)

**Milestone:** The 4 authenticated pages render and work against the real backend. Change password clears cookies + shows success. Session list shows current session marked, individual delete works, logout-all works. `pnpm build && pnpm lint && pnpm test` green across the monorepo.

**Out of scope (Plan 6d-2):** `/settings/organization` page, members management, invitations, `/settings/api-keys` page, `OrganizationSwitcher` in the sidebar.

---

## Task 1: Extend auth API with authenticated endpoints

**Files:**
- Modify: `apps/web/src/features/auth/api.ts`

- [ ] **Step 1: Add the new functions**

Add to the `@repo/shared` type imports:

```ts
import type {
  AcceptInvitationDto,
  ChangePasswordDto,
  ForgotPasswordDto,
  LoginDto,
  MagicLinkConsumeDto,
  MagicLinkRequestDto,
  RegisterDto,
  ResetPasswordDto,
  SwitchOrganizationDto,
  UpdateProfileDto,
  VerifyEmailConfirmDto,
} from '@repo/shared';
```

Append to the end of the file:

```ts
export interface SessionListItem {
  id: string;
  currentOrganizationId: string;
  userAgent: string | null;
  ip: string | null;
  createdAt: string;
  lastUsedAt: string;
  expiresAt: string;
  current: boolean;
}

export interface SessionsResponse {
  sessions: SessionListItem[];
}

export async function updateProfile(
  input: UpdateProfileDto,
): Promise<{ user: { id: string; email: string; name: string } }> {
  return apiFetch<{ user: { id: string; email: string; name: string } }>(
    '/me',
    {
      method: 'PATCH',
      body: input,
    },
  );
}

export async function changePassword(
  input: ChangePasswordDto,
): Promise<{ ok: true }> {
  return apiFetch<{ ok: true }>('/me/password', {
    method: 'POST',
    body: input,
  });
}

export async function listSessions(): Promise<SessionsResponse> {
  return apiFetch<SessionsResponse>('/me/sessions');
}

export async function deleteSession(
  sessionId: string,
): Promise<{ ok: true }> {
  return apiFetch<{ ok: true }>(`/me/sessions/${sessionId}`, {
    method: 'DELETE',
  });
}

export async function logoutAll(): Promise<{ ok: true }> {
  return apiFetch<{ ok: true }>('/me/logout-all', {
    method: 'POST',
    body: {},
  });
}

export async function requestEmailVerificationAuthenticated(): Promise<{
  ok: true;
}> {
  return apiFetch<{ ok: true }>('/me/verify-email/request', {
    method: 'POST',
    body: {},
  });
}

export async function switchOrganization(
  input: SwitchOrganizationDto,
): Promise<{ ok: true; currentOrganizationId: string }> {
  return apiFetch<{ ok: true; currentOrganizationId: string }>(
    '/me/switch-organization',
    {
      method: 'POST',
      body: input,
    },
  );
}
```

Note: `switchOrganization` is included here (even though `OrganizationSwitcher` is in Plan 6d-2) because it's a cheap addition and keeps the API layer complete for the `/me` surface.

- [ ] **Step 2: Build + commit**

```bash
pnpm --filter @repo/web build
git add apps/web/src/features/auth/api.ts
git commit -m "feat(web): add authenticated /me API functions (profile, password, sessions, verify)"
```

---

## Task 2: Add hooks for the new endpoints

**Files:**
- Modify: `apps/web/src/features/auth/hooks.ts`

- [ ] **Step 1: Add the new imports**

Update the `@repo/shared` import block:

```ts
import type {
  AcceptInvitationDto,
  ChangePasswordDto,
  ForgotPasswordDto,
  LoginDto,
  MagicLinkConsumeDto,
  MagicLinkRequestDto,
  RegisterDto,
  ResetPasswordDto,
  SwitchOrganizationDto,
  UpdateProfileDto,
  VerifyEmailConfirmDto,
} from '@repo/shared';
```

And update the `./api.js` import to include the new functions:

```ts
import {
  acceptInvitation,
  changePassword,
  confirmEmailVerification,
  consumeMagicLink,
  deleteSession,
  fetchMe,
  forgotPassword,
  listSessions,
  login,
  logout,
  logoutAll,
  register,
  requestEmailVerificationAuthenticated,
  requestMagicLink,
  resetPassword,
  switchOrganization,
  updateProfile,
  type MeResponse,
  type SessionsResponse,
} from './api.js';
```

- [ ] **Step 2: Append the hooks at the end of the file**

```ts
export const SESSIONS_QUERY_KEY = ['me', 'sessions'] as const;

export function useSessions(): UseQueryResult<SessionsResponse, ApiError> {
  return useQuery<SessionsResponse, ApiError>({
    queryKey: SESSIONS_QUERY_KEY,
    queryFn: listSessions,
  });
}

export function useUpdateProfile(): UseMutationResult<
  { user: { id: string; email: string; name: string } },
  ApiError,
  UpdateProfileDto
> {
  const qc = useQueryClient();
  return useMutation<
    { user: { id: string; email: string; name: string } },
    ApiError,
    UpdateProfileDto
  >({
    mutationFn: updateProfile,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ME_QUERY_KEY });
    },
  });
}

export function useChangePassword(): UseMutationResult<
  { ok: true },
  ApiError,
  ChangePasswordDto
> {
  const qc = useQueryClient();
  return useMutation<{ ok: true }, ApiError, ChangePasswordDto>({
    mutationFn: changePassword,
    onSuccess: () => {
      // Backend invalidates all sessions; reflect that client-side too.
      qc.setQueryData(ME_QUERY_KEY, null);
      void qc.invalidateQueries({ queryKey: ME_QUERY_KEY });
      void qc.invalidateQueries({ queryKey: SESSIONS_QUERY_KEY });
    },
  });
}

export function useDeleteSession(): UseMutationResult<
  { ok: true },
  ApiError,
  string
> {
  const qc = useQueryClient();
  return useMutation<{ ok: true }, ApiError, string>({
    mutationFn: deleteSession,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: SESSIONS_QUERY_KEY });
    },
  });
}

export function useLogoutAll(): UseMutationResult<{ ok: true }, ApiError, void> {
  const qc = useQueryClient();
  return useMutation<{ ok: true }, ApiError, void>({
    mutationFn: () => logoutAll(),
    onSuccess: () => {
      qc.setQueryData(ME_QUERY_KEY, null);
      void qc.invalidateQueries({ queryKey: ME_QUERY_KEY });
      void qc.invalidateQueries({ queryKey: SESSIONS_QUERY_KEY });
    },
  });
}

export function useRequestEmailVerificationAuthenticated(): UseMutationResult<
  { ok: true },
  ApiError,
  void
> {
  return useMutation<{ ok: true }, ApiError, void>({
    mutationFn: () => requestEmailVerificationAuthenticated(),
  });
}

export function useSwitchOrganization(): UseMutationResult<
  { ok: true; currentOrganizationId: string },
  ApiError,
  SwitchOrganizationDto
> {
  const qc = useQueryClient();
  return useMutation<
    { ok: true; currentOrganizationId: string },
    ApiError,
    SwitchOrganizationDto
  >({
    mutationFn: switchOrganization,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ME_QUERY_KEY });
    },
  });
}
```

- [ ] **Step 3: Build + commit**

```bash
pnpm --filter @repo/web build
git add apps/web/src/features/auth/hooks.ts
git commit -m "feat(web): add hooks for /me endpoints (profile, password, sessions, switch-org)"
```

---

## Task 3: Rebuild `AppLayout` with sidebar navigation

**Files:**
- Modify: `apps/web/src/routes/app-layout.tsx`

The current `AppLayout` has a minimal header. Replace it with a proper two-column layout: a sidebar with NavLinks + a main content area.

- [ ] **Step 1: Replace the file**

```tsx
import { LayoutDashboard, LogOut, Settings, ShieldCheck } from 'lucide-react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';

import { Button } from '../components/ui/button.js';
import { useCurrentUser, useLogout } from '../features/auth/hooks.js';
import { cn } from '../lib/cn.js';

interface SidebarLinkProps {
  to: string;
  icon: React.ReactNode;
  label: string;
  end?: boolean;
}

function SidebarLink({ to, icon, label, end }: SidebarLinkProps) {
  return (
    <NavLink
      to={to}
      end={end}
      className={({ isActive }) =>
        cn(
          'flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors',
          isActive
            ? 'bg-brand-50 text-brand-700'
            : 'text-neutral-700 hover:bg-neutral-100',
        )
      }
    >
      <span className="flex h-4 w-4 items-center justify-center">{icon}</span>
      <span>{label}</span>
    </NavLink>
  );
}

export function AppLayout() {
  const navigate = useNavigate();
  const me = useCurrentUser();
  const logout = useLogout();

  const handleLogout = () => {
    logout.mutate(undefined, {
      onSuccess: () => navigate('/login', { replace: true }),
    });
  };

  return (
    <div className="flex min-h-full flex-col">
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-neutral-200 bg-white px-6">
        <span className="text-sm font-semibold uppercase tracking-wide text-brand-600">
          nest-react-kit
        </span>
        <div className="flex items-center gap-4">
          {me.data ? (
            <span className="text-sm text-neutral-700">{me.data.user.name}</span>
          ) : null}
          <Button
            variant="secondary"
            size="sm"
            onClick={handleLogout}
            disabled={logout.isPending}
          >
            <LogOut className="mr-1 h-4 w-4" />
            {logout.isPending ? 'Cerrando sesión…' : 'Cerrar sesión'}
          </Button>
        </div>
      </header>

      <div className="flex flex-1">
        <aside className="w-60 shrink-0 border-r border-neutral-200 bg-white p-4">
          <nav className="space-y-1">
            <SidebarLink
              to="/"
              end
              label="Dashboard"
              icon={<LayoutDashboard className="h-4 w-4" />}
            />
            <div className="pt-4">
              <p className="px-3 pb-1 text-xs font-semibold uppercase tracking-wide text-neutral-500">
                Settings
              </p>
              <SidebarLink
                to="/settings/profile"
                label="Perfil"
                icon={<Settings className="h-4 w-4" />}
              />
              <SidebarLink
                to="/settings/security"
                label="Seguridad"
                icon={<ShieldCheck className="h-4 w-4" />}
              />
            </div>
          </nav>
        </aside>

        <main className="flex-1 p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Build + commit**

```bash
pnpm --filter @repo/web build
git add apps/web/src/routes/app-layout.tsx
git commit -m "feat(web): rebuild AppLayout with sidebar navigation and brand header"
```

---

## Task 4: Rebuild `DashboardPage` with real content

**Files:**
- Modify: `apps/web/src/routes/dashboard-page.tsx`

- [ ] **Step 1: Replace with real content**

```tsx
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '../components/ui/card.js';
import { useCurrentUser } from '../features/auth/hooks.js';

export function DashboardPage() {
  const me = useCurrentUser();

  if (!me.data) {
    return null;
  }

  const { user, organizations, currentOrganizationId } = me.data;
  const currentOrg = organizations.find((o) => o.id === currentOrganizationId);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-neutral-900">
          Hola, {user.name}
        </h1>
        <p className="mt-1 text-neutral-500">
          Estás en{' '}
          <strong>{currentOrg?.name ?? 'tu organización'}</strong>.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Tu cuenta</CardTitle>
            <CardDescription>Información básica de tu perfil.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div>
              <span className="text-neutral-500">Nombre:</span>{' '}
              <span className="font-medium">{user.name}</span>
            </div>
            <div>
              <span className="text-neutral-500">Email:</span>{' '}
              <span className="font-medium">{user.email}</span>
            </div>
            <div>
              <span className="text-neutral-500">Email verificado:</span>{' '}
              <span
                className={
                  user.emailVerifiedAt
                    ? 'font-medium text-success-600'
                    : 'font-medium text-danger-600'
                }
              >
                {user.emailVerifiedAt ? 'Sí' : 'No'}
              </span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Organizaciones</CardTitle>
            <CardDescription>
              {organizations.length === 1
                ? 'Eres miembro de una organización.'
                : `Eres miembro de ${organizations.length} organizaciones.`}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2 text-sm">
              {organizations.map((org) => (
                <li
                  key={org.id}
                  className="flex items-center justify-between rounded-md border border-neutral-200 px-3 py-2"
                >
                  <span className="font-medium">{org.name}</span>
                  {org.id === currentOrganizationId ? (
                    <span className="rounded-full bg-brand-50 px-2 py-0.5 text-xs font-medium text-brand-700">
                      Activa
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Build + commit**

```bash
pnpm --filter @repo/web build
git add apps/web/src/routes/dashboard-page.tsx
git commit -m "feat(web): rebuild DashboardPage with user + organizations cards"
```

---

## Task 5: `/settings/profile` page

**Files:**
- Create: `apps/web/src/routes/settings-profile-page.tsx`

- [ ] **Step 1: Create the page**

```tsx
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { UpdateProfileDto } from '@repo/shared';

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
import {
  useCurrentUser,
  useRequestEmailVerificationAuthenticated,
  useUpdateProfile,
} from '../features/auth/hooks.js';
import { errorMessage } from '../lib/error-messages.js';

type FormValues = UpdateProfileDto;

export function SettingsProfilePage() {
  const me = useCurrentUser();
  const updateProfileMutation = useUpdateProfile();
  const verifyMutation = useRequestEmailVerificationAuthenticated();

  const {
    register,
    handleSubmit,
    formState: { errors, isDirty },
    reset,
  } = useForm<FormValues>({
    resolver: zodResolver(UpdateProfileDto),
    values: me.data ? { name: me.data.user.name } : undefined,
  });

  if (!me.data) return null;
  const { user } = me.data;

  const onSubmit = handleSubmit((values) => {
    updateProfileMutation.mutate(values, {
      onSuccess: (result) => {
        reset({ name: result.user.name });
      },
    });
  });

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-neutral-900">Perfil</h1>
        <p className="mt-1 text-sm text-neutral-500">
          Información personal de tu cuenta.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Datos personales</CardTitle>
          <CardDescription>
            Actualiza tu nombre. El email no se puede cambiar.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={onSubmit} className="space-y-4" noValidate>
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input id="email" value={user.email} disabled />
            </div>

            <div className="space-y-2">
              <Label htmlFor="name">Nombre</Label>
              <Input id="name" {...register('name')} />
              {errors.name ? (
                <p className="text-xs text-danger-600">{errors.name.message}</p>
              ) : null}
            </div>

            {updateProfileMutation.isError ? (
              <Alert variant="danger">
                <AlertDescription>
                  {errorMessage(updateProfileMutation.error)}
                </AlertDescription>
              </Alert>
            ) : null}

            {updateProfileMutation.isSuccess ? (
              <Alert variant="success">
                <AlertDescription>Perfil actualizado.</AlertDescription>
              </Alert>
            ) : null}

            <Button
              type="submit"
              disabled={!isDirty || updateProfileMutation.isPending}
            >
              {updateProfileMutation.isPending ? 'Guardando…' : 'Guardar cambios'}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Verificación de email</CardTitle>
          <CardDescription>
            {user.emailVerifiedAt
              ? 'Tu email está verificado.'
              : 'Tu email no ha sido verificado. Reenvía el enlace de verificación.'}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {user.emailVerifiedAt ? (
            <Alert variant="success">
              <AlertDescription>
                Email verificado el{' '}
                {new Date(user.emailVerifiedAt).toLocaleDateString()}.
              </AlertDescription>
            </Alert>
          ) : (
            <>
              <Button
                variant="secondary"
                disabled={verifyMutation.isPending || verifyMutation.isSuccess}
                onClick={() => verifyMutation.mutate()}
              >
                {verifyMutation.isPending
                  ? 'Enviando…'
                  : verifyMutation.isSuccess
                    ? 'Enlace enviado'
                    : 'Reenviar verificación'}
              </Button>
              {verifyMutation.isSuccess ? (
                <Alert variant="success">
                  <AlertDescription>
                    Te enviamos un nuevo enlace de verificación a tu email.
                  </AlertDescription>
                </Alert>
              ) : null}
              {verifyMutation.isError ? (
                <Alert variant="danger">
                  <AlertDescription>
                    {errorMessage(verifyMutation.error)}
                  </AlertDescription>
                </Alert>
              ) : null}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
```

- [ ] **Step 2: Build + commit**

```bash
pnpm --filter @repo/web build
git add apps/web/src/routes/settings-profile-page.tsx
git commit -m "feat(web): add /settings/profile page (edit name, resend verification)"
```

---

## Task 6: `/settings/security` page

**Files:**
- Create: `apps/web/src/routes/settings-security-page.tsx`

- [ ] **Step 1: Create the page**

```tsx
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router-dom';
import { ChangePasswordDto } from '@repo/shared';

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
import {
  useChangePassword,
  useDeleteSession,
  useLogoutAll,
  useSessions,
} from '../features/auth/hooks.js';
import { errorMessage } from '../lib/error-messages.js';

type FormValues = ChangePasswordDto;

export function SettingsSecurityPage() {
  const navigate = useNavigate();
  const changePasswordMutation = useChangePassword();
  const sessionsQuery = useSessions();
  const deleteSessionMutation = useDeleteSession();
  const logoutAllMutation = useLogoutAll();

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(ChangePasswordDto),
  });

  const onChangePassword = handleSubmit((values) => {
    changePasswordMutation.mutate(values, {
      onSuccess: () => {
        reset();
        // Backend invalidated all sessions; send the user to /login.
        setTimeout(() => navigate('/login', { replace: true }), 1200);
      },
    });
  });

  const onLogoutAll = () => {
    logoutAllMutation.mutate(undefined, {
      onSuccess: () => {
        setTimeout(() => navigate('/login', { replace: true }), 1200);
      },
    });
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-neutral-900">Seguridad</h1>
        <p className="mt-1 text-sm text-neutral-500">
          Cambia tu contraseña y administra tus sesiones activas.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Cambiar contraseña</CardTitle>
          <CardDescription>
            Al cambiar la contraseña, todas tus sesiones activas se cerrarán.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={onChangePassword} className="space-y-4" noValidate>
            <div className="space-y-2">
              <Label htmlFor="currentPassword">Contraseña actual</Label>
              <Input
                id="currentPassword"
                type="password"
                autoComplete="current-password"
                {...register('currentPassword')}
              />
              {errors.currentPassword ? (
                <p className="text-xs text-danger-600">
                  {errors.currentPassword.message}
                </p>
              ) : null}
            </div>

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

            {changePasswordMutation.isError ? (
              <Alert variant="danger">
                <AlertDescription>
                  {errorMessage(changePasswordMutation.error)}
                </AlertDescription>
              </Alert>
            ) : null}

            {changePasswordMutation.isSuccess ? (
              <Alert variant="success">
                <AlertDescription>
                  Contraseña actualizada. Te redirigiremos al login…
                </AlertDescription>
              </Alert>
            ) : null}

            <Button
              type="submit"
              disabled={changePasswordMutation.isPending}
            >
              {changePasswordMutation.isPending
                ? 'Guardando…'
                : 'Cambiar contraseña'}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Sesiones activas</CardTitle>
          <CardDescription>
            Dispositivos donde tu cuenta tiene sesión iniciada.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {sessionsQuery.isPending ? (
            <p className="text-sm text-neutral-500">Cargando sesiones…</p>
          ) : sessionsQuery.isError ? (
            <Alert variant="danger">
              <AlertDescription>
                {errorMessage(sessionsQuery.error)}
              </AlertDescription>
            </Alert>
          ) : sessionsQuery.data ? (
            <ul className="space-y-2">
              {sessionsQuery.data.sessions.map((session) => (
                <li
                  key={session.id}
                  className="flex items-start justify-between gap-4 rounded-md border border-neutral-200 p-3"
                >
                  <div className="flex-1 text-sm">
                    <div className="flex items-center gap-2">
                      <span className="font-medium">
                        {session.userAgent ?? 'Dispositivo desconocido'}
                      </span>
                      {session.current ? (
                        <span className="rounded-full bg-brand-50 px-2 py-0.5 text-xs font-medium text-brand-700">
                          Actual
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-1 text-xs text-neutral-500">
                      IP: {session.ip ?? '—'} · Creada:{' '}
                      {new Date(session.createdAt).toLocaleString()} · Último
                      uso: {new Date(session.lastUsedAt).toLocaleString()}
                    </p>
                  </div>
                  {!session.current ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={deleteSessionMutation.isPending}
                      onClick={() => deleteSessionMutation.mutate(session.id)}
                    >
                      Cerrar
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}

          {deleteSessionMutation.isError ? (
            <Alert variant="danger">
              <AlertDescription>
                {errorMessage(deleteSessionMutation.error)}
              </AlertDescription>
            </Alert>
          ) : null}

          <div className="border-t border-neutral-200 pt-4">
            <Button
              variant="danger"
              disabled={logoutAllMutation.isPending}
              onClick={onLogoutAll}
            >
              {logoutAllMutation.isPending
                ? 'Cerrando…'
                : 'Cerrar todas las sesiones'}
            </Button>
            {logoutAllMutation.isError ? (
              <div className="mt-2">
                <Alert variant="danger">
                  <AlertDescription>
                    {errorMessage(logoutAllMutation.error)}
                  </AlertDescription>
                </Alert>
              </div>
            ) : null}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
```

- [ ] **Step 2: Build + commit**

```bash
pnpm --filter @repo/web build
git add apps/web/src/routes/settings-security-page.tsx
git commit -m "feat(web): add /settings/security page (change password, sessions list, logout all)"
```

---

## Task 7: Wire new routes into the router

**Files:**
- Modify: `apps/web/src/routes/index.tsx`

- [ ] **Step 1: Add the routes**

Update the file to add `/settings/profile` and `/settings/security` under the `RequireAuth > AppLayout` tree:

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
import { SettingsProfilePage } from './settings-profile-page.js';
import { SettingsSecurityPage } from './settings-security-page.js';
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
          { path: '/settings/profile', element: <SettingsProfilePage /> },
          { path: '/settings/security', element: <SettingsSecurityPage /> },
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
git commit -m "feat(web): wire /settings/profile and /settings/security routes"
```

---

## Task 8: Smoke tests for protected pages

**Files:**
- Create: `apps/web/tests/protected-pages.test.tsx`

- [ ] **Step 1: Create the test file**

```tsx
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';

import { AppLayout } from '../src/routes/app-layout.js';
import { DashboardPage } from '../src/routes/dashboard-page.js';
import { SettingsProfilePage } from '../src/routes/settings-profile-page.js';
import { SettingsSecurityPage } from '../src/routes/settings-security-page.js';
import { createTestQueryClient } from '../src/test/test-query-client.js';
import { ApiError } from '../src/lib/api-error.js';
import * as authApi from '../src/features/auth/api.js';

const FAKE_ME: authApi.MeResponse = {
  user: {
    id: 'u1',
    email: 'miguel@example.com',
    name: 'Miguel',
    emailVerifiedAt: null,
  },
  currentOrganizationId: 'o1',
  memberships: [{ id: 'm1', organizationId: 'o1', role: 'owner' }],
  organizations: [
    { id: 'o1', name: 'Personal', slug: 'personal', isPersonal: true },
  ],
};

const FAKE_SESSIONS: authApi.SessionsResponse = {
  sessions: [
    {
      id: 's1',
      currentOrganizationId: 'o1',
      userAgent: 'Mozilla/5.0',
      ip: '10.0.0.1',
      createdAt: '2026-04-08T12:00:00.000Z',
      lastUsedAt: '2026-04-08T12:30:00.000Z',
      expiresAt: '2026-05-08T12:00:00.000Z',
      current: true,
    },
    {
      id: 's2',
      currentOrganizationId: 'o1',
      userAgent: 'Chrome/Mac',
      ip: '10.0.0.2',
      createdAt: '2026-04-07T09:00:00.000Z',
      lastUsedAt: '2026-04-07T09:15:00.000Z',
      expiresAt: '2026-05-07T09:00:00.000Z',
      current: false,
    },
  ],
};

function renderAt(path: string) {
  const client = createTestQueryClient();
  const router = createMemoryRouter(
    [
      {
        element: <AppLayout />,
        children: [
          { path: '/', element: <DashboardPage /> },
          { path: '/settings/profile', element: <SettingsProfilePage /> },
          { path: '/settings/security', element: <SettingsSecurityPage /> },
        ],
      },
      { path: '/login', element: <div>Login placeholder</div> },
    ],
    { initialEntries: [path] },
  );
  return render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

describe('Protected pages', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(authApi, 'fetchMe').mockResolvedValue(FAKE_ME);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  describe('DashboardPage', () => {
    it('renders a greeting with the current user and org info', async () => {
      renderAt('/');
      await waitFor(() =>
        expect(
          screen.getByRole('heading', { name: /hola, miguel/i }),
        ).toBeInTheDocument(),
      );
      expect(screen.getByText(/miguel@example\.com/)).toBeInTheDocument();
      expect(screen.getAllByText(/personal/i).length).toBeGreaterThan(0);
    });

    it('shows the email as not verified', async () => {
      renderAt('/');
      await waitFor(() =>
        expect(screen.getByText(/email verificado:/i)).toBeInTheDocument(),
      );
      expect(screen.getAllByText(/no/i).length).toBeGreaterThan(0);
    });
  });

  describe('SettingsProfilePage', () => {
    it('renders the form with the current name pre-filled', async () => {
      renderAt('/settings/profile');
      await waitFor(() =>
        expect(screen.getByLabelText(/nombre/i)).toHaveValue('Miguel'),
      );
      expect(screen.getByLabelText(/email/i)).toHaveValue('miguel@example.com');
    });

    it('shows the resend verification button when email is not verified', async () => {
      renderAt('/settings/profile');
      await waitFor(() =>
        expect(
          screen.getByRole('button', { name: /reenviar verificación/i }),
        ).toBeInTheDocument(),
      );
    });

    it('updates the profile and shows success', async () => {
      const user = userEvent.setup();
      vi.spyOn(authApi, 'updateProfile').mockResolvedValue({
        user: { id: 'u1', email: 'miguel@example.com', name: 'Miguel A.' },
      });
      renderAt('/settings/profile');
      await waitFor(() =>
        expect(screen.getByLabelText(/nombre/i)).toHaveValue('Miguel'),
      );
      const nameInput = screen.getByLabelText(/nombre/i);
      await user.clear(nameInput);
      await user.type(nameInput, 'Miguel A.');
      await user.click(
        screen.getByRole('button', { name: /guardar cambios/i }),
      );
      await waitFor(() =>
        expect(screen.getByText(/perfil actualizado/i)).toBeInTheDocument(),
      );
    });
  });

  describe('SettingsSecurityPage', () => {
    beforeEach(() => {
      vi.spyOn(authApi, 'listSessions').mockResolvedValue(FAKE_SESSIONS);
    });

    it('renders the change password form and the sessions list', async () => {
      renderAt('/settings/security');
      await waitFor(() =>
        expect(
          screen.getByRole('heading', { name: /cambiar contraseña/i }),
        ).toBeInTheDocument(),
      );
      expect(
        await screen.findByRole('heading', { name: /sesiones activas/i }),
      ).toBeInTheDocument();
      await waitFor(() =>
        expect(screen.getByText(/mozilla\/5\.0/i)).toBeInTheDocument(),
      );
    });

    it('shows invalid_credentials error when current password is wrong', async () => {
      const user = userEvent.setup();
      vi.spyOn(authApi, 'changePassword').mockRejectedValue(
        new ApiError(401, { error: 'invalid_credentials' }),
      );
      renderAt('/settings/security');
      await waitFor(() =>
        expect(screen.getByLabelText(/contraseña actual/i)).toBeInTheDocument(),
      );
      await user.type(screen.getByLabelText(/contraseña actual/i), 'wrong');
      await user.type(screen.getByLabelText(/nueva contraseña/i), 'brand-new-pw');
      await user.click(
        screen.getByRole('button', { name: /cambiar contraseña/i }),
      );
      await waitFor(() =>
        expect(
          screen.getByText(/email o contraseña incorrectos/i),
        ).toBeInTheDocument(),
      );
    });

    it('marks the current session and allows deleting another one', async () => {
      const user = userEvent.setup();
      vi.spyOn(authApi, 'deleteSession').mockResolvedValue({ ok: true });
      renderAt('/settings/security');
      await waitFor(() =>
        expect(screen.getByText(/chrome\/mac/i)).toBeInTheDocument(),
      );
      // The only "Cerrar" button (size sm) is the non-current session row.
      const cerrarButtons = screen
        .getAllByRole('button', { name: /^cerrar$/i });
      expect(cerrarButtons.length).toBe(1);
      await user.click(cerrarButtons[0]!);
      await waitFor(() =>
        expect(authApi.deleteSession).toHaveBeenCalledWith('s2'),
      );
    });
  });
});
```

- [ ] **Step 2: Run + commit**

```bash
pnpm --filter @repo/web test
```

Expected: 21 existing + ~9 new = ~30 tests passing.

```bash
git add apps/web/tests/protected-pages.test.tsx
git commit -m "test(web): add smoke tests for Dashboard, Profile and Security pages"
```

---

## Task 9: Final verification

- [ ] **Step 1: Full monorepo checks**

```bash
pnpm build    # 9/9
pnpm lint     # 9/9
pnpm test     # ~30 @repo/web tests, no regressions
```

- [ ] **Step 2: Manual e2e smoke**

```bash
lsof -ti:3000 | xargs -r kill -9 2>/dev/null
rm -f dev.db
./scripts/dev-setup.sh
```

Then in two terminals:
- Terminal 1: `pnpm --filter @repo/api dev`
- Terminal 2: `pnpm --filter @repo/web dev`

Browser flow:
1. Register a new user
2. Login → sidebar shows Dashboard + Settings
3. Click "Perfil" → form shows name pre-filled, email disabled, "Reenviar verificación" button
4. Edit name → "Guardar cambios" → success alert
5. Click "Seguridad" → sessions list shows current session marked as "Actual"
6. Change password → success → auto-redirect to /login
7. Login again with new password → back in dashboard

- [ ] **Step 3: Plan complete**

`apps/web` now has the core authenticated experience: dashboard, profile editing, password change, and session management. Plan 6d-2 completes the boilerplate with organization management, API keys UI, and the organization switcher.
