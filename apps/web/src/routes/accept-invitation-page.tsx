import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { z } from 'zod';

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
import { useAcceptInvitation } from '../features/auth/hooks.js';
import { errorMessage } from '../lib/error-messages.js';

type Mode = 'existing-user' | 'register';

const RegisterFormSchema = z.object({
  name: z.string().min(1).max(100),
  password: z.string().min(8).max(128),
});

type RegisterFormValues = z.infer<typeof RegisterFormSchema>;

export function AcceptInvitationPage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>('existing-user');
  const mutation = useAcceptInvitation();

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<RegisterFormValues>({
    resolver: zodResolver(RegisterFormSchema),
  });

  if (!token) {
    return (
      <Card className="w-full border-0 shadow-none">
        <CardHeader>
          <CardTitle>Enlace inválido</CardTitle>
          <CardDescription>Falta el token en la URL.</CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild variant="secondary" className="w-full">
            <Link to="/login">Volver al login</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  const submitExisting = () => {
    mutation.mutate(
      { tokenPlain: token, mode: 'existing-user' },
      {
        onSuccess: () => navigate('/login'),
      },
    );
  };

  const submitRegister = handleSubmit((values) => {
    mutation.mutate(
      {
        tokenPlain: token,
        mode: 'register',
        name: values.name,
        password: values.password,
      },
      {
        onSuccess: () => navigate('/login'),
      },
    );
  });

  return (
    <Card className="w-full border-0 shadow-none">
      <CardHeader>
        <CardTitle>Aceptar invitación</CardTitle>
        <CardDescription>
          Fuiste invitado a unirte a una organización.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex gap-2 rounded-md bg-neutral-100 p-1">
          <button
            type="button"
            onClick={() => setMode('existing-user')}
            className={`flex-1 rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
              mode === 'existing-user'
                ? 'bg-white text-neutral-900 shadow-sm'
                : 'text-neutral-600 hover:text-neutral-900'
            }`}
          >
            Ya tengo cuenta
          </button>
          <button
            type="button"
            onClick={() => setMode('register')}
            className={`flex-1 rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
              mode === 'register'
                ? 'bg-white text-neutral-900 shadow-sm'
                : 'text-neutral-600 hover:text-neutral-900'
            }`}
          >
            Crear cuenta nueva
          </button>
        </div>

        {mode === 'existing-user' ? (
          <div className="space-y-4">
            <p className="text-sm text-neutral-500">
              Al aceptar, se te añadirá a la organización. Después inicia
              sesión con tu cuenta.
            </p>
            {mutation.isError ? (
              <Alert variant="danger">
                <AlertDescription>
                  {errorMessage(mutation.error)}
                </AlertDescription>
              </Alert>
            ) : null}
            <Button
              type="button"
              className="w-full"
              disabled={mutation.isPending}
              onClick={submitExisting}
            >
              {mutation.isPending ? 'Aceptando…' : 'Aceptar invitación'}
            </Button>
          </div>
        ) : (
          <form onSubmit={submitRegister} className="space-y-4" noValidate>
            <div className="space-y-2">
              <Label htmlFor="name">Nombre</Label>
              <Input id="name" autoComplete="name" {...register('name')} />
              {errors.name ? (
                <p className="text-xs text-danger-600">{errors.name.message}</p>
              ) : null}
            </div>

            <div className="space-y-2">
              <Label htmlFor="password">Contraseña</Label>
              <Input
                id="password"
                type="password"
                autoComplete="new-password"
                {...register('password')}
              />
              {errors.password ? (
                <p className="text-xs text-danger-600">
                  {errors.password.message}
                </p>
              ) : null}
            </div>

            {mutation.isError ? (
              <Alert variant="danger">
                <AlertDescription>
                  {errorMessage(mutation.error)}
                </AlertDescription>
              </Alert>
            ) : null}

            <Button
              type="submit"
              className="w-full"
              disabled={mutation.isPending}
            >
              {mutation.isPending ? 'Creando cuenta…' : 'Crear cuenta y aceptar'}
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
