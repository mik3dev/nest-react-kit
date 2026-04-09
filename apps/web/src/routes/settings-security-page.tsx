import { useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router-dom';
import { ChangePasswordDto, DeleteAccountDto } from '@repo/shared';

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
import { ConfirmDialog } from '../components/common/confirm-dialog.js';
import {
  useChangePassword,
  useDeleteAccount,
  useDeleteSession,
  useLogoutAll,
  useSessions,
} from '../features/auth/hooks.js';
import { errorMessage } from '../lib/error-messages.js';
import { ApiError } from '../lib/api-error.js';

type FormValues = ChangePasswordDto;

export function SettingsSecurityPage() {
  const navigate = useNavigate();
  const changePasswordMutation = useChangePassword();
  const sessionsQuery = useSessions();
  const deleteSessionMutation = useDeleteSession();
  const logoutAllMutation = useLogoutAll();
  const deleteAccountMutation = useDeleteAccount();

  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deletePasswordError, setDeletePasswordError] = useState<string | null>(null);
  const [deleteBlockerOrgs, setDeleteBlockerOrgs] = useState<Array<{ organizationName: string }>>([]);

  const {
    register: registerDelete,
    handleSubmit: handleDeleteSubmit,
    getValues: getDeleteValues,
    reset: resetDeleteForm,
    formState: { errors: deleteErrors },
  } = useForm<DeleteAccountDto>({
    resolver: zodResolver(DeleteAccountDto),
  });

  const onDeleteAccount = () => {
    setDeletePasswordError(null);
    setDeleteBlockerOrgs([]);
    const { currentPassword } = getDeleteValues();
    deleteAccountMutation.mutate(
      { currentPassword },
      {
        onSuccess: () => {
          setDeleteDialogOpen(false);
          navigate('/login', { replace: true });
        },
        onError: (err) => {
          if (err instanceof ApiError) {
            if (err.code === 'cannot_delete_account_last_owner') {
              const details = err.body.details as
                | { organizations?: Array<{ organizationName: string }> }
                | undefined;
              const orgs = details?.organizations ?? [];
              setDeleteBlockerOrgs(orgs);
            } else {
              setDeletePasswordError(errorMessage(err));
            }
          } else {
            setDeletePasswordError('Ha ocurrido un error inesperado. Inténtalo de nuevo.');
          }
        },
      },
    );
  };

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
                          Sesión actual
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

      <Card>
        <CardHeader>
          <CardTitle>Eliminar cuenta</CardTitle>
          <CardDescription>
            Esta acción es permanente e irreversible. Se eliminarán tu cuenta,
            sesiones activas, tokens de verificación y tu organización personal.
            No podrás recuperar tus datos.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button
            variant="danger"
            onClick={() => {
              resetDeleteForm();
              setDeletePasswordError(null);
              setDeleteBlockerOrgs([]);
              setDeleteDialogOpen(true);
            }}
          >
            Eliminar mi cuenta
          </Button>
        </CardContent>
      </Card>

      <ConfirmDialog
        open={deleteDialogOpen}
        onOpenChange={(open) => {
          setDeleteDialogOpen(open);
          if (!open) {
            resetDeleteForm();
            setDeletePasswordError(null);
            setDeleteBlockerOrgs([]);
          }
        }}
        title="¿Eliminar tu cuenta?"
        description="Por favor ingresa tu contraseña actual para confirmar. Esta acción no se puede deshacer."
        confirmLabel={deleteAccountMutation.isPending ? 'Eliminando…' : 'Eliminar cuenta'}
        cancelLabel="Cancelar"
        variant="danger"
        isPending={deleteAccountMutation.isPending}
        onConfirm={() => void handleDeleteSubmit(onDeleteAccount)()}
      >
        <div className="space-y-3">
          <div className="space-y-2">
            <Label htmlFor="deleteCurrentPassword">Contraseña actual</Label>
            <Input
              id="deleteCurrentPassword"
              type="password"
              autoComplete="current-password"
              {...registerDelete('currentPassword')}
            />
            {deleteErrors.currentPassword ? (
              <p className="text-xs text-danger-600">
                {deleteErrors.currentPassword.message}
              </p>
            ) : null}
          </div>

          {deletePasswordError ? (
            <Alert variant="danger">
              <AlertDescription>{deletePasswordError}</AlertDescription>
            </Alert>
          ) : null}

          {deleteBlockerOrgs.length > 0 ? (
            <Alert variant="danger">
              <AlertDescription>
                Eres el único owner de las siguientes organizaciones. Transfiere
                el ownership o elimínalas antes de borrar tu cuenta:
                <ul className="mt-1 list-disc pl-4">
                  {deleteBlockerOrgs.map((org) => (
                    <li key={org.organizationName}>{org.organizationName}</li>
                  ))}
                </ul>
              </AlertDescription>
            </Alert>
          ) : null}
        </div>
      </ConfirmDialog>
    </div>
  );
}
