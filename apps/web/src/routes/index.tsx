import { createBrowserRouter } from 'react-router-dom';

import { RequireAuth } from '../components/common/RequireAuth.js';
import { AcceptInvitationPage } from './accept-invitation-page.js';
import { AppLayout } from './app-layout.js';
import { AuthLayout } from './auth-layout.js';
import { ConfirmEmailChangePage } from './confirm-email-change-page.js';
import { DashboardPage } from './dashboard-page.js';
import { ForgotPasswordPage } from './forgot-password-page.js';
import { LoginPage } from './login-page.js';
import { MagicLinkPage } from './magic-link-page.js';
import { RegisterPage } from './register-page.js';
import { ResetPasswordPage } from './reset-password-page.js';
import { SettingsApiKeysPage } from './settings-api-keys-page.js';
import { SettingsOrganizationPage } from './settings-organization-page.js';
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
      { path: '/confirm-email-change', element: <ConfirmEmailChangePage /> },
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
          { path: 'settings/organization', element: <SettingsOrganizationPage /> },
          { path: 'settings/api-keys', element: <SettingsApiKeysPage /> },
        ],
      },
    ],
  },
]);
