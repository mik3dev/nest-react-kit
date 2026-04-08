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
