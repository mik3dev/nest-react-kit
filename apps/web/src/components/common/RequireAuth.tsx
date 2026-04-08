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
