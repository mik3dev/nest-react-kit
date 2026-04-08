import { useEffect, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import { Alert, AlertDescription } from '../components/ui/alert.js';
import { Button } from '../components/ui/button.js';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '../components/ui/card.js';
import { useConfirmEmailVerification } from '../features/auth/hooks.js';
import { errorMessage } from '../lib/error-messages.js';

export function VerifyEmailPage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const mutation = useConfirmEmailVerification();
  const firedRef = useRef(false);

  useEffect(() => {
    if (!token) return;
    if (firedRef.current) return;
    firedRef.current = true;
    mutation.mutate({ token });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  if (!token) {
    return (
      <Card className="w-full border-0 shadow-none">
        <CardHeader>
          <CardTitle>Enlace inválido</CardTitle>
          <CardDescription>
            Falta el token en la URL.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild variant="secondary" className="w-full">
            <Link to="/login">Volver al login</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="w-full border-0 shadow-none">
      <CardHeader>
        <CardTitle>Verificar email</CardTitle>
        <CardDescription>
          {mutation.isPending
            ? 'Confirmando tu email…'
            : mutation.isSuccess
              ? 'Tu email fue verificado correctamente.'
              : 'Tu enlace no pudo ser procesado.'}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {mutation.isError ? (
          <Alert variant="danger">
            <AlertDescription>{errorMessage(mutation.error)}</AlertDescription>
          </Alert>
        ) : null}

        {mutation.isSuccess ? (
          <Alert variant="success">
            <AlertDescription>
              Ya puedes iniciar sesión con tu cuenta verificada.
            </AlertDescription>
          </Alert>
        ) : null}

        {!mutation.isPending ? (
          <Button asChild className="w-full">
            <Link to="/login">Ir al login</Link>
          </Button>
        ) : null}
      </CardContent>
    </Card>
  );
}
