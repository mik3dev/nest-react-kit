# Plan 7b — Backend: List & Revoke Pending Invitations

## Context

Plan 6d-2 entregó el form "Invitar miembro" en `/settings/organization` — crea invitaciones exitosamente, pero el admin/owner no puede ver qué invitaciones están pendientes ni cancelarlas. Hoy existe solamente `POST /organizations/:id/invitations`.

Plan 7b completa el loop:

- **List pending invitations** — `GET /organizations/:id/invitations` retorna todas las invitaciones no consumidas y no expiradas.
- **Revoke pending invitation** — `DELETE /organizations/:id/invitations/:invitationId` marca la invitación como consumida (soft-revoke reutilizando el mismo mecanismo de `consume` del VerificationTokenRepository; alternativa: agregar `revokedAt`. Ver decisión más abajo).

Las invitaciones viven hoy en `verification_tokens` con `purpose='organization_invitation'`, no en una tabla/colección propia — así que este plan gira alrededor de extender `VerificationTokenRepository` con un par de queries específicas y crear dos nuevos use cases.

## Decisión: soft-revoke vs. delete vs. revokedAt dedicado

El repo hoy solo tiene `consume(id)` (marca `consumedAt`) y `deleteExpired()` (batch cleanup). Para revocar una invitación pendiente necesitamos diferenciar "fue usada por el invitado" vs "fue cancelada por el admin", idealmente.

**Opciones:**

1. **Reutilizar `consumedAt`** — simple, un campo menos. Pero perdemos la información de si fue aceptada o cancelada. Para el caso de uso actual (mostrar la lista pendiente), basta con filtrar `consumedAt === null`.
2. **Agregar `revokedAt` nullable** — más explícito, permite auditoría, pero requiere migración (Prisma + Mongoose) y actualizar contract tests.
3. **`metadata.revoked = true`** — pragmático, sin migración, trackeable.

**Elegido:** opción 2 (`revokedAt: Timestamp | null`). Motivo: (a) el boilerplate premia claridad sobre atajos, (b) la migración es chica (un campo), (c) los contract tests del repo ganan cobertura explícita, (d) habilita mostrar "Canceladas" en el futuro si se quiere.

El estado de una invitación es entonces:
- `pending` → `consumedAt === null && revokedAt === null && expiresAt > now`
- `expired` → `consumedAt === null && revokedAt === null && expiresAt <= now`
- `consumed` → `consumedAt !== null` (el invitado aceptó)
- `revoked` → `revokedAt !== null` (el admin canceló)

## Fuera de alcance

- Re-enviar invitación (resend email) — posible futuro
- Cambiar rol de una invitación pendiente — puede revocarse y re-crearse
- Notificar al invitado que su invitación fue revocada — no hay email de cancelación
- Listar invitaciones consumidas/revocadas/expiradas — solo pendientes

## Tareas (13, orden estricto)

### Backend — parte 1: extender VerificationToken con `revokedAt`

#### 1. Extender entidad y repo contract

`packages/core/src/entities/verification-token.ts`:

```ts
export interface VerificationToken {
  id: Id;
  purpose: VerificationPurpose;
  hashedToken: string;
  userId: Id | null;
  email: string | null;
  organizationId: Id | null;
  metadata: Record<string, unknown>;
  expiresAt: Timestamp;
  consumedAt: Timestamp | null;
  revokedAt: Timestamp | null;   // NEW
  createdAt: Timestamp;
}
```

`packages/core/src/repositories/verification-token-repository.ts`:

```ts
export interface VerificationTokenRepository {
  // ...existing...
  listPendingByOrganizationAndPurpose(
    organizationId: Id,
    purpose: VerificationPurpose,
    now: Timestamp,
  ): Promise<VerificationToken[]>;
  revoke(id: Id, revokedAt: Timestamp): Promise<void>;
}
```

`listPendingByOrganizationAndPurpose` filtra: `organizationId === X && purpose === Y && consumedAt === null && revokedAt === null && expiresAt > now`. Ordenado por `createdAt` descendiente.

#### 2. Actualizar contract tests en `@repo/core/testing`

- Verificar que exista `packages/core/src/testing/verification-token-repository.contract.ts` (si no, encontrar el archivo real). Si existe, agregar casos para `listPendingByOrganizationAndPurpose` (7 casos mínimo: vacío, un resultado, filtra consumidas, filtra revocadas, filtra expiradas, filtra otro org, filtra otro purpose) y para `revoke`.
- Los contract tests son consumidos por ambos drivers (Prisma y Mongoose), así que se ejecutan dos veces en CI.

