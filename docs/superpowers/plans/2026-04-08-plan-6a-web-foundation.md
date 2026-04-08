# Plan 6a — `apps/web` Frontend Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Set up the frontend foundation in `apps/web`: Tailwind CSS v3 wired to `@repo/design-tokens`, TanStack Query provider, React Router v7, a fetch-based API client that handles credentials + CSRF + auto-refresh, and auth hooks (`useCurrentUser`, `useLogin`, `useLogout`). Add Vitest + React Testing Library with one smoke test that renders the app. Protected route scaffold via `RequireAuth`. Placeholder route components so `/login` and `/` resolve. No real pages yet — Plans 6b and 6c add them.

**Architecture:** `apps/web` imports `@repo/design-tokens` as the source of truth for colors, typography, spacing — fed into Tailwind via a custom preset. Auth state lives in the TanStack Query cache under the `['me']` key; no global state store. The API client automatically retries one refresh on 401 before failing. Cookies are sent via `credentials: 'include'`. The CSRF cookie is read from `document.cookie` (non-httpOnly) and echoed as `x-csrf-token` on mutations. DTOs are imported from `@repo/shared` to keep frontend and backend in sync.

**Tech Stack:** React 18, Vite 6, Tailwind CSS v3, TanStack Query v5, React Router v7, react-hook-form, `@hookform/resolvers/zod`, zod, clsx, tailwind-merge, lucide-react, Vitest, React Testing Library.

**Reference spec:** `docs/superpowers/specs/2026-04-07-auth-and-user-management-design.md` (§9 — Frontend)

**Milestone:** `pnpm --filter @repo/web build` green. `pnpm --filter @repo/web test` passes the smoke test. `pnpm build && pnpm lint && pnpm test` all green across the monorepo. Running `pnpm --filter @repo/web dev` serves an app that:
- Renders a loading spinner while `useCurrentUser` is pending
- Shows a "Not logged in" placeholder on `/login` (future Plan 6b replaces with real form)
- Redirects `/` to `/login` when the user has no session
- Fails gracefully (API errors do not crash the app)

**Out of scope (Plans 6b / 6c):** Real login/register/reset pages, shadcn/ui component copies, `AppLayout` sidebar, settings pages, organization switcher.

---

## File Structure

```
apps/web/
├── package.json              # + new deps, lint/test scripts
├── tailwind.config.ts        # preset from @repo/design-tokens
├── postcss.config.js         # tailwind + autoprefixer
├── vitest.config.ts          # jsdom env for RTL
├── index.html                # unchanged
├── src/
│   ├── main.tsx              # QueryClientProvider + RouterProvider
│   ├── App.tsx               # deleted (replaced by router)
│   ├── index.css             # @tailwind base/components/utilities
│   ├── lib/
│   │   ├── cn.ts             # clsx + tailwind-merge
│   │   ├── query-client.ts   # QueryClient factory
│   │   ├── api-client.ts     # fetch wrapper + CSRF + refresh
│   │   └── api-error.ts      # ApiError class
│   ├── features/
│   │   └── auth/
│   │       ├── api.ts        # fetchMe, login, logout, register
│   │       └── hooks.ts      # useCurrentUser, useLogin, useLogout, useRegister
│   ├── components/
│   │   └── common/
│   │       ├── RequireAuth.tsx      # redirects to /login when no session
│   │       ├── LoadingScreen.tsx    # simple centered spinner
│   │       └── ErrorScreen.tsx      # generic error fallback
│   ├── routes/
│   │   ├── index.tsx                # router config + layouts
│   │   ├── auth-layout.tsx          # placeholder <Outlet /> wrapper
│   │   ├── app-layout.tsx           # placeholder <Outlet /> wrapper
│   │   ├── login-page.tsx           # placeholder "Not logged in"
│   │   └── dashboard-page.tsx       # placeholder "Welcome"
│   └── test/
│       ├── setup.ts                 # RTL + vitest setup
│       └── test-query-client.ts     # shared QueryClient for tests
└── tests/
    └── app.smoke.test.tsx           # renders the router, asserts /login
```

---

## Task 1: Install dependencies

**Files:**
- Modify: `apps/web/package.json`

- [ ] **Step 1: Update `package.json`**

Replace the full contents with:

