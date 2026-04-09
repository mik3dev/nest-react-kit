import { useEffect } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';

import { Alert, AlertDescription } from '../components/ui/alert.js';
import { Button } from '../components/ui/button.js';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '../components/ui/card.js';
import {
  useCurrentUser,
  useVerifyEmailQuery,
} from '../features/auth/hooks.js';
import { errorMessage } from '../lib/error-messages.js';

const REDIRECT_DELAY_MS = 1500;

export function VerifyEmailPage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const navigate = useNavigate();
  const me = useCurrentUser();
  const query = useVerifyEmailQuery(token);

  useEffect(() => {
    if (!query.isSuccess) return;
    // Wait until the `me` query settles (success or error) so we can pick
    // the right redirect target. `isPending` stays true only on the very
    // first fetch; afterwards we can read `data` safely.
    if (me.isPending) return;
    const target = me.data ? '/' : '/login';
    const timer = setTimeout(() => {
      navigate(target, { replace: true });
    }, REDIRECT_DELAY_MS);
    return () => clearTimeout(timer);
  }, [query.isSuccess, me.isPending, me.data, navigate]);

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

  const description = query.isPending
    ? 'Confirmando tu email…'
    : query.isSuccess
      ? 'Tu email fue verificado correctamente.'
      : 'Tu enlace no pudo ser procesado.';

  return (
    <Card className="w-full border-0 shadow-none">
      <CardHeader>
        <CardTitle>Verificar email</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {query.isError ? (
          <Alert variant="danger">
            <AlertDescription>{errorMessage(query.error)}</AlertDescription>
          </Alert>
        ) : null}

        {query.isSuccess ? (
          <Alert variant="success">
            <AlertDescription>
              Te redirigiremos automáticamente en un momento…
            </AlertDescription>
          </Alert>
        ) : null}

        {query.isError ? (
          <Button asChild className="w-full">
            <Link to="/login">Volver al login</Link>
          </Button>
        ) : null}
      </CardContent>
    </Card>
  );
}
