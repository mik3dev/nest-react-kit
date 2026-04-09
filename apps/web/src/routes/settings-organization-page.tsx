import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowRightLeft } from 'lucide-react';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import {
  CreateInvitationDto,
  MembershipRoleSchema,
  UpdateMemberRoleDto,
  UpdateOrganizationDto,
} from '@repo/shared';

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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../components/ui/select.js';
import { ConfirmDialog } from '../components/common/confirm-dialog.js';
import {
  useCurrentUser,
  useInviteMember,
  useMembers,
  useOrganization,
  usePendingInvitations,
  useRemoveMember,
  useRevokeInvitation,
  useTransferOwnership,
  useUpdateMemberRole,
  useUpdateOrganization,
} from '../features/auth/hooks.js';
import { errorMessage } from '../lib/error-messages.js';
import type { MemberListItem, PendingInvitationListItem } from '../features/auth/api.js';

type InviteFormValues = CreateInvitationDto;
type RenameFormValues = UpdateOrganizationDto;

function formatRelativeDate(dateString: string): string {
  const date = new Date(dateString);
  const now = new Date();
  const diffDays = Math.ceil((date.getTime() - now.getTime()) / 86_400_000);
  if (diffDays <= 0) return 'expirada';
  if (diffDays === 1) return 'en 1 día';
  return `en ${diffDays} días`;
}

function OrgRenameForm({ orgId, currentName }: { orgId: string; currentName: string }) {
  const [saveSuccess, setSaveSuccess] = useState(false);
  const updateOrgMutation = useUpdateOrganization(orgId);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isDirty },
  } = useForm<RenameFormValues>({
    resolver: zodResolver(UpdateOrganizationDto),
    defaultValues: { name: currentName },
  });

  const onSave = handleSubmit((values) => {
    setSaveSuccess(false);
    updateOrgMutation.mutate(values, {
      onSuccess: (data) => {
        setSaveSuccess(true);
        reset({ name: data.organization.name });
        setTimeout(() => setSaveSuccess(false), 2000);
      },
    });
  });

  return (
    <form onSubmit={onSave} className="space-y-4" noValidate>
      <div className="space-y-2">
        <Label htmlFor="org-name">Nombre</Label>
        <Input
          id="org-name"
          type="text"
          {...register('name')}
        />
        {errors.name ? (
          <p className="text-xs text-danger-600">{errors.name.message}</p>
        ) : null}
      </div>

      {updateOrgMutation.isError ? (
        <Alert variant="danger">
          <AlertDescription>
            {errorMessage(updateOrgMutation.error)}
          </AlertDescription>
        </Alert>
      ) : null}

      {saveSuccess ? (
        <Alert variant="success">
          <AlertDescription>Organización actualizada.</AlertDescription>
        </Alert>
      ) : null}

      <Button
        type="submit"
        disabled={!isDirty || updateOrgMutation.isPending}
      >
        {updateOrgMutation.isPending ? 'Guardando…' : 'Guardar'}
      </Button>
    </form>
  );
}

