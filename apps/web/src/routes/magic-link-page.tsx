import { useEffect, useRef } from 'react';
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
import { useConsumeMagicLink } from '../features/auth/hooks.js';
import { errorMessage } from '../lib/error-messages.js';

export function MagicLinkPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = params.get('token') ?? '';
  const mutation = useConsumeMagicLink();
  const firedRef = useRef(false);

  useEffect(() => {
    if (!token) return;
    if (firedRef.current) return;
    firedRef.current = true;
    mutation.mutate(
      { token },
      {
        onSuccess: () => {
          navigate('/', { replace: true });
        },
      },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, navigate]);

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

  return (
    <Card className="w-full border-0 shadow-none">
      <CardHeader>
        <CardTitle>Iniciando sesión</CardTitle>
        <CardDescription>
          {mutation.isPending
            ? 'Procesando tu enlace mágico…'
            : mutation.isError
              ? 'Tu enlace no pudo ser procesado.'
              : 'Listo.'}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {mutation.isError ? (
          <>
            <Alert variant="danger">
              <AlertDescription>
                {errorMessage(mutation.error)}
              </AlertDescription>
            </Alert>
            <Button asChild variant="secondary" className="w-full">
              <Link to="/login">Volver al login</Link>
            </Button>
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}