```json
{
  "name": "@repo/web",
  "version": "0.0.1",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc -b && vite build",
    "preview": "vite preview",
    "lint": "tsc -b --noEmit",
    "test": "vitest run",
    "test:watch": "vitest",
    "clean": "rm -rf dist .turbo"
  },
  "dependencies": {
    "@hookform/resolvers": "^3.9.1",
    "@repo/design-tokens": "workspace:*",
    "@repo/shared": "workspace:*",
    "@tanstack/react-query": "^5.62.7",
    "class-variance-authority": "^0.7.1",
    "clsx": "^2.1.1",
    "lucide-react": "^0.468.0",
    "react": "^18.3.1",
    "react-dom": "^18.3.1",
    "react-hook-form": "^7.54.1",
    "react-router-dom": "^7.1.0",
    "tailwind-merge": "^2.5.5",
    "zod": "^3.23.8"
  },
  "devDependencies": {
    "@testing-library/jest-dom": "^6.6.3",
    "@testing-library/react": "^16.1.0",
    "@testing-library/user-event": "^14.5.2",
    "@types/react": "^18.3.12",
    "@types/react-dom": "^18.3.1",
    "@vitejs/plugin-react": "^4.3.4",
    "autoprefixer": "^10.4.20",
    "jsdom": "^25.0.1",
    "postcss": "^8.4.49",
    "tailwindcss": "^3.4.17",
    "typescript": "^5.6.3",
    "vite": "^6.0.3",
    "vitest": "^2.1.8"
  }
}
```

- [ ] **Step 2: Install**

```bash
pnpm install
```

- [ ] **Step 3: Verify no build regressions**

```bash
pnpm --filter @repo/web build
```

Expected: builds with the existing `App.tsx` scaffold. We will replace it in later tasks.

- [ ] **Step 4: Commit**

```bash
git add apps/web/package.json pnpm-lock.yaml
git commit -m "feat(web): add Tailwind, TanStack Query, Router, RTL dependencies"
```

---

## Task 2: Tailwind + PostCSS configuration

**Files:**
- Create: `apps/web/tailwind.config.ts`
- Create: `apps/web/postcss.config.js`
- Create: `apps/web/src/index.css`
- Modify: `apps/web/src/main.tsx`

- [ ] **Step 1: Create `postcss.config.js`**

```js
export default {
  plugins: {
    tailwindcss: {},
    autoprefixer: {},
  },
};
```

- [ ] **Step 2: Create `tailwind.config.ts`**

Tailwind's config imports the tokens from `@repo/design-tokens` so the palette, typography, spacing, and radius scales are defined in one place.

```ts
import type { Config } from 'tailwindcss';
import { COLORS, SPACING, TYPOGRAPHY, RADIUS } from '@repo/design-tokens';

const config: Config = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: COLORS.brand,
        neutral: COLORS.neutral,
        danger: COLORS.danger,
        success: COLORS.success,
      },
      fontFamily: {
        sans: TYPOGRAPHY.fontFamily.sans.split(','),
        mono: TYPOGRAPHY.fontFamily.mono.split(','),
      },
      fontSize: TYPOGRAPHY.fontSize,
      lineHeight: TYPOGRAPHY.lineHeight,
      fontWeight: TYPOGRAPHY.fontWeight,
      spacing: SPACING,
      borderRadius: RADIUS,
    },
  },
  plugins: [],
};

export default config;
```

- [ ] **Step 3: Create `src/index.css`**

```css
@tailwind base;
@tailwind components;
@tailwind utilities;

html,
body,
#root {
  height: 100%;
}

body {
  font-family: theme('fontFamily.sans');
  background-color: theme('colors.neutral.50');
  color: theme('colors.neutral.900');
}
```

- [ ] **Step 4: Import the stylesheet from `main.tsx`**

Edit `apps/web/src/main.tsx` — add the import at the top (below `reflect-metadata` if present, or as the first statement):

```ts
import './index.css';
```

- [ ] **Step 5: Build + commit**

```bash
pnpm --filter @repo/web build
git add apps/web/tailwind.config.ts apps/web/postcss.config.js apps/web/src/index.css apps/web/src/main.tsx
git commit -m "feat(web): wire Tailwind CSS v3 to @repo/design-tokens"
```

---

## Task 3: `cn` helper + `ApiError` class + API client

**Files:**
- Create: `apps/web/src/lib/cn.ts`
- Create: `apps/web/src/lib/api-error.ts`
- Create: `apps/web/src/lib/api-client.ts`

