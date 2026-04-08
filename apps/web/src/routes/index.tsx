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
