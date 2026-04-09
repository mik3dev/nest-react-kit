import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { RequestEmailChangeDto, UpdateProfileDto } from '@repo/shared';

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
  useCurrentUser,
  useRequestEmailChange,
  useRequestEmailVerificationAuthenticated,
  useUpdateProfile,
} from '../features/auth/hooks.js';
import { errorMessage } from '../lib/error-messages.js';

type ProfileFormValues = UpdateProfileDto;
type EmailChangeFormValues = RequestEmailChangeDto;

export function SettingsProfilePage() {
  const me = useCurrentUser();
  const updateProfileMutation = useUpdateProfile();
  const verifyMutation = useRequestEmailVerificationAuthenticated();
  const requestEmailChangeMutation = useRequestEmailChange();

  const {
    register,
    handleSubmit,
    formState: { errors, isDirty },
    reset,
  } = useForm<ProfileFormValues>({
    resolver: zodResolver(UpdateProfileDto),
    values: me.data ? { name: me.data.user.name } : undefined,
  });

  const {
    register: registerEmailChange,
    handleSubmit: handleEmailChangeSubmit,
    formState: { errors: emailChangeErrors },
    reset: resetEmailChange,
  } = useForm<EmailChangeFormValues>({
    resolver: zodResolver(RequestEmailChangeDto),
  });

  if (!me.data) return null;
  const { user } = me.data;

  const onSubmit = handleSubmit((values) => {
    updateProfileMutation.mutate(values, {
      onSuccess: (result) => {
        reset({ name: result.user.name });
      },
    });
  });

  const onEmailChangeSubmit = handleEmailChangeSubmit((values) => {
    requestEmailChangeMutation.mutate(values, {
      onSuccess: () => {
        resetEmailChange();
      },
    });
  });

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-neutral-900">Perfil</h1>
        <p className="mt-1 text-sm text-neutral-500">
          Información personal de tu cuenta.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Datos personales</CardTitle>
          <CardDescription>
            Actualiza tu nombre.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={onSubmit} className="space-y-4" noValidate>
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input id="email" value={user.email} disabled />
            </div>

            <div className="space-y-2">
              <Label htmlFor="name">Nombre</Label>
              <Input id="name" {...register('name')} />
              {errors.name ? (
                <p className="text-xs text-danger-600">{errors.name.message}</p>
              ) : null}
            </div>

            {updateProfileMutation.isError ? (
              <Alert variant="danger">
                <AlertDescription>
                  {errorMessage(updateProfileMutation.error)}
                </AlertDescription>
              </Alert>
            ) : null}

            {updateProfileMutation.isSuccess ? (
              <Alert variant="success">
                <AlertDescription>Perfil actualizado.</AlertDescription>
              </Alert>
            ) : null}

            <Button
              type="submit"
              disabled={!isDirty || updateProfileMutation.isPending}
            >
              {updateProfileMutation.isPending ? 'Guardando…' : 'Guardar cambios'}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Cambiar email</CardTitle>
          <CardDescription>
            Se enviará un enlace de confirmación al nuevo email. El cambio no
            será efectivo hasta que hagas click en ese enlace.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={onEmailChangeSubmit}
            className="space-y-4"
            noValidate
          >
            <div className="space-y-2">
              <Label htmlFor="newEmail">Nuevo email</Label>
              <Input
                id="newEmail"
                type="email"
                autoComplete="email"
                {...registerEmailChange('newEmail')}
              />
              {emailChangeErrors.newEmail ? (
                <p className="text-xs text-danger-600">
                  {emailChangeErrors.newEmail.message}
                </p>
              ) : null}
            </div>

            <div className="space-y-2">
              <Label htmlFor="currentPasswordEmailChange">
                Contraseña actual
              </Label>
              <Input
                id="currentPasswordEmailChange"
                type="password"
                autoComplete="current-password"
                {...registerEmailChange('currentPassword')}
              />
              {emailChangeErrors.currentPassword ? (
                <p className="text-xs text-danger-600">
                  {emailChangeErrors.currentPassword.message}
                </p>
              ) : null}
            </div>

            {requestEmailChangeMutation.isError ? (
              <Alert variant="danger">
                <AlertDescription>
                  {errorMessage(requestEmailChangeMutation.error)}
                </AlertDescription>
              </Alert>
            ) : null}

            {requestEmailChangeMutation.isSuccess ? (
              <Alert variant="success">
                <AlertDescription>
                  Te enviamos un enlace de confirmación. Revisa tu bandeja de
                  entrada.
                </AlertDescription>
              </Alert>
            ) : null}

            <Button
              type="submit"
              disabled={requestEmailChangeMutation.isPending}
            >
              {requestEmailChangeMutation.isPending
                ? 'Enviando…'
                : 'Solicitar cambio de email'}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Verificación de email</CardTitle>
          <CardDescription>
            {user.emailVerifiedAt
              ? 'Tu email está verificado.'
              : 'Tu email no ha sido verificado. Reenvía el enlace de verificación.'}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {user.emailVerifiedAt ? (
            <Alert variant="success">
              <AlertDescription>
                Email verificado el{' '}
                {new Date(user.emailVerifiedAt).toLocaleDateString()}.
              </AlertDescription>
            </Alert>
          ) : (
            <>
              <Button
                variant="secondary"
                disabled={verifyMutation.isPending || verifyMutation.isSuccess}
                onClick={() => verifyMutation.mutate()}
              >
                {verifyMutation.isPending
                  ? 'Enviando…'
                  : verifyMutation.isSuccess
                    ? 'Enlace enviado'
                    : 'Reenviar verificación'}
              </Button>
              {verifyMutation.isSuccess ? (
                <Alert variant="success">
                  <AlertDescription>
                    Te enviamos un nuevo enlace de verificación a tu email.
                  </AlertDescription>
                </Alert>
              ) : null}
              {verifyMutation.isError ? (
                <Alert variant="danger">
                  <AlertDescription>
                    {errorMessage(verifyMutation.error)}
                  </AlertDescription>
                </Alert>
              ) : null}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
