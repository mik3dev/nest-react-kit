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
import { useConsumeMagicLinkQuery } from '../features/auth/hooks.js';
import { errorMessage } from '../lib/error-messages.js';

const REDIRECT_DELAY_MS = 1200;

export function MagicLinkPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = params.get('token') ?? '';
  const query = useConsumeMagicLinkQuery(token);

  useEffect(() => {
    if (!query.isSuccess) return;
    const timer = setTimeout(() => {
      navigate('/', { replace: true });
    }, REDIRECT_DELAY_MS);
    return () => clearTimeout(timer);
  }, [query.isSuccess, navigate]);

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
    ? 'Procesando tu enlace mágico…'
    : query.isSuccess
      ? 'Listo. Entrando a tu cuenta…'
      : 'Tu enlace no pudo ser procesado.';

  return (
    <Card className="w-full border-0 shadow-none">
      <CardHeader>
        <CardTitle>Iniciando sesión</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {query.isError ? (
          <>
            <Alert variant="danger">
              <AlertDescription>{errorMessage(query.error)}</AlertDescription>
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
