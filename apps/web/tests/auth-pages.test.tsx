import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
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
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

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
