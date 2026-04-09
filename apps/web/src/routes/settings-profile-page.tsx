import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { UpdateProfileDto } from '@repo/shared';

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
  useRequestEmailVerificationAuthenticated,
  useUpdateProfile,
} from '../features/auth/hooks.js';
import { errorMessage } from '../lib/error-messages.js';

type FormValues = UpdateProfileDto;

export function SettingsProfilePage() {
  const me = useCurrentUser();
  const updateProfileMutation = useUpdateProfile();
  const verifyMutation = useRequestEmailVerificationAuthenticated();

  const {
    register,
    handleSubmit,
    formState: { errors, isDirty },
    reset,
  } = useForm<FormValues>({
    resolver: zodResolver(UpdateProfileDto),
    values: me.data ? { name: me.data.user.name } : undefined,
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
            Actualiza tu nombre. El email no se puede cambiar.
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
