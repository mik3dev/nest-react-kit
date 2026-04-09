import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';

import { AcceptInvitationPage } from '../src/routes/accept-invitation-page.js';
import { AuthLayout } from '../src/routes/auth-layout.js';
import { ConfirmEmailChangePage } from '../src/routes/confirm-email-change-page.js';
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
          { path: '/confirm-email-change', element: <ConfirmEmailChangePage /> },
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
      // The page delays the navigate by ~1200ms so the user sees the
      // success feedback before the router transitions. Allow extra time.
      await waitFor(
        () => expect(screen.getByText(/dashboard/i)).toBeInTheDocument(),
        { timeout: 3000 },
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

  describe('ConfirmEmailChangePage', () => {
    it('renders invalid-link fallback when token is missing', () => {
      renderAt('/confirm-email-change');
      expect(
        screen.getByRole('heading', { name: /enlace inválido/i }),
      ).toBeInTheDocument();
    });

    it('shows success message on valid token', async () => {
      vi.spyOn(authApi, 'confirmEmailChange').mockResolvedValue({ ok: true });
      renderAt('/confirm-email-change?token=abc');
      await waitFor(() =>
        expect(
          screen.getByText(/tu email fue actualizado correctamente/i),
        ).toBeInTheDocument(),
      );
    });

    it('shows a token_expired error', async () => {
      vi.spyOn(authApi, 'confirmEmailChange').mockRejectedValue(
        new ApiError(410, { error: 'token_expired' }),
      );
      renderAt('/confirm-email-change?token=abc');
      await waitFor(() =>
        expect(screen.getByText(/este enlace expiró/i)).toBeInTheDocument(),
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
