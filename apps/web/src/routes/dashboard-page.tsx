import { useCurrentUser } from '../features/auth/hooks.js';

export function DashboardPage() {
  const me = useCurrentUser();
  const name = me.data?.user.name ?? 'there';
  return (
    <div className="space-y-2">
      <h1 className="text-3xl font-bold text-neutral-900">Welcome, {name}</h1>
      <p className="text-neutral-500">
        This is a placeholder dashboard. Plan 6c will add real content.
      </p>
    </div>
  );
}
