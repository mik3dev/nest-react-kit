import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
import { ForgotPasswordDto } from '@repo/shared';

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
import { useForgotPassword } from '../features/auth/hooks.js';
import { errorMessage } from '../lib/error-messages.js';

type FormValues = ForgotPasswordDto;

export function ForgotPasswordPage() {
  const mutation = useForgotPassword();
  const [sent, setSent] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FormValues>({ resolver: zodResolver(ForgotPasswordDto) });

  const onSubmit = handleSubmit((values) => {
    setSent(false);
    mutation.mutate(values, { onSuccess: () => setSent(true) });
  });

  return (
    <Card className="w-full border-0 shadow-none">
      <CardHeader>
        <CardTitle>Recuperar contraseña</CardTitle>
        <CardDescription>
          Ingresa tu email y te enviaremos un enlace para cambiar tu contraseña.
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

          {mutation.isError ? (
            <Alert variant="danger">
              <AlertDescription>{errorMessage(mutation.error)}</AlertDescription>
            </Alert>
          ) : null}

          {sent ? (
            <Alert variant="success">
              <AlertDescription>
                Si el email existe, te enviamos un enlace para cambiar tu
                contraseña.
              </AlertDescription>
            </Alert>
          ) : null}

          <Button type="submit" className="w-full" disabled={mutation.isPending}>
            {mutation.isPending ? 'Enviando…' : 'Enviar enlace'}
          </Button>
        </form>

        <p className="mt-6 text-center text-sm text-neutral-500">
          <Link to="/login" className="font-medium text-brand-600 hover:underline">
            Volver al login
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
