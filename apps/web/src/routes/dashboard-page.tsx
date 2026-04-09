import { useState } from 'react';

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '../components/ui/card.js';
import { Button } from '../components/ui/button.js';
import { CreateOrganizationDialog } from '../components/organizations/create-organization-dialog.js';
import { useCurrentUser } from '../features/auth/hooks.js';

export function DashboardPage() {
  const me = useCurrentUser();
  const [createOrgOpen, setCreateOrgOpen] = useState(false);

  if (!me.data) {
    return null;
  }

  const { user, organizations, currentOrganizationId } = me.data;
  const currentOrg = organizations.find((o) => o.id === currentOrganizationId);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-neutral-900">
          Hola, {user.name}
        </h1>
        <p className="mt-1 text-neutral-500">
          Estás en{' '}
          <strong>{currentOrg?.name ?? 'tu organización'}</strong>.
        </p>
      </div>

      <CreateOrganizationDialog
        open={createOrgOpen}
        onOpenChange={setCreateOrgOpen}
      />

      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Tu cuenta</CardTitle>
            <CardDescription>Información básica de tu perfil.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div>
              <span className="text-neutral-500">Nombre:</span>{' '}
              <span className="font-medium">{user.name}</span>
            </div>
            <div>
              <span className="text-neutral-500">Email:</span>{' '}
              <span className="font-medium">{user.email}</span>
            </div>
            <div>
              <span className="text-neutral-500">Email verificado:</span>{' '}
              <span
                className={
                  user.emailVerifiedAt
                    ? 'font-medium text-success-600'
                    : 'font-medium text-danger-600'
                }
              >
                {user.emailVerifiedAt ? 'Sí' : 'No'}
              </span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle>Organizaciones</CardTitle>
                <CardDescription>
                  {organizations.length === 1
                    ? 'Eres miembro de una organización.'
                    : `Eres miembro de ${organizations.length} organizaciones.`}
                </CardDescription>
              </div>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setCreateOrgOpen(true)}
              >
                Nueva organización
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2 text-sm">
              {organizations.map((org) => (
                <li
                  key={org.id}
                  className="flex items-center justify-between rounded-md border border-neutral-200 px-3 py-2"
                >
                  <span className="font-medium">{org.name}</span>
                  {org.id === currentOrganizationId ? (
                    <span className="rounded-full bg-brand-50 px-2 py-0.5 text-xs font-medium text-brand-700">
                      Activa
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
