import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router-dom';
import { ChangePasswordDto } from '@repo/shared';

import { Alert, AlertDescription } from '../components/ui/alert.js';
import { Button } from '../components/ui/button.js';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '../components/ui/card.js';
import { Input } from '../components/ui/input.js';
import { Label } from '../components/ui/label.js';
import {
  useChangePassword,
  useDeleteSession,
  useLogoutAll,
  useSessions,
} from '../features/auth/hooks.js';
import { errorMessage } from '../lib/error-messages.js';

type FormValues = ChangePasswordDto;

export function SettingsSecurityPage() {
  const navigate = useNavigate();
  const changePasswordMutation = useChangePassword();
  const sessionsQuery = useSessions();
  const deleteSessionMutation = useDeleteSession();
  const logoutAllMutation = useLogoutAll();

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(ChangePasswordDto),
  });

  const onChangePassword = handleSubmit((values) => {
    changePasswordMutation.mutate(values, {
      onSuccess: () => {
        reset();
        // Backend invalidated all sessions; send the user to /login.
        setTimeout(() => navigate('/login', { replace: true }), 1200);
      },
    });
  });

  const onLogoutAll = () => {
    logoutAllMutation.mutate(undefined, {
      onSuccess: () => {
        setTimeout(() => navigate('/login', { replace: true }), 1200);
      },
    });
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-neutral-900">Seguridad</h1>
        <p className="mt-1 text-sm text-neutral-500">
          Cambia tu contraseña y administra tus sesiones activas.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Cambiar contraseña</CardTitle>
          <CardDescription>
            Al cambiar la contraseña, todas tus sesiones activas se cerrarán.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={onChangePassword} className="space-y-4" noValidate>
            <div className="space-y-2">
              <Label htmlFor="currentPassword">Contraseña actual</Label>
              <Input
                id="currentPassword"
                type="password"
                autoComplete="current-password"
                {...register('currentPassword')}
              />
              {errors.currentPassword ? (
                <p className="text-xs text-danger-600">
                  {errors.currentPassword.message}
                </p>
              ) : null}
            </div>

            <div className="space-y-2">
              <Label htmlFor="newPassword">Nueva contraseña</Label>
              <Input
                id="newPassword"
                type="password"
                autoComplete="new-password"
                {...register('newPassword')}
              />
              {errors.newPassword ? (
                <p className="text-xs text-danger-600">
                  {errors.newPassword.message}
                </p>
              ) : null}
            </div>

            {changePasswordMutation.isError ? (
              <Alert variant="danger">
                <AlertDescription>
                  {errorMessage(changePasswordMutation.error)}
                </AlertDescription>
              </Alert>
            ) : null}

            {changePasswordMutation.isSuccess ? (
              <Alert variant="success">
                <AlertDescription>
                  Contraseña actualizada. Te redirigiremos al login…
                </AlertDescription>
              </Alert>
            ) : null}

            <Button
              type="submit"
              disabled={changePasswordMutation.isPending}
            >
              {changePasswordMutation.isPending
                ? 'Guardando…'
                : 'Cambiar contraseña'}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Sesiones activas</CardTitle>
          <CardDescription>
            Dispositivos donde tu cuenta tiene sesión iniciada.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {sessionsQuery.isPending ? (
            <p className="text-sm text-neutral-500">Cargando sesiones…</p>
          ) : sessionsQuery.isError ? (
            <Alert variant="danger">
              <AlertDescription>
                {errorMessage(sessionsQuery.error)}
              </AlertDescription>
            </Alert>
          ) : sessionsQuery.data ? (
            <ul className="space-y-2">
              {sessionsQuery.data.sessions.map((session) => (
                <li
                  key={session.id}
                  className="flex items-start justify-between gap-4 rounded-md border border-neutral-200 p-3"
                >
                  <div className="flex-1 text-sm">
                    <div className="flex items-center gap-2">
                      <span className="font-medium">
                        {session.userAgent ?? 'Dispositivo desconocido'}
                      </span>
                      {session.current ? (
                        <span className="rounded-full bg-brand-50 px-2 py-0.5 text-xs font-medium text-brand-700">
                          Actual
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-1 text-xs text-neutral-500">
                      IP: {session.ip ?? '—'} · Creada:{' '}
                      {new Date(session.createdAt).toLocaleString()} · Último
                      uso: {new Date(session.lastUsedAt).toLocaleString()}
                    </p>
                  </div>
                  {!session.current ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={deleteSessionMutation.isPending}
                      onClick={() => deleteSessionMutation.mutate(session.id)}
                    >
                      Cerrar
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}

          {deleteSessionMutation.isError ? (
            <Alert variant="danger">
              <AlertDescription>
                {errorMessage(deleteSessionMutation.error)}
              </AlertDescription>
            </Alert>
          ) : null}

          <div className="border-t border-neutral-200 pt-4">
            <Button
              variant="danger"
              disabled={logoutAllMutation.isPending}
              onClick={onLogoutAll}
            >
              {logoutAllMutation.isPending
                ? 'Cerrando…'
                : 'Cerrar todas las sesiones'}
            </Button>
            {logoutAllMutation.isError ? (
              <div className="mt-2">
                <Alert variant="danger">
                  <AlertDescription>
                    {errorMessage(logoutAllMutation.error)}
                  </AlertDescription>
                </Alert>
              </div>
            ) : null}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
