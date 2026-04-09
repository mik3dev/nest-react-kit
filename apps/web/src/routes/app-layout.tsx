import { Building2, KeyRound, LayoutDashboard, LogOut, Settings, ShieldCheck } from 'lucide-react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';

import { Button } from '../components/ui/button.js';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../components/ui/select.js';
import {
  API_KEYS_QUERY_KEY,
  MEMBERS_QUERY_KEY,
  ME_QUERY_KEY,
  useCurrentUser,
  useLogout,
  useSwitchOrganization,
} from '../features/auth/hooks.js';
import { cn } from '../lib/cn.js';
import { useQueryClient } from '@tanstack/react-query';

interface SidebarLinkProps {
  to: string;
  icon: React.ReactNode;
  label: string;
  end?: boolean;
}

function SidebarLink({ to, icon, label, end }: SidebarLinkProps) {
  return (
    <NavLink
      to={to}
      end={end}
      className={({ isActive }) =>
        cn(
          'flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors',
          isActive
            ? 'bg-brand-50 text-brand-700'
            : 'text-neutral-700 hover:bg-neutral-100',
        )
      }
    >
      <span className="flex h-4 w-4 items-center justify-center">{icon}</span>
      <span>{label}</span>
    </NavLink>
  );
}

export function AppLayout() {
  const navigate = useNavigate();
  const me = useCurrentUser();
  const logout = useLogout();
  const switchOrg = useSwitchOrganization();
  const qc = useQueryClient();

  const handleLogout = () => {
    logout.mutate(undefined, {
      onSuccess: () => navigate('/login', { replace: true }),
    });
  };

  const handleSwitchOrg = (orgId: string) => {
    switchOrg.mutate(
      { organizationId: orgId },
      {
        onSuccess: () => {
          void qc.invalidateQueries({ queryKey: ME_QUERY_KEY });
          void qc.invalidateQueries({ queryKey: MEMBERS_QUERY_KEY(orgId) });
          void qc.invalidateQueries({ queryKey: API_KEYS_QUERY_KEY(orgId) });
        },
      },
    );
  };

  return (
    <div className="flex min-h-full flex-col">
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-neutral-200 bg-white px-6">
        <span className="text-sm font-semibold uppercase tracking-wide text-brand-600">
          nest-react-kit
        </span>
        <div className="flex items-center gap-4">
          {me.data && me.data.organizations.length > 1 ? (
            <Select
              value={me.data.currentOrganizationId}
              onValueChange={handleSwitchOrg}
              disabled={switchOrg.isPending}
            >
              <SelectTrigger className="w-48">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {me.data.organizations.map((org) => (
                  <SelectItem key={org.id} value={org.id}>
                    {org.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : null}
          {me.data ? (
            <span className="text-sm text-neutral-700">{me.data.user.name}</span>
          ) : null}
          <Button
            variant="secondary"
            size="sm"
            onClick={handleLogout}
            disabled={logout.isPending}
          >
            <LogOut className="mr-1 h-4 w-4" />
            {logout.isPending ? 'Cerrando sesión…' : 'Cerrar sesión'}
          </Button>
        </div>
      </header>

      <div className="flex flex-1">
        <aside className="w-60 shrink-0 border-r border-neutral-200 bg-white p-4">
          <nav className="space-y-1">
            <SidebarLink
              to="/"
              end
              label="Dashboard"
              icon={<LayoutDashboard className="h-4 w-4" />}
            />
            <div className="pt-4">
              <p className="px-3 pb-1 text-xs font-semibold uppercase tracking-wide text-neutral-500">
                Settings
              </p>
              <SidebarLink
                to="/settings/profile"
                label="Perfil"
                icon={<Settings className="h-4 w-4" />}
              />
              <SidebarLink
                to="/settings/security"
                label="Seguridad"
                icon={<ShieldCheck className="h-4 w-4" />}
              />
              <SidebarLink
                to="/settings/organization"
                label="Organization"
                icon={<Building2 className="h-4 w-4" />}
              />
              <SidebarLink
                to="/settings/api-keys"
                label="API keys"
                icon={<KeyRound className="h-4 w-4" />}
              />
            </div>
          </nav>
        </aside>

        <main className="flex-1 p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
