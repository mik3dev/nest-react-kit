import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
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
      expect(screen.getByLabelText(/^email$/i)).toHaveValue('miguel@example.com');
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
      await waitFor(() => {
        const calls = vi.mocked(authApi.deleteSession).mock.calls;
        expect(calls.length).toBeGreaterThan(0);
        expect(calls[0]![0]).toBe('s2');
      });
    });

    it('shows the delete account button that opens a dialog with a password input', async () => {
      const user = userEvent.setup();
      renderAt('/settings/security');
      await waitFor(() =>
        expect(
          screen.getByRole('button', { name: /eliminar mi cuenta/i }),
        ).toBeInTheDocument(),
      );
      await user.click(screen.getByRole('button', { name: /eliminar mi cuenta/i }));
      const dialog = await screen.findByRole('alertdialog');
      expect(within(dialog).getByRole('heading', { name: /¿eliminar tu cuenta\?/i })).toBeInTheDocument();
      expect(within(dialog).getByLabelText(/contraseña actual/i)).toBeInTheDocument();
    });

    it('calls deleteAccount and navigates to /login on success', async () => {
      const user = userEvent.setup();
      vi.spyOn(authApi, 'deleteAccount').mockResolvedValue({ ok: true });
      renderAt('/settings/security');
      await waitFor(() =>
        expect(
          screen.getByRole('button', { name: /eliminar mi cuenta/i }),
        ).toBeInTheDocument(),
      );
      await user.click(screen.getByRole('button', { name: /eliminar mi cuenta/i }));
      const dialog = await screen.findByRole('alertdialog');
      await waitFor(() =>
        expect(within(dialog).getByRole('heading', { name: /¿eliminar tu cuenta\?/i })).toBeInTheDocument(),
      );
      await user.type(within(dialog).getByLabelText(/contraseña actual/i), 'my-password');
      await user.click(within(dialog).getByRole('button', { name: /eliminar cuenta/i }));
      await waitFor(() =>
        expect(screen.getByText(/login placeholder/i)).toBeInTheDocument(),
      );
    });

    it('shows cannot_delete_account_last_owner error with org names in the dialog', async () => {
      const user = userEvent.setup();
      vi.spyOn(authApi, 'deleteAccount').mockRejectedValue(
        new ApiError(409, {
          error: 'cannot_delete_account_last_owner',
          details: {
            organizations: [{ organizationId: 'o2', organizationName: 'My Org' }],
          },
        }),
      );
      renderAt('/settings/security');
      await waitFor(() =>
        expect(
          screen.getByRole('button', { name: /eliminar mi cuenta/i }),
        ).toBeInTheDocument(),
      );
      await user.click(screen.getByRole('button', { name: /eliminar mi cuenta/i }));
      const dialog = await screen.findByRole('alertdialog');
      await waitFor(() =>
        expect(within(dialog).getByRole('heading', { name: /¿eliminar tu cuenta\?/i })).toBeInTheDocument(),
      );
      await user.type(within(dialog).getByLabelText(/contraseña actual/i), 'my-password');
      await user.click(within(dialog).getByRole('button', { name: /eliminar cuenta/i }));
      await waitFor(() =>
        expect(screen.getByText(/my org/i)).toBeInTheDocument(),
      );
    });
  });

  describe('SettingsProfilePage — email change', () => {
    it('submits requestEmailChange with the new email (lowercased) and password', async () => {
      const user = userEvent.setup();
      vi.spyOn(authApi, 'requestEmailChange').mockResolvedValue({ ok: true });
      renderAt('/settings/profile');
      await waitFor(() =>
        expect(screen.getByLabelText(/nuevo email/i)).toBeInTheDocument(),
      );
      await user.type(screen.getByLabelText(/nuevo email/i), 'NEW@example.com');
      await user.type(
        screen.getByLabelText(/contraseña actual/i),
        'my-password',
      );
      await user.click(
        screen.getByRole('button', { name: /solicitar cambio de email/i }),
      );
      await waitFor(() => {
        const calls = vi.mocked(authApi.requestEmailChange).mock.calls;
        expect(calls.length).toBeGreaterThan(0);
        expect(calls[0]![0].newEmail).toBe('new@example.com');
      });
    });

    it('shows email_already_in_use error', async () => {
      const user = userEvent.setup();
      vi.spyOn(authApi, 'requestEmailChange').mockRejectedValue(
        new ApiError(409, { error: 'email_already_in_use' }),
      );
      renderAt('/settings/profile');
      await waitFor(() =>
        expect(screen.getByLabelText(/nuevo email/i)).toBeInTheDocument(),
      );
      await user.type(screen.getByLabelText(/nuevo email/i), 'taken@example.com');
      await user.type(
        screen.getByLabelText(/contraseña actual/i),
        'my-password',
      );
      await user.click(
        screen.getByRole('button', { name: /solicitar cambio de email/i }),
      );
      await waitFor(() =>
        expect(
          screen.getByText(/ese email ya está en uso/i),
        ).toBeInTheDocument(),
      );
    });
  });
});
