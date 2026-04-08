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