- [ ] **Step 1: `cn.ts`**

```ts
import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
```

- [ ] **Step 2: `api-error.ts`**

```ts
export interface ApiErrorBody {
  error: string;
  details?: Array<{ path: string; message: string }>;
  [key: string]: unknown;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly body: ApiErrorBody;

  constructor(status: number, body: ApiErrorBody) {
    super(body.error ?? `HTTP ${status}`);
    this.name = 'ApiError';
    this.status = status;
    this.code = body.error ?? 'unknown_error';
    this.body = body;
  }

  is(code: string): boolean {
    return this.code === code;
  }
}
```

- [ ] **Step 3: `api-client.ts`**

```ts
import { ApiError, type ApiErrorBody } from './api-error.js';

const BASE_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

export interface ApiFetchOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
  skipAuthRefresh?: boolean;
}

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = document.cookie.match(new RegExp('(?:^|; )' + escaped + '=([^;]*)'));
  return match ? decodeURIComponent(match[1]!) : null;
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

async function doFetch<T>(
  path: string,
  init: ApiFetchOptions,
): Promise<T> {
  const method = (init.method ?? 'GET').toUpperCase();
  const headers = new Headers(init.headers);
  if (init.body !== undefined) {
    headers.set('content-type', 'application/json');
  }
  if (!SAFE_METHODS.has(method)) {
    const csrf = readCookie('csrf_token');
    if (csrf) headers.set('x-csrf-token', csrf);
  }

  const response = await fetch(`${BASE_URL}${path}`, {
    ...init,
    method,
    headers,
    credentials: 'include',
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });

  if (response.status === 204) {
    return undefined as T;
  }

  const text = await response.text();
  const data: unknown = text ? safeParseJson(text) : undefined;

  if (!response.ok) {
    const body: ApiErrorBody =
      data && typeof data === 'object'
        ? (data as ApiErrorBody)
        : { error: `http_${response.status}` };
    throw new ApiError(response.status, body);
  }

  return data as T;
}

function safeParseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

let refreshInFlight: Promise<void> | null = null;

async function refreshSession(): Promise<void> {
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = doFetch<{ ok: true }>('/auth/refresh', {
    method: 'POST',
    skipAuthRefresh: true,
  })
    .then(() => undefined)
    .finally(() => {
      refreshInFlight = null;
    });
  return refreshInFlight;
}

export async function apiFetch<T>(
  path: string,
  init: ApiFetchOptions = {},
): Promise<T> {
  try {
    return await doFetch<T>(path, init);
  } catch (error) {
    if (
      !(error instanceof ApiError) ||
      error.status !== 401 ||
      init.skipAuthRefresh
    ) {
      throw error;
    }

    try {
      await refreshSession();
    } catch {
      throw error;
    }

    return doFetch<T>(path, { ...init, skipAuthRefresh: true });
  }
}
```

- [ ] **Step 4: Build + commit**

```bash
pnpm --filter @repo/web build
git add apps/web/src/lib
git commit -m "feat(web): add cn helper, ApiError and apiFetch with CSRF + auto-refresh"
```

---

## Task 4: `QueryClient` factory

**Files:**
- Create: `apps/web/src/lib/query-client.ts`

- [ ] **Step 1: Create the factory**

```ts
import { QueryClient } from '@tanstack/react-query';

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        staleTime: 30_000,
        refetchOnWindowFocus: false,
      },
      mutations: {
        retry: false,
      },
    },
  });
}
```

- [ ] **Step 2: Build + commit**

```bash
pnpm --filter @repo/web build
git add apps/web/src/lib/query-client.ts
git commit -m "feat(web): add QueryClient factory"
```

---

## Task 5: Auth API layer + hooks

**Files:**
- Create: `apps/web/src/features/auth/api.ts`
- Create: `apps/web/src/features/auth/hooks.ts`

- [ ] **Step 1: `api.ts`**