#### 3. Implementar en `@repo/db-prisma`

- Agregar `revokedAt` al modelo `VerificationToken` en `schema.prisma` (DateTime?).
- Migración: `pnpm --filter @repo/db-prisma exec prisma migrate dev --name add_revoked_at_to_verification_tokens`. Si el flujo usa `prisma db push` en dev (como `scripts/dev-setup.sh`), también ejecutar push.
- Implementar `listPendingByOrganizationAndPurpose` y `revoke` en `prisma-verification-token.repository.ts`.
- Cobertura del contract test.

#### 4. Implementar en `@repo/db-mongoose`

- Agregar `revokedAt: { type: Date, default: null }` al schema.
- Implementar los dos métodos nuevos en el mongoose repo.
- Cobertura del contract test.

### Backend — parte 2: use cases

#### 5. Use case `ListPendingInvitations`

Crear `packages/auth/src/use-cases/list-pending-invitations.ts`:

```ts
export interface PendingInvitation {
  id: Id;
  email: string;
  role: Role;
  inviterUserId: Id;
  expiresAt: Timestamp;
  createdAt: Timestamp;
}

export interface ListPendingInvitationsInput {
  actorUserId: Id;
  organizationId: Id;
}

export interface ListPendingInvitationsOutput {
  invitations: PendingInvitation[];
}

export class ListPendingInvitations {
  constructor(
    private readonly repos: {
      memberships: MembershipRepository;
      verificationTokens: VerificationTokenRepository;
    },
    private readonly ports: { clock: Clock },
    private readonly _config: Record<string, never>,
  ) {}

  async execute(input: ListPendingInvitationsInput): Promise<ListPendingInvitationsOutput> {
    const actor = await this.repos.memberships.findByUserAndOrg(
      input.actorUserId,
      input.organizationId,
    );
    if (!actor) throw new NotAMemberError();
    if (actor.role !== 'owner' && actor.role !== 'admin') {
      throw new InsufficientPermissionsError();
    }

    const tokens = await this.repos.verificationTokens.listPendingByOrganizationAndPurpose(
      input.organizationId,
      'organization_invitation',
      this.ports.clock.now(),
    );

    const invitations: PendingInvitation[] = tokens
      .filter((t) => t.email !== null)
      .map((t) => {
        const meta = t.metadata as { role?: Role; inviterUserId?: Id };
        return {
          id: t.id,
          email: t.email as string,
          role: meta.role ?? 'member',
          inviterUserId: meta.inviterUserId ?? '',
          expiresAt: t.expiresAt,
          createdAt: t.createdAt,
        };
      });

    return { invitations };
  }
}
```

Tests unitarios (`packages/auth/tests/use-cases/list-pending-invitations.test.ts`):
- Owner/admin ve invitaciones pendientes con email/rol del metadata.
- Member → `InsufficientPermissionsError`.
- No miembro → `NotAMemberError`.
- Tokens con `email === null` se omiten (defensa).

#### 6. Use case `RevokeInvitation`

Crear `packages/auth/src/use-cases/revoke-invitation.ts`:

```ts
export interface RevokeInvitationInput {
  actorUserId: Id;
  organizationId: Id;
  invitationId: Id;
}

export class RevokeInvitation {
  constructor(
    private readonly repos: {
      memberships: MembershipRepository;
      verificationTokens: VerificationTokenRepository;
    },
    private readonly ports: { clock: Clock },
    private readonly _config: Record<string, never>,
  ) {}

  async execute(input: RevokeInvitationInput): Promise<void> {
    const actor = await this.repos.memberships.findByUserAndOrg(
      input.actorUserId,
      input.organizationId,
    );
    if (!actor) throw new NotAMemberError();
    if (actor.role !== 'owner' && actor.role !== 'admin') {
      throw new InsufficientPermissionsError();
    }

    const token = await this.repos.verificationTokens.findById(input.invitationId);
    if (!token || token.purpose !== 'organization_invitation') {
      throw new InvitationNotFoundError();
    }
    if (token.organizationId !== input.organizationId) {
      throw new InvitationNotFoundError(); // scope leak guard
    }
    if (token.consumedAt !== null) {
      throw new InvitationAlreadyConsumedError();
    }
    if (token.revokedAt !== null) {
      return; // idempotent
    }

    await this.repos.verificationTokens.revoke(input.invitationId, this.ports.clock.now());
  }
}
```

