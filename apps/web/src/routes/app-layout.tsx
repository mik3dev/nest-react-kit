import { Outlet } from 'react-router-dom';

export function AppLayout() {
  return (
    <div className="flex min-h-full">
      <main className="flex-1 p-8">
        <Outlet />
      </main>
    </div>
  );
}