```ts
import type { LoginDto, RegisterDto } from '@repo/shared';

import { apiFetch } from '../../lib/api-client.js';

export interface MeResponse {
  user: {
    id: string;
    email: string;
    name: string;
    emailVerifiedAt: string | null;
  };
  currentOrganizationId: string;
  memberships: Array<{
    id: string;
    organizationId: string;
    role: 'owner' | 'admin' | 'member';
  }>;
  organizations: Array<{
    id: string;
    name: string;
    slug: string;
    isPersonal: boolean;
  }>;
}

export async function fetchMe(): Promise<MeResponse> {
  return apiFetch<MeResponse>('/me');
}

export async function login(input: LoginDto): Promise<{ ok: true }> {
  return apiFetch<{ ok: true }>('/auth/login', {
    method: 'POST',
    body: input,
  });
}

export async function logout(): Promise<{ ok: true }> {
  return apiFetch<{ ok: true }>('/auth/logout', {
    method: 'POST',
    body: {},
    skipAuthRefresh: true,
  });
}

export async function register(
  input: RegisterDto,
): Promise<{ userId: string; email: string }> {
  return apiFetch<{ userId: string; email: string }>('/auth/register', {
    method: 'POST',
    body: input,
  });
}
```

- [ ] **Step 2: `hooks.ts`**

```ts
import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import type { LoginDto, RegisterDto } from '@repo/shared';

import { ApiError } from '../../lib/api-error.js';
import {
  fetchMe,
  login,
  logout,
  register,
  type MeResponse,
} from './api.js';

export const ME_QUERY_KEY = ['me'] as const;

export function useCurrentUser(): UseQueryResult<MeResponse, ApiError> {
  return useQuery<MeResponse, ApiError>({
    queryKey: ME_QUERY_KEY,
    queryFn: fetchMe,
  });
}

export function useLogin(): UseMutationResult<
  { ok: true },
  ApiError,
  LoginDto
> {
  const qc = useQueryClient();
  return useMutation<{ ok: true }, ApiError, LoginDto>({
    mutationFn: login,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ME_QUERY_KEY });
    },
  });
}

export function useLogout(): UseMutationResult<{ ok: true }, ApiError, void> {
  const qc = useQueryClient();
  return useMutation<{ ok: true }, ApiError, void>({
    mutationFn: () => logout(),
    onSuccess: () => {
      qc.setQueryData(ME_QUERY_KEY, null);
      void qc.invalidateQueries({ queryKey: ME_QUERY_KEY });
    },
  });
}

export function useRegister(): UseMutationResult<
  { userId: string; email: string },
  ApiError,
  RegisterDto
> {
  return useMutation<
    { userId: string; email: string },
    ApiError,
    RegisterDto
  >({
    mutationFn: register,
  });
}
```

- [ ] **Step 3: Build + commit**

```bash
pnpm --filter @repo/web build
git add apps/web/src/features/auth
git commit -m "feat(web): add auth API layer and TanStack Query hooks"
```

---

## Task 6: `RequireAuth` + loading/error components + placeholder routes

**Files:**
- Create: `apps/web/src/components/common/LoadingScreen.tsx`
- Create: `apps/web/src/components/common/ErrorScreen.tsx`
- Create: `apps/web/src/components/common/RequireAuth.tsx`
- Create: `apps/web/src/routes/auth-layout.tsx`
- Create: `apps/web/src/routes/app-layout.tsx`
- Create: `apps/web/src/routes/login-page.tsx`
- Create: `apps/web/src/routes/dashboard-page.tsx`
- Create: `apps/web/src/routes/index.tsx`

- [ ] **Step 1: `LoadingScreen.tsx`**

```tsx
export function LoadingScreen({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="flex h-full w-full items-center justify-center">
      <div className="flex flex-col items-center gap-4 text-neutral-500">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-neutral-300 border-t-brand-600" />
        <span className="text-sm">{label}</span>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: `ErrorScreen.tsx`**

```tsx
interface ErrorScreenProps {
  title?: string;
  message?: string;
}

export function ErrorScreen({
  title = 'Something went wrong',
  message = 'Please try refreshing the page.',
}: ErrorScreenProps) {
  return (
    <div className="flex h-full w-full items-center justify-center p-8">
      <div className="max-w-md rounded-lg border border-danger-500/20 bg-white p-6 text-center shadow-sm">
        <h1 className="text-xl font-semibold text-neutral-900">{title}</h1>
        <p className="mt-2 text-sm text-neutral-500">{message}</p>
      </div>
    </div>
  );
}
```

- [ ] **Step 3: `RequireAuth.tsx`**

```tsx
import { Navigate, Outlet, useLocation } from 'react-router-dom';

import { useCurrentUser } from '../../features/auth/hooks.js';
import { LoadingScreen } from './LoadingScreen.js';

