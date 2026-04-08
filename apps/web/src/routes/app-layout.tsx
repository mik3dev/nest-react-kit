import { Outlet, useNavigate } from 'react-router-dom';

import { Button } from '../components/ui/button.js';
import { useCurrentUser, useLogout } from '../features/auth/hooks.js';

export function AppLayout() {
  const navigate = useNavigate();
  const me = useCurrentUser();
  const logout = useLogout();

  const handleLogout = () => {
    logout.mutate(undefined, {
      onSuccess: () => {
        navigate('/login', { replace: true });
      },
    });
  };

  return (
    <div className="flex min-h-full flex-col">
      <header className="flex h-14 items-center justify-between border-b border-neutral-200 bg-white px-6">
        <div className="flex items-center gap-3">
          <span className="text-sm font-semibold uppercase tracking-wide text-brand-600">
            nest-react-kit
          </span>
        </div>
        <div className="flex items-center gap-4">
          {me.data ? (
            <span className="text-sm text-neutral-700">
              {me.data.user.name}
            </span>
          ) : null}
          <Button
            variant="secondary"
            size="sm"
            onClick={handleLogout}
            disabled={logout.isPending}
          >
            {logout.isPending ? 'Cerrando sesión…' : 'Cerrar sesión'}
          </Button>
        </div>
      </header>
      <main className="flex-1 p-8">
        <Outlet />
      </main>
    </div>
  );
}