export function SettingsOrganizationPage() {
  const me = useCurrentUser();
  const orgId = me.data?.currentOrganizationId ?? '';
  const currentMembership = me.data?.memberships.find(
    (m) => m.organizationId === orgId,
  );
  const currentMembershipId = currentMembership?.id;
  const isOwner = currentMembership?.role === 'owner';

  const orgQuery = useOrganization(orgId);
  const membersQuery = useMembers(orgId);
  const invitationsQuery = usePendingInvitations(orgId);
  const updateRoleMutation = useUpdateMemberRole(orgId);
  const removeMemberMutation = useRemoveMember(orgId);
  const inviteMutation = useInviteMember(orgId);
  const revokeInvitationMutation = useRevokeInvitation(orgId);

  const transferOwnershipMutation = useTransferOwnership(orgId);

  const [inviteSuccess, setInviteSuccess] = useState(false);
  const [pendingRemove, setPendingRemove] = useState<MemberListItem | null>(null);
  const [pendingRevokeInvitation, setPendingRevokeInvitation] = useState<PendingInvitationListItem | null>(null);
  const [pendingTransfer, setPendingTransfer] = useState<MemberListItem | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    control,
    formState: { errors },
  } = useForm<InviteFormValues>({
    resolver: zodResolver(CreateInvitationDto),
    defaultValues: { role: 'member' },
  });

  if (!me.data) return null;

  const onInvite = handleSubmit((values) => {
    setInviteSuccess(false);
    inviteMutation.mutate(values, {
      onSuccess: () => {
        setInviteSuccess(true);
        reset({ email: '', role: 'member' });
      },
    });
  });

  const handleRoleChange = (membershipId: string, role: UpdateMemberRoleDto['role']) => {
    updateRoleMutation.mutate({ membershipId, role });
  };

  const handleRemove = () => {
    if (!pendingRemove) return;
    removeMemberMutation.mutate(pendingRemove.id);
  };

  const handleRevokeInvitation = () => {
    if (!pendingRevokeInvitation) return;
    revokeInvitationMutation.mutate(pendingRevokeInvitation.id, {
      onSuccess: () => setPendingRevokeInvitation(null),
    });
  };

  const handleTransferOwnership = () => {
    if (!pendingTransfer) return;
    transferOwnershipMutation.mutate({ membershipId: pendingTransfer.id }, {
      onSuccess: () => setPendingTransfer(null),
    });
  };

  const orgName = orgQuery.data?.organization.name ?? 'la organización';
  const isPersonal = orgQuery.data?.organization.isPersonal ?? true;
  const canEdit = isOwner && !isPersonal;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-neutral-900">Organización</h1>
        <p className="mt-1 text-sm text-neutral-500">
          Información y miembros de tu organización actual.
        </p>
      </div>

      {/* Confirm remove member dialog */}
      <ConfirmDialog
        open={pendingRemove !== null}
        onOpenChange={(open) => { if (!open) setPendingRemove(null); }}
        title="Remover miembro"
        description={
          pendingRemove
            ? `${pendingRemove.email} dejará de tener acceso a ${orgName}.`
            : ''
        }
        confirmLabel="Remover"
        variant="danger"
        onConfirm={handleRemove}
        isPending={removeMemberMutation.isPending}
      />

      {/* Confirm revoke invitation dialog */}
      <ConfirmDialog
        open={pendingRevokeInvitation !== null}
        onOpenChange={(open) => { if (!open) setPendingRevokeInvitation(null); }}
        title="Revocar invitación"
        description={
          pendingRevokeInvitation
            ? `La invitación a ${pendingRevokeInvitation.email} dejará de ser válida. El enlace enviado ya no funcionará.`
            : ''
        }
        confirmLabel="Revocar"
        variant="danger"
        onConfirm={handleRevokeInvitation}
        isPending={revokeInvitationMutation.isPending}
      />

      {/* Confirm transfer ownership dialog */}
      <ConfirmDialog
        open={pendingTransfer !== null}
        onOpenChange={(open) => { if (!open) setPendingTransfer(null); }}
        title="Transferir ownership"
        description={
          pendingTransfer
            ? `Transferirás el ownership de ${orgName} a ${pendingTransfer.email}. Tú pasarás a ser admin.`
            : ''
        }
        confirmLabel="Transferir"
        variant="danger"
        onConfirm={handleTransferOwnership}
        isPending={transferOwnershipMutation.isPending}
      />

      {/* Card 1: Tu organización */}
      <Card>
        <CardHeader>
          <CardTitle>Tu organización</CardTitle>
          <CardDescription>Detalles de la organización actual.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {orgQuery.isPending ? (
            <p className="text-sm text-neutral-500">Cargando…</p>
          ) : orgQuery.isError ? (
            <Alert variant="danger">
              <AlertDescription>{errorMessage(orgQuery.error)}</AlertDescription>
            </Alert>
          ) : orgQuery.data ? (
            <>
              {canEdit ? (
                <OrgRenameForm
                  orgId={orgId}
                  currentName={orgQuery.data.organization.name}
                />
              ) : (
                <dl className="space-y-2 text-sm">
                  <div>
                    <dt className="font-medium text-neutral-700">Nombre</dt>
                    <dd className="text-neutral-900">{orgQuery.data.organization.name}</dd>
                  </div>
                  <div>
                    <dt className="font-medium text-neutral-700">Slug</dt>
                    <dd className="font-mono text-neutral-900">{orgQuery.data.organization.slug}</dd>
                  </div>
                  <div>
                    <dt className="font-medium text-neutral-700">Tu rol</dt>
                    <dd className="text-neutral-900">{orgQuery.data.membership.role}</dd>
                  </div>
                </dl>
              )}
              {canEdit ? (
                <dl className="space-y-2 text-sm pt-2">
                  <div>
                    <dt className="font-medium text-neutral-700">Slug</dt>
                    <dd className="font-mono text-neutral-900">{orgQuery.data.organization.slug}</dd>
                  </div>
                  <div>
                    <dt className="font-medium text-neutral-700">Tu rol</dt>
                    <dd className="text-neutral-900">{orgQuery.data.membership.role}</dd>
                  </div>
                </dl>
              ) : null}
            </>
          ) : null}
        </CardContent>
      </Card>

      {/* Card 2: Miembros */}
      <Card>
        <CardHeader>
          <CardTitle>Miembros</CardTitle>
          <CardDescription>Administra los miembros de la organización.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {membersQuery.isPending ? (
            <p className="text-sm text-neutral-500">Cargando miembros…</p>
          ) : membersQuery.isError ? (
            <Alert variant="danger">
              <AlertDescription>{errorMessage(membersQuery.error)}</AlertDescription>
            </Alert>
          ) : membersQuery.data ? (
            <ul className="space-y-2">
              {membersQuery.data.members.map((m) => {
                const isCurrentUser = m.id === currentMembershipId;
                return (
                  <li
                    key={m.id}
                    className="flex items-center justify-between gap-4 rounded-md border border-neutral-200 p-3"
                  >
                    <div className="flex-1 text-sm">
                      <span className="font-medium text-neutral-900">{m.email}</span>
                      {m.name ? (
                        <span className="ml-2 text-xs text-neutral-500">{m.name}</span>
                      ) : null}
                      {isCurrentUser ? (
                        <span className="ml-2 rounded-full bg-brand-50 px-2 py-0.5 text-xs font-medium text-brand-700">
                          Tú
                        </span>
                      ) : null}
                    </div>
                    <Select
                      value={m.role}
                      onValueChange={(role) =>
                        handleRoleChange(m.id, role as UpdateMemberRoleDto['role'])
                      }
                      disabled={isCurrentUser || updateRoleMutation.isPending}
                    >
                      <SelectTrigger className="w-32">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {MembershipRoleSchema.options.map((role) => (
                          <SelectItem key={role} value={role}>
                            {role}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {!isCurrentUser && isOwner && !isPersonal && m.role !== 'owner' ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={transferOwnershipMutation.isPending}
                        onClick={() => setPendingTransfer(m)}
                        title="Transferir ownership"
                        aria-label={`Transferir ownership a ${m.email}`}
                      >
                        <ArrowRightLeft className="h-4 w-4" />
                      </Button>
                    ) : null}
                    {!isCurrentUser ? (
                      <Button
                        variant="danger"
                        size="sm"
                        disabled={removeMemberMutation.isPending}
                        onClick={() => setPendingRemove(m)}
                      >
                        Remover
                      </Button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          ) : null}

          {updateRoleMutation.isError ? (
            <Alert variant="danger">
              <AlertDescription>
                {errorMessage(updateRoleMutation.error)}
              </AlertDescription>
            </Alert>
          ) : null}

          {removeMemberMutation.isError ? (
            <Alert variant="danger">
              <AlertDescription>
                {errorMessage(removeMemberMutation.error)}
              </AlertDescription>
            </Alert>
          ) : null}

          {transferOwnershipMutation.isError ? (
            <Alert variant="danger">
              <AlertDescription>
                {errorMessage(transferOwnershipMutation.error)}
              </AlertDescription>
            </Alert>
          ) : null}
        </CardContent>
      </Card>

      {/* Card 3: Invitaciones pendientes */}
      {(currentMembership?.role === 'owner' || currentMembership?.role === 'admin') ? (
        <Card>
          <CardHeader>
            <CardTitle>Invitaciones pendientes</CardTitle>
            <CardDescription>
              Invitaciones enviadas que aún no han sido aceptadas.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {invitationsQuery.isPending ? (
              <p className="text-sm text-neutral-500">Cargando…</p>
            ) : invitationsQuery.isError ? (
              <Alert variant="danger">
                <AlertDescription>{errorMessage(invitationsQuery.error)}</AlertDescription>
              </Alert>
            ) : invitationsQuery.data?.invitations.length === 0 ? (
              <p className="text-sm text-neutral-500">No hay invitaciones pendientes.</p>
            ) : (
              <ul className="space-y-2">
                {invitationsQuery.data?.invitations.map((inv) => (
                  <li
                    key={inv.id}
                    className="flex items-center justify-between gap-4 rounded-md border border-neutral-200 p-3"
                  >
                    <div className="flex-1 text-sm">
                      <span className="font-medium text-neutral-900">{inv.email}</span>
                      <span className="ml-2 text-xs text-neutral-500">{inv.role}</span>
                      <span className="ml-2 text-xs text-neutral-400">
                        expira {formatRelativeDate(inv.expiresAt)}
                      </span>
                    </div>
                    <Button
                      variant="danger"
                      size="sm"
                      disabled={revokeInvitationMutation.isPending}
                      onClick={() => setPendingRevokeInvitation(inv)}
                    >
                      Revocar
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            {revokeInvitationMutation.isError ? (
              <Alert variant="danger" className="mt-3">
                <AlertDescription>
                  {errorMessage(revokeInvitationMutation.error)}
                </AlertDescription>
              </Alert>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {/* Card 4: Invitar miembro */}
      <Card>
        <CardHeader>
          <CardTitle>Invitar miembro</CardTitle>
          <CardDescription>
            Invita a alguien a unirse a tu organización por email.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={onInvite} className="space-y-4" noValidate>
            <div className="space-y-2">
              <Label htmlFor="invite-email">Email</Label>
              <Input
                id="invite-email"
                type="email"
                autoComplete="off"
                {...register('email')}
              />
              {errors.email ? (
                <p className="text-xs text-danger-600">{errors.email.message}</p>
              ) : null}
            </div>

            <div className="space-y-2">
              <Label htmlFor="invite-role">Rol</Label>
              <Controller
                name="role"
                control={control}
                render={({ field }) => (
                  <Select
                    value={field.value}
                    onValueChange={field.onChange}
                  >
                    <SelectTrigger id="invite-role">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {MembershipRoleSchema.options.map((role) => (
                        <SelectItem key={role} value={role}>
                          {role}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
              {errors.role ? (
                <p className="text-xs text-danger-600">{errors.role.message}</p>
              ) : null}
            </div>

            {inviteMutation.isError ? (
              <Alert variant="danger">
                <AlertDescription>
                  {errorMessage(inviteMutation.error)}
                </AlertDescription>
              </Alert>
            ) : null}

            {inviteSuccess ? (
              <Alert variant="success">
                <AlertDescription>Invitación enviada.</AlertDescription>
              </Alert>
            ) : null}

            <Button type="submit" disabled={inviteMutation.isPending}>
              {inviteMutation.isPending ? 'Enviando…' : 'Invitar'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