export function RequireAuth() {
  const location = useLocation();
  const me = useCurrentUser();

  if (me.isPending) return <LoadingScreen />;
  if (me.isError || !me.data) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  return <Outlet />;
}
```

- [ ] **Step 4: `auth-layout.tsx`**

```tsx
import { Outlet } from 'react-router-dom';

export function AuthLayout() {
  return (
    <main className="flex min-h-full items-center justify-center bg-neutral-50 p-6">
      <div className="w-full max-w-md rounded-lg border border-neutral-200 bg-white p-8 shadow-sm">
        <Outlet />
      </div>
    </main>
  );
}
```

- [ ] **Step 5: `app-layout.tsx`**

```tsx
import { Outlet } from 'react-router-dom';

export function AppLayout() {
  return (
    <div className="flex min-h-full">
      <main className="flex-1 p-8">
        <Outlet />
      </main>
    </div>
  );
}
```

- [ ] **Step 6: `login-page.tsx` (placeholder)**

```tsx
export function LoginPage() {
  return (
    <div className="space-y-2 text-center">
      <h1 className="text-2xl font-bold text-neutral-900">Sign in</h1>
      <p className="text-sm text-neutral-500">
        This is a placeholder page. Plan 6b will add the real login form.
      </p>
    </div>
  );
}
```

- [ ] **Step 7: `dashboard-page.tsx` (placeholder)**

```tsx
import { useCurrentUser } from '../features/auth/hooks.js';

export function DashboardPage() {
  const me = useCurrentUser();
  const name = me.data?.user.name ?? 'there';
  return (
    <div className="space-y-2">
      <h1 className="text-3xl font-bold text-neutral-900">Welcome, {name}</h1>
      <p className="text-neutral-500">
        This is a placeholder dashboard. Plan 6c will add real content.
      </p>
    </div>
  );
}
```

- [ ] **Step 8: `routes/index.tsx`**

```tsx
import { createBrowserRouter } from 'react-router-dom';

import { RequireAuth } from '../components/common/RequireAuth.js';
import { AppLayout } from './app-layout.js';
import { AuthLayout } from './auth-layout.js';
import { DashboardPage } from './dashboard-page.js';
import { LoginPage } from './login-page.js';