Tests unitarios (5 casos):
- Owner revoca ok.
- Revoke es idempotente (segunda llamada no tira).
- Token ya consumido → `InvitationAlreadyConsumedError`.
- Token de otra org → `InvitationNotFoundError` (scope leak).
- Member → `InsufficientPermissionsError`.

#### 7. Nuevos errores de dominio

`packages/core/src/errors.ts`:

```ts
export class InvitationNotFoundError extends DomainError { ... }
export class InvitationAlreadyConsumedError extends DomainError { ... }
```

### Backend — parte 3: rutas y wiring

#### 8. `InvitationsController` — agregar GET y DELETE

`apps/api/src/auth/controllers/invitations.controller.ts`:

```ts
@Get()
@RequireScope('members:invite')
async list(
  @CurrentPrincipal() principal: Principal | undefined,
  @Param('organizationId') organizationId: string,
) {
  const userId = requireUserId(principal);
  const { invitations } = await this.listPending.execute({
    actorUserId: userId,
    organizationId,
  });
  return {
    invitations: invitations.map((i) => ({
      id: i.id,
      email: i.email,
      role: i.role,
      inviterUserId: i.inviterUserId,
      expiresAt: i.expiresAt,
      createdAt: i.createdAt,
    })),
  };
}

@Delete(':invitationId')
@HttpCode(200)
@RequireScope('members:invite')
async revoke(
  @CurrentPrincipal() principal: Principal | undefined,
  @Param('organizationId') organizationId: string,
  @Param('invitationId') invitationId: string,
) {
  const userId = requireUserId(principal);
  await this.revokeInvitation.execute({
    actorUserId: userId,
    organizationId,
    invitationId,
  });
  return { ok: true as const };
}
```

- Inyectar los dos nuevos use cases.
- `RequireScope` reutiliza `members:invite` (el mismo que el POST) — el que puede invitar puede listar y revocar.

#### 9. Wire providers + mapper de errores

- `apps/api/src/auth/use-case-providers/invitation.providers.ts` — añadir factories para los dos use cases nuevos.
- `apps/api/src/auth/filters/domain-error.filter.ts` — mapear `InvitationNotFoundError → 404`, `InvitationAlreadyConsumedError → 410 gone`.

#### 10. Tests e2e en `apps/api/tests/controllers/invitations-controller.test.ts`

(O el archivo existente; verificar.) Casos:
- Owner crea invitación, luego la lista → la ve.
- Owner revoca invitación → el GET ya no la incluye.
- Admin puede listar y revocar.
- Member (sin `members:invite` scope) → 403.
- Revocar ID inexistente → 404.
- Revocar invitación de otra org → 404 (scope leak guard).
- Revocar invitación ya consumida → 410.
- Revocar dos veces → segunda devuelve 200 (idempotente).

### Frontend — consumir los endpoints

#### 11. `apps/web/src/features/auth/api.ts`

```ts
export interface PendingInvitationListItem {
  id: string;
  email: string;
  role: 'owner' | 'admin' | 'member';
  inviterUserId: string;
  expiresAt: string;
  createdAt: string;
}

export interface PendingInvitationsResponse {
  invitations: PendingInvitationListItem[];
}

export async function listPendingInvitations(orgId: string): Promise<PendingInvitationsResponse>
export async function revokeInvitation(orgId: string, invitationId: string): Promise<{ ok: true }>
```

`hooks.ts`:

```ts
export const INVITATIONS_QUERY_KEY = (orgId: string) =>
  ['organization', orgId, 'invitations'] as const;

export function usePendingInvitations(orgId: string) { /* useQuery */ }
export function useRevokeInvitation(orgId: string) { /* useMutation, invalidate INVITATIONS_QUERY_KEY */ }
```

Además, el `useInviteMember` existente debe invalidar `INVITATIONS_QUERY_KEY(orgId)` en `onSuccess` — antes no invalidaba nada (no había cache de invitaciones) pero ahora sí.

#### 12. UI en `settings-organization-page.tsx`

Agregar una nueva Card **entre** "Miembros" e "Invitar miembro" (para que el flujo de lectura sea: org info → miembros actuales → invitaciones pendientes → invitar nuevo):

**Card "Invitaciones pendientes"** — lista con columnas: email, rol, expira (formato relativo "en 6 días"), acción "Revocar" (abre `ConfirmDialog` con `variant="danger"`, descripción `"La invitación a {email} dejará de ser válida. El enlace enviado ya no funcionará."`).

- Si no hay invitaciones pendientes: empty state "No hay invitaciones pendientes."
- Mostrar spinner mientras `usePendingInvitations` carga.
- Solo visible si el membership del actor es `owner` o `admin` (mismo criterio que "Invitar miembro").

