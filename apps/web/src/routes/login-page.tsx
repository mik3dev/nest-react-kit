import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router-dom';
import { LoginDto } from '@repo/shared';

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
import { useLogin, useRequestMagicLink } from '../features/auth/hooks.js';
import { errorMessage } from '../lib/error-messages.js';

type LoginFormValues = LoginDto;

export function LoginPage() {
  const navigate = useNavigate();
  const loginMutation = useLogin();
  const magicLinkMutation = useRequestMagicLink();
  const [magicLinkSent, setMagicLinkSent] = useState(false);

  const {
    register,
    handleSubmit,
    getValues,
    trigger,
    formState: { errors },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(LoginDto),
  });

  const onSubmit = handleSubmit(async (values) => {
    loginMutation.mutate(values, {
      onSuccess: () => navigate('/'),
    });
  });

  const onRequestMagicLink = async () => {
    // Validate just the email field. If invalid (empty or not an email),
    // the form state picks up the error and the field shows it — the
    // button click becomes actionable feedback instead of a silent no-op.
    const valid = await trigger('email');
    if (!valid) return;
    const email = getValues('email');
    setMagicLinkSent(false);
    magicLinkMutation.mutate(
      { email },
      {
        onSuccess: () => setMagicLinkSent(true),
      },
    );
  };

  return (
    <Card className="w-full border-0 shadow-none">
      <CardHeader>
        <CardTitle>Sign in</CardTitle>
        <CardDescription>
          Ingresa a tu cuenta con email y contraseña, o recibe un enlace mágico.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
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
              autoComplete="current-password"
              {...register('password')}
            />
            {errors.password ? (
              <p className="text-xs text-danger-600">
                {errors.password.message}
              </p>
            ) : null}
          </div>

          {loginMutation.isError ? (
            <Alert variant="danger" role="alert">
              <AlertDescription>
                {errorMessage(loginMutation.error)}
              </AlertDescription>
            </Alert>
          ) : null}

          <Button
            type="submit"
            className="w-full"
            disabled={loginMutation.isPending}
          >
            {loginMutation.isPending ? 'Entrando…' : 'Entrar'}
          </Button>
        </form>

        <div className="mt-6 space-y-3">
          <div className="relative text-center text-xs uppercase text-neutral-500">
            <span className="bg-white px-2">o</span>
            <div className="absolute left-0 right-0 top-1/2 -z-10 h-px bg-neutral-200" />
          </div>

          <Button
            type="button"
            variant="secondary"
            className="w-full"
            disabled={magicLinkMutation.isPending}
            onClick={onRequestMagicLink}
          >
            {magicLinkMutation.isPending
              ? 'Enviando enlace…'
              : 'Enviarme un enlace mágico'}
          </Button>
          {magicLinkSent ? (
            <Alert variant="success">
              <AlertDescription>
                Si el email existe, te enviamos un enlace para iniciar sesión.
              </AlertDescription>
            </Alert>
          ) : null}
          {magicLinkMutation.isError ? (
            <Alert variant="danger">
              <AlertDescription>
                {errorMessage(magicLinkMutation.error)}
              </AlertDescription>
            </Alert>
          ) : null}
        </div>

        <p className="mt-6 text-center text-sm text-neutral-500">
          ¿No tienes cuenta?{' '}
          <Link
            to="/register"
            className="font-medium text-brand-600 hover:underline"
          >
            Regístrate
          </Link>
        </p>
        <p className="mt-2 text-center text-sm text-neutral-500">
          <Link
            to="/forgot-password"
            className="font-medium text-brand-600 hover:underline"
          >
            Olvidé mi contraseña
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