export const router = createBrowserRouter([
  {
    element: <AuthLayout />,
    children: [
      { path: '/login', element: <LoginPage /> },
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

- [ ] **Step 9: Update `main.tsx`**

Replace `apps/web/src/main.tsx` with:

```tsx
import './index.css';
import React from 'react';
import ReactDOM from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from 'react-router-dom';

import { createQueryClient } from './lib/query-client.js';
import { router } from './routes/index.js';

const queryClient = createQueryClient();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </React.StrictMode>,
);
```

- [ ] **Step 10: Delete the old `App.tsx`**

```bash
rm apps/web/src/App.tsx
```

- [ ] **Step 11: Build + commit**

```bash
pnpm --filter @repo/web build
git add apps/web/src
git commit -m "feat(web): add RequireAuth, layouts, placeholder routes and wire router"
```

---

## Task 7: Vitest + RTL smoke test

**Files:**
- Create: `apps/web/vitest.config.ts`
- Create: `apps/web/src/test/setup.ts`
- Create: `apps/web/src/test/test-query-client.ts`
- Create: `apps/web/tests/app.smoke.test.tsx`
- Modify: `apps/web/tsconfig.app.json` (include tests) — actually keep it unchanged and create a tsconfig.lint.json instead, consistent with the rest of the monorepo
- Create: `apps/web/tsconfig.lint.json`

- [ ] **Step 1: `vitest.config.ts`**

```ts
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: false,
    setupFiles: ['./src/test/setup.ts'],
    include: ['tests/**/*.test.{ts,tsx}'],
  },
});
```

- [ ] **Step 2: `src/test/setup.ts`**

```ts
import '@testing-library/jest-dom/vitest';
```

- [ ] **Step 3: `src/test/test-query-client.ts`**

```ts
import { QueryClient } from '@tanstack/react-query';

export function createTestQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0, staleTime: 0 },
      mutations: { retry: false },
    },
  });
}
```

- [ ] **Step 4: Smoke test**

Create `apps/web/tests/app.smoke.test.tsx`:

```tsx
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';

import { RequireAuth } from '../src/components/common/RequireAuth.js';
import { AuthLayout } from '../src/routes/auth-layout.js';
import { AppLayout } from '../src/routes/app-layout.js';
import { LoginPage } from '../src/routes/login-page.js';
import { DashboardPage } from '../src/routes/dashboard-page.js';
import { createTestQueryClient } from '../src/test/test-query-client.js';
import { ApiError } from '../src/lib/api-error.js';
import * as authApi from '../src/features/auth/api.js';

function renderApp(initialPath: string) {
  const client = createTestQueryClient();
  const router = createMemoryRouter(
    [
      {
        element: <AuthLayout />,
        children: [{ path: '/login', element: <LoginPage /> }],
      },
      {
        element: <RequireAuth />,
        children: [
          {
            element: <AppLayout />,
            children: [{ path: '/', element: <DashboardPage /> }],
          },
        ],
      },
    ],
    { initialEntries: [initialPath] },
  );
  return render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

describe('App smoke test', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders the login placeholder when navigating to /login', async () => {
    vi.spyOn(authApi, 'fetchMe').mockRejectedValue(
      new ApiError(401, { error: 'unauthorized' }),
    );
    renderApp('/login');
    expect(
      await screen.findByRole('heading', { name: /sign in/i }),
    ).toBeInTheDocument();
  });

  it('redirects unauthenticated users from / to /login', async () => {
    vi.spyOn(authApi, 'fetchMe').mockRejectedValue(
      new ApiError(401, { error: 'unauthorized' }),
    );
    renderApp('/');
    await waitFor(() =>
      expect(
        screen.getByRole('heading', { name: /sign in/i }),
      ).toBeInTheDocument(),
    );
  });

  it('renders the dashboard when the user is authenticated', async () => {
    vi.spyOn(authApi, 'fetchMe').mockResolvedValue({
      user: {
        id: 'u1',
        email: 'miguel@example.com',
        name: 'Miguel',
        emailVerifiedAt: null,
      },
      currentOrganizationId: 'o1',
      memberships: [
        { id: 'm1', organizationId: 'o1', role: 'owner' },
      ],
      organizations: [
        { id: 'o1', name: 'Personal', slug: 'personal', isPersonal: true },
      ],
    });
    renderApp('/');
    expect(
      await screen.findByRole('heading', { name: /welcome, miguel/i }),
    ).toBeInTheDocument();
  });
});
```

- [ ] **Step 5: `tsconfig.lint.json`**

```json
{
  "extends": "./tsconfig.app.json",
  "compilerOptions": {
    "noEmit": true,
    "rootDir": "."
  },
  "include": ["src/**/*", "tests/**/*"]
}
```

Note: `tsconfig.app.json` already sets `jsx`, `lib`, and strict settings — extending it keeps the lint config DRY.

- [ ] **Step 6: Update `package.json` lint script**

The earlier `package.json` already set lint to `tsc -b --noEmit`, but that doesn't include `tests/`. Change to:

```json
"lint": "tsc --noEmit -p tsconfig.lint.json",
```

(Consistent with the rest of the monorepo.)

- [ ] **Step 7: Run tests**

```bash
pnpm --filter @repo/web test
```

Expected: 3 smoke tests pass.

- [ ] **Step 8: Build + lint**

```bash
pnpm --filter @repo/web build
pnpm --filter @repo/web lint
```

Both green.

- [ ] **Step 9: Commit**

```bash
git add apps/web/vitest.config.ts apps/web/src/test apps/web/tests apps/web/tsconfig.lint.json apps/web/package.json
git commit -m "test(web): add Vitest + RTL smoke test for routing + auth"
```

---

## Task 8: Final verification

- [ ] **Step 1: Full monorepo checks**

```bash
pnpm build
pnpm lint
pnpm test
```

Expected: 9/9 build, 9/9 lint, all tests green.

- [ ] **Step 2: Manually start the dev server**

```bash
pnpm --filter @repo/web dev &
WEB_PID=$!
sleep 3
curl -sS http://localhost:5173/ | head -20
kill $WEB_PID 2>/dev/null
wait $WEB_PID 2>/dev/null || true
```

Expected: dev server serves `index.html` with the Vite dev runtime inlined.

- [ ] **Step 3: Plan complete**

`apps/web` has the foundation in place. Plan 6b can add real login/register/reset pages on top of this, using the existing `useLogin`/`useRegister` hooks + `@repo/shared` DTOs + shadcn/ui primitives.
