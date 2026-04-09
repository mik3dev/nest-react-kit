import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { CreateApiKeyDto } from '@repo/shared';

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
import { ConfirmDialog } from '../components/common/confirm-dialog.js';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog.js';
import {
  useApiKeys,
  useCurrentUser,
  useIssueApiKey,
  useRevokeApiKey,
} from '../features/auth/hooks.js';
import { errorMessage } from '../lib/error-messages.js';
import type { ApiKeyListItem } from '../features/auth/api.js';

interface RawFormValues {
  name: string;
  scopesRaw: string;
  ipAllowlistRaw: string;
  expiresAt: string;
}

function parseList(raw: string): string[] {
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

export function SettingsApiKeysPage() {
  const me = useCurrentUser();
  const orgId = me.data?.currentOrganizationId ?? '';

  const apiKeysQuery = useApiKeys(orgId);
  const issueApiKey = useIssueApiKey(orgId);
  const revokeApiKey = useRevokeApiKey(orgId);

  const [plainKey, setPlainKey] = useState<string | null>(null);
  const [pendingRevoke, setPendingRevoke] = useState<ApiKeyListItem | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<RawFormValues>({
    defaultValues: { name: '', scopesRaw: '', ipAllowlistRaw: '', expiresAt: '' },
  });

  if (!me.data) return null;

  const onCreateKey = handleSubmit((values) => {
    const body = CreateApiKeyDto.parse({
      name: values.name,
      scopes: parseList(values.scopesRaw),
      ipAllowlist: parseList(values.ipAllowlistRaw),
      expiresAt: values.expiresAt ? new Date(values.expiresAt).toISOString() : null,
    });

    issueApiKey.mutate(body, {
      onSuccess: (result) => {
        setPlainKey(result.plainKey);
        reset();
      },
    });
  });

  const handleRevoke = () => {
    if (!pendingRevoke) return;
    revokeApiKey.mutate(pendingRevoke.id);
  };

  const activeKeys = apiKeysQuery.data?.apiKeys.filter((k) => !k.revokedAt) ?? [];

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-neutral-900">API Keys</h1>
        <p className="mt-1 text-sm text-neutral-500">
          Crea y administra las API keys de tu organización.
        </p>
      </div>

      {/* Plain key reveal dialog */}
      <Dialog open={!!plainKey} onOpenChange={(open) => { if (!open) setPlainKey(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Guarda tu nueva API key</DialogTitle>
          </DialogHeader>
          <DialogDescription asChild>
            <div className="px-6 pb-0 space-y-3">
              <Alert variant="danger">
                <AlertDescription>
                  Esta es la única vez que verás esta clave. Guárdala en un lugar seguro.
                </AlertDescription>
              </Alert>
              <Input
                readOnly
                value={plainKey ?? ''}
                className="font-mono text-sm"
              />
            </div>
          </DialogDescription>
          <DialogFooter>
            <Button
              variant="secondary"
              onClick={() => {
                void navigator.clipboard.writeText(plainKey ?? '');
              }}
            >
              Copiar
            </Button>
            <Button onClick={() => setPlainKey(null)}>
              Entendido
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirm revoke dialog */}
      <ConfirmDialog
        open={pendingRevoke !== null}
        onOpenChange={(open) => { if (!open) setPendingRevoke(null); }}
        title="Revocar API key"
        description={
          pendingRevoke
            ? `La key '${pendingRevoke.name}' dejará de funcionar inmediatamente. Esta acción no se puede deshacer.`
            : ''
        }
        confirmLabel="Revocar"
        variant="danger"
        onConfirm={handleRevoke}
        isPending={revokeApiKey.isPending}
      />

      {/* Card 1: Crear API key */}
      <Card>
        <CardHeader>
          <CardTitle>Crear API key</CardTitle>
          <CardDescription>
            Las API keys se usan para autenticar peticiones a la API programáticamente.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={onCreateKey} className="space-y-4" noValidate>
            <div className="space-y-2">
              <Label htmlFor="key-name">Nombre</Label>
              <Input
                id="key-name"
                type="text"
                placeholder="Mi integración"
                {...register('name', { required: 'El nombre es requerido' })}
              />
              {errors.name ? (
                <p className="text-xs text-danger-600">{errors.name.message}</p>
              ) : null}
            </div>

            <div className="space-y-2">
              <Label htmlFor="key-scopes">Scopes (separados por coma)</Label>
              <textarea
                id="key-scopes"
                rows={2}
                placeholder="organization:read, members:read"
                className="w-full rounded-md border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-brand-500"
                {...register('scopesRaw')}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="key-ip">IP Allowlist (separadas por coma, opcional)</Label>
              <textarea
                id="key-ip"
                rows={2}
                placeholder="192.168.1.0/24, 10.0.0.1"
                className="w-full rounded-md border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-brand-500"
                {...register('ipAllowlistRaw')}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="key-expires">Expira el (opcional)</Label>
              <Input
                id="key-expires"
                type="date"
                {...register('expiresAt')}
              />
            </div>

            {issueApiKey.isError ? (
              <Alert variant="danger">
                <AlertDescription>
                  {errorMessage(issueApiKey.error)}
                </AlertDescription>
              </Alert>
            ) : null}

            <Button type="submit" disabled={issueApiKey.isPending}>
              {issueApiKey.isPending ? 'Creando…' : 'Crear API key'}
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Card 2: Keys activas */}
      <Card>
        <CardHeader>
          <CardTitle>Keys activas</CardTitle>
          <CardDescription>
            API keys no revocadas de tu organización.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {apiKeysQuery.isPending ? (
            <p className="text-sm text-neutral-500">Cargando…</p>
          ) : apiKeysQuery.isError ? (
            <Alert variant="danger">
              <AlertDescription>
                {errorMessage(apiKeysQuery.error)}
              </AlertDescription>
            </Alert>
          ) : activeKeys.length === 0 ? (
            <p className="text-sm text-neutral-500">No hay keys activas.</p>
          ) : (
            <ul className="space-y-2">
              {activeKeys.map((key) => (
                <li
                  key={key.id}
                  className="flex items-start justify-between gap-4 rounded-md border border-neutral-200 p-3"
                >
                  <div className="flex-1 space-y-1 text-sm">
                    <div className="font-medium text-neutral-900">{key.name}</div>
                    <div className="font-mono text-xs text-neutral-500">
                      {key.prefix}…
                    </div>
                    {key.scopes.length > 0 ? (
                      <div className="flex flex-wrap gap-1">
                        {key.scopes.map((scope) => (
                          <span
                            key={scope}
                            className="rounded-full bg-neutral-100 px-2 py-0.5 text-xs text-neutral-700"
                          >
                            {scope}
                          </span>
                        ))}
                      </div>
                    ) : null}
                    <div className="text-xs text-neutral-500">
                      Creada: {new Date(key.createdAt).toLocaleDateString()} ·
                      Último uso:{' '}
                      {key.lastUsedAt
                        ? new Date(key.lastUsedAt).toLocaleDateString()
                        : 'Nunca'}
                    </div>
                  </div>
                  <Button
                    variant="danger"
                    size="sm"
                    disabled={revokeApiKey.isPending}
                    onClick={() => setPendingRevoke(key)}
                  >
                    Revocar
                  </Button>
                </li>
              ))}
            </ul>
          )}

          {revokeApiKey.isError ? (
            <Alert variant="danger">
              <AlertDescription>
                {errorMessage(revokeApiKey.error)}
              </AlertDescription>
            </Alert>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