#### 13. Tests en `apps/web/tests/org-and-keys.test.tsx`

Agregar casos:
- Lista invitaciones pendientes (mock retorna 2 items) — se renderizan con email + rol.
- Empty state cuando la lista viene vacía.
- Revocar abre el ConfirmDialog, confirmar llama `revokeInvitation` con `(orgId, invitationId)` y tras success la lista se refresca.
- Crear invitación vía el form existente → verifica que ahora `INVITATIONS_QUERY_KEY` se invalida (spy sobre `QueryClient.invalidateQueries` o verifica que la list query se refetcha).

## Verificación final

```bash
pnpm --filter @repo/core test           # contract tests nuevos
pnpm --filter @repo/db-prisma test      # prisma repo
pnpm --filter @repo/db-mongoose test    # mongoose repo
pnpm --filter @repo/auth test
pnpm --filter @repo/api test
pnpm --filter @repo/web test
pnpm build && pnpm lint && pnpm test
```

Smoke manual:
1. `pnpm dev`, login como owner
2. `/settings/organization` → crear invitación a `test@x.com`
3. Ver que aparece en la Card "Invitaciones pendientes"
4. Revocar → dialog confirma → desaparece
5. Crear otra, consumirla vía `/accept-invitation?token=...` → desaparece de pendientes

## Archivos a crear / modificar

**Crear:**
- `packages/auth/src/use-cases/list-pending-invitations.ts`
- `packages/auth/src/use-cases/revoke-invitation.ts`
- `packages/auth/tests/use-cases/list-pending-invitations.test.ts`
- `packages/auth/tests/use-cases/revoke-invitation.test.ts`

**Modificar:**
- `packages/core/src/entities/verification-token.ts` (+ `revokedAt`)
- `packages/core/src/repositories/verification-token-repository.ts` (+ 2 métodos)
- `packages/core/src/errors.ts` (+ 2 errores)
- `packages/core/src/testing/*verification-token*.contract.ts` (nuevos casos)
- `packages/db-prisma/prisma/schema.prisma` + migration + repo impl + tests
- `packages/db-mongoose/src/models/*verification-token*.ts` + repo impl + tests
- `packages/auth/src/use-cases/index.ts`
- `apps/api/src/auth/controllers/invitations.controller.ts`
- `apps/api/src/auth/use-case-providers/invitation.providers.ts`
- `apps/api/src/auth/filters/domain-error.filter.ts`
- `apps/api/tests/controllers/invitations-controller.test.ts`
- `apps/web/src/features/auth/api.ts`
- `apps/web/src/features/auth/hooks.ts`
- `apps/web/src/lib/error-messages.ts` (nuevos códigos)
- `apps/web/src/routes/settings-organization-page.tsx`
- `apps/web/tests/org-and-keys.test.tsx`

## Commits esperados (orden)

1. `feat(core): add revokedAt to VerificationToken + repo methods for listing/revoking`
2. `feat(db-prisma): implement revokedAt and pending invitation queries`
3. `feat(db-mongoose): implement revokedAt and pending invitation queries`
4. `feat(core): add InvitationNotFoundError and InvitationAlreadyConsumedError`
5. `feat(auth): add ListPendingInvitations use case`
6. `feat(auth): add RevokeInvitation use case`
7. `feat(api): add GET and DELETE routes for organization invitations`
8. `feat(web): add API and hooks for pending invitations`
9. `feat(web): add pending invitations card to organization settings`
10. `test(web): add tests for pending invitations list and revoke`

## Riesgos

- **Migración Prisma**: `revokedAt` es un campo nullable nuevo. En SQLite (dev) la migración es trivial; en Postgres/MySQL también. No hay backfill necesario (default `null`).
- **Mongoose schema update** sin migration formal: los docs existentes tendrán `revokedAt === undefined` que para el filter `revokedAt === null` debe mapearse. Asegurarse de usar `{ $in: [null, undefined] }` o `{ $ne: <date> }` en la query mongoose.
- **Scope de permisos**: se reutiliza `members:invite`. Si en el futuro se quiere separar "invitar" de "revocar", hay que agregar scopes distintos.
- **Idempotencia del delete**: llamar `DELETE` dos veces devuelve 200 ambas veces. Algunos clientes esperarían 404 en la segunda — aceptamos la semántica "idempotente" por ser más amigable.

## Plan siguiente

**Plan 7c** — `PATCH /me/email` con re-verificación + `DELETE /me` (eliminar cuenta).
