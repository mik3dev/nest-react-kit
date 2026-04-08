import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router-dom';
import { RegisterDto } from '@repo/shared';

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
import { useLogin, useRegister } from '../features/auth/hooks.js';
import { errorMessage } from '../lib/error-messages.js';

type RegisterFormValues = RegisterDto;

export function RegisterPage() {
  const navigate = useNavigate();
  const registerMutation = useRegister();
  const loginMutation = useLogin();

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<RegisterFormValues>({
    resolver: zodResolver(RegisterDto),
  });

  const onSubmit = handleSubmit(async (values) => {
    registerMutation.mutate(values, {
      onSuccess: () => {
        loginMutation.mutate(
          { email: values.email, password: values.password },
          { onSuccess: () => navigate('/') },
        );
      },
    });
  });

  const isPending = registerMutation.isPending || loginMutation.isPending;
  const errorToShow = registerMutation.error ?? loginMutation.error;

  return (
    <Card className="w-full border-0 shadow-none">
      <CardHeader>
        <CardTitle>Crear cuenta</CardTitle>
        <CardDescription>
          Regístrate para empezar a usar la plataforma.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <div className="space-y-2">
            <Label htmlFor="name">Nombre</Label>
            <Input id="name" autoComplete="name" {...register('name')} />
            {errors.name ? (
              <p className="text-xs text-danger-600">{errors.name.message}</p>
            ) : null}
          </div>

          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              type="email"
              autoComplete="email"
              {...register('email')}
            />
            {errors.email ? (
              <p className="text-xs text-danger-600">{errors.email.message}</p>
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

          {errorToShow ? (
            <Alert variant="danger">
              <AlertDescription>{errorMessage(errorToShow)}</AlertDescription>
            </Alert>
          ) : null}

          <Button type="submit" className="w-full" disabled={isPending}>
            {isPending ? 'Creando cuenta…' : 'Crear cuenta'}
          </Button>
        </form>

        <p className="mt-6 text-center text-sm text-neutral-500">
          ¿Ya tienes cuenta?{' '}
          <Link to="/login" className="font-medium text-brand-600 hover:underline">
            Inicia sesión
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
