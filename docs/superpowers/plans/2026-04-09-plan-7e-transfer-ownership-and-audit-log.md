# Plan 7e — Transfer Ownership + Audit Log

## Context

Con el `UnitOfWork` real entregado en Plan 7d, ahora podemos implementar operaciones multi-write atómicas con confianza. Este plan entrega dos features:

1. **Transfer Organization Ownership** — promueve a un miembro a `owner` y degrada al actor a `admin` en una transacción atómica. Desbloquea el caso de delete-account cuando eres el único owner de una org no-personal: primero transferís, luego eliminás tu cuenta.

2. **Audit Log** — tabla/colección `audit_events` donde se registran acciones sensibles de forma append-only. Cada evento se escribe dentro de la misma UoW que la acción, garantizando que no queden eventos sin acción ni acciones sin evento.

## Decisiones clave

### Transfer Ownership: use case dedicado vs. reutilizar UpdateMemberRole

**Elegido: use case dedicado `TransferOrganizationOwnership`.**

`UpdateMemberRole` ya permite promover a alguien a `owner` Y degradar al anterior, pero como dos llamadas separadas. El problema: entre la promoción y la degradación, hay un momento donde hay dos owners (riesgo de ventana) o el actor intenta degradarse primero y falla por `CannotRemoveLastOwnerError`. El use case dedicado:

1. Verifica que el actor es owner.
2. Verifica que el target es miembro de la org y NO es owner ya.
3. En una sola `uow.run`: promueve al target a `owner`, degrada al actor a `admin`.
4. No permite transferir ownership de personal orgs.

**Ruta:** `POST /organizations/:id/transfer-ownership` con body `{ membershipId: string }`.

### Audit Log: diseño

**Entity:**

```ts
interface AuditEvent {
  id: Id;
  action: AuditAction;             // enum string
  actorType: 'user' | 'api_key' | 'system';
  actorId: Id;                      // userId o apiKeyId
  organizationId: Id | null;        // contexto de org (null si es acción personal)
  targetType: string | null;        // 'user', 'membership', 'organization', 'api_key', 'invitation'
  targetId: Id | null;
  metadata: Record<string, unknown>; // detalles específicos de la acción
  ip: string | null;                // IP del request (si disponible)
  createdAt: Timestamp;
}
```

**Actions a registrar (primera iteración — extensible luego):**

| Action | Cuando | Actor |
|---|---|---|
| `member.role_changed` | UpdateMemberRole | user |
| `member.removed` | RemoveMember | user |
| `member.invited` | InviteToOrganization | user |
| `invitation.revoked` | RevokeInvitation | user |
| `organization.ownership_transferred` | TransferOrganizationOwnership | user |
| `organization.updated` | UpdateOrganization (rename) | user |
| `api_key.created` | IssueApiKey | user |
| `api_key.revoked` | RevokeApiKey | user |
| `account.email_changed` | ConfirmEmailChange | user |
| `account.password_changed` | ChangePassword | user |
| `account.deleted` | DeleteAccount | user |

No logueamos login/logout/register/verify-email en esta primera iteración (son de alto volumen y bajo valor de auditoría comparadas con cambios de estado organizacional).

**Repository:**

```ts
interface AuditEventRepository {
  create(data: Omit<AuditEvent, 'id' | 'createdAt'>): Promise<AuditEvent>;
  listByOrganization(orgId: Id, opts?: { limit?: number; offset?: number }): Promise<AuditEvent[]>;
  listByActor(actorId: Id, opts?: { limit?: number; offset?: number }): Promise<AuditEvent[]>;
}
```

Solo create + list. No update, no delete. Append-only.

**Integración con use cases:**

Opción A (elegida): **cada use case recibe `AuditEventRepository` en sus repos y escribe el evento dentro del mismo `uow.run`**. Es explícito, testeable, sin magia.

Opción B (descartada): middleware/interceptor que inspecciona la acción después. Requiere introspección compleja, pierde el contexto de qué cambió, y queda fuera del UoW.

**Endpoint de lectura:**

`GET /organizations/:id/audit-log` — scope `organization:read`, solo owners + admins. Retorna paginado (limit/offset). El frontend NO se implementa en este plan (queda para un futuro plan de settings avanzados). El endpoint queda disponible para llamadas directas o curl.

### Almacenamiento

- **Prisma:** nueva tabla `audit_events` en schema.prisma. Columnas mapeadas 1:1 con la entity.
- **Mongoose:** nueva colección `audit_events`. Schema con indexes en `(organizationId, createdAt)` y `(actorId, createdAt)`.
- **In-memory:** array simple filtrable.

### Qué NO hacemos

- Frontend para el audit log (Plan futuro)
- Audit de login/logout/register (alto volumen)
- Retención / TTL automático
- Exportación / streaming
- Audit events para acciones de API key auth (solo user auth por ahora)

## Tareas (14, orden estricto)

### Parte 1: Transfer Ownership

#### 1. Use case `TransferOrganizationOwnership`

`packages/auth/src/use-cases/transfer-organization-ownership.ts`:

```ts
export interface TransferOrganizationOwnershipInput {
  actorUserId: Id;
  organizationId: Id;
  targetMembershipId: Id;
}

export class TransferOrganizationOwnership {
  constructor(
    private readonly repos: {
      memberships: MembershipRepository;
      organizations: OrganizationRepository;
    },
    private readonly _ports: Record<string, never>,
    private readonly config: { uow: UnitOfWork },
  ) {}

  async execute(input: TransferOrganizationOwnershipInput): Promise<void> {
    await this.config.uow.run(async () => {
      const actor = await this.repos.memberships.findByUserAndOrg(
        input.actorUserId,
        input.organizationId,
      );
      if (!actor || actor.role !== 'owner') throw new InsufficientPermissionsError();

      const org = await this.repos.organizations.findById(input.organizationId);
      if (!org) throw new OrganizationNotFoundError();
      if (org.isPersonal) throw new CannotModifyPersonalOrganizationError();

      const target = await this.repos.memberships.findById(input.targetMembershipId);
      if (!target || target.organizationId !== input.organizationId) {
        throw new NotAMemberError();
      }
      if (target.role === 'owner') {
        throw new AlreadyOwnerError();
      }

      await this.repos.memberships.updateRole(target.id, 'owner');
      await this.repos.memberships.updateRole(actor.id, 'admin');
    });
  }
}
```

Nuevo error: `AlreadyOwnerError` → 422.

#### 2. Tests unitarios `TransferOrganizationOwnership`

`packages/auth/tests/use-cases/transfer-organization-ownership.test.ts`:

- Owner transfiere a admin → admin se vuelve owner, actor se vuelve admin.
- Owner transfiere a member → member se vuelve owner, actor se vuelve admin.
- No-owner intenta → `InsufficientPermissionsError`.
- Target es owner ya → `AlreadyOwnerError`.
- Personal org → `CannotModifyPersonalOrganizationError`.
- Target no es miembro → `NotAMemberError`.
- Org no existe → `OrganizationNotFoundError`.

#### 3. DTO + ruta `POST /organizations/:id/transfer-ownership`

`packages/shared/src/organizations/transfer-ownership.dto.ts`:

```ts
export const TransferOwnershipDto = z.object({
  membershipId: z.string().min(1),
});
```

`apps/api/src/auth/controllers/organizations.controller.ts`:

```ts
@Post(':id/transfer-ownership')
@HttpCode(200)
@RequireScope('organization:write')
async transferOwnership(...) { ... }
```

Wire provider. Mapper: `AlreadyOwnerError → 422`.

#### 4. Tests e2e transfer

`apps/api/tests/controllers/organizations-controller.test.ts`:
- Happy path: owner transfers, roles swap.
- 403: non-owner.
- 422: target already owner.
- 422: personal org.
- 404: target not member.

### Parte 2: Audit Log Entity + Repo

#### 5. Entity + repo interface + type

`packages/core/src/entities/audit-event.ts`:

```ts
export type AuditAction =
  | 'member.role_changed'
  | 'member.removed'
  | 'member.invited'
  | 'invitation.revoked'
  | 'organization.ownership_transferred'
  | 'organization.updated'
  | 'api_key.created'
  | 'api_key.revoked'
  | 'account.email_changed'
  | 'account.password_changed'
  | 'account.deleted';

export interface AuditEvent {
  id: Id;
  action: AuditAction;
  actorType: 'user' | 'api_key' | 'system';
  actorId: Id;
  organizationId: Id | null;
  targetType: string | null;
  targetId: Id | null;
  metadata: Record<string, unknown>;
  ip: string | null;
  createdAt: Timestamp;
}
```

`packages/core/src/repositories/audit-event-repository.ts`:

```ts
export interface AuditEventRepository {
  create(data: Omit<AuditEvent, 'id' | 'createdAt'>): Promise<AuditEvent>;
  listByOrganization(orgId: Id, opts?: { limit?: number; offset?: number }): Promise<AuditEvent[]>;
  listByActor(actorId: Id, opts?: { limit?: number; offset?: number }): Promise<AuditEvent[]>;
}
```

Export from barrels.

#### 6. In-memory implementation

`packages/auth/tests/doubles/in-memory-audit-event-repository.ts`.

Simple array-backed. Used by all use-case unit tests.

#### 7. Prisma implementation

- Add `AuditEvent` model to `schema.prisma`. `@@index([organizationId, createdAt])`, `@@index([actorId, createdAt])`.
- `prisma generate`.
- `packages/db-prisma/src/repositories/prisma-audit-event-repository.ts` + mapper.
- Contract test: create + listByOrganization + listByActor.

#### 8. Mongoose implementation

- Schema in `packages/db-mongoose/src/schemas/audit-event.schema.ts` with indexes.
- `packages/db-mongoose/src/repositories/mongoose-audit-event-repository.ts` + mapper.
- Contract test.

### Parte 3: Integrar audit log en use cases

#### 9. Agregar `auditEvents: AuditEventRepository` a los use cases que deben loguearse

Use cases a modificar (todos agregan `auditEvents` a sus repos y escriben un `create` dentro del `uow.run` existente o justo después de la acción si no hay UoW):

1. `UpdateMemberRole` — `member.role_changed` con metadata `{ membershipId, oldRole, newRole }`
2. `RemoveMember` — `member.removed` con metadata `{ membershipId, removedUserId }`
3. `InviteToOrganization` — `member.invited` con metadata `{ email, role }`
4. `RevokeInvitation` — `invitation.revoked` con metadata `{ invitationId, email }`
5. `TransferOrganizationOwnership` — `organization.ownership_transferred` con metadata `{ fromMembershipId, toMembershipId }`
6. `UpdateOrganization` — `organization.updated` con metadata `{ oldName, newName }`
7. `IssueApiKey` — `api_key.created` con metadata `{ apiKeyId, name, scopes }`
8. `RevokeApiKey` — `api_key.revoked` con metadata `{ apiKeyId }`
9. `ConfirmEmailChange` — `account.email_changed` con metadata `{ oldEmail, newEmail }`
10. `ChangePassword` — `account.password_changed` (no metadata sensible)
11. `DeleteAccount` — `account.deleted` con metadata `{ email }` — this one is tricky: the event should be created BEFORE the user is deleted, within the same UoW

**Patrón: `actorType = 'user'`, `actorId = userId` del actor. `organizationId` cuando hay contexto de org. `targetType`/`targetId` cuando hay un target específico.**

Los tests unitarios de cada use case deben verificar que `auditEvents.create` fue llamado con la action y metadata correctos.

#### 10. Wire audit repo en `apps/api`

- Crear provider para `AuditEventRepository` en los modules de Prisma/Mongoose infra.
- Pasarlo a cada use-case provider que lo necesite.
- Las fábricas en `use-case-providers/*.ts` reciben el repo y lo pasan en `repos: { ..., auditEvents }`.

### Parte 4: Endpoint de lectura

#### 11. Use case `ListAuditLog`

`packages/auth/src/use-cases/list-audit-log.ts`:

```ts
export class ListAuditLog {
  constructor(
    private readonly repos: {
      memberships: MembershipRepository;
      auditEvents: AuditEventRepository;
    },
    ...
  ) {}

  async execute(input: { actorUserId: Id; organizationId: Id; limit?: number; offset?: number }) {
    const actor = await this.repos.memberships.findByUserAndOrg(input.actorUserId, input.organizationId);
    if (!actor) throw new NotAMemberError();
    if (actor.role !== 'owner' && actor.role !== 'admin') throw new InsufficientPermissionsError();
    
    return this.repos.auditEvents.listByOrganization(input.organizationId, {
      limit: input.limit ?? 50,
      offset: input.offset ?? 0,
    });
  }
}
```

#### 12. Ruta `GET /organizations/:id/audit-log`

`apps/api/src/auth/controllers/organizations.controller.ts`:

```ts
@Get(':id/audit-log')
@RequireScope('organization:read')
async auditLog(
  @CurrentPrincipal() principal,
  @Param('id') id: string,
  @Query('limit') limit?: string,
  @Query('offset') offset?: string,
) { ... }
```

Tests e2e:
- Owner/admin puede leer.
- Member → 403.
- Events aparecen en orden cronológico descendente.
- Paginación funciona (limit + offset).

### Parte 5: Verificación

#### 13. Frontend — botón "Transferir ownership" en `/settings/organization`

Alcance mínimo para conectar el use case:

- `apps/web/src/features/auth/api.ts` — `transferOwnership(orgId, body)`
- `apps/web/src/features/auth/hooks.ts` — `useTransferOwnership(orgId)` que invalida `MEMBERS_QUERY_KEY` + `ME_QUERY_KEY`
- `settings-organization-page.tsx` — en la lista de miembros, si el user actual es `owner` y el target NO es owner, agregar un botón "Transferir" (icono `ArrowRightLeft` de lucide). Click abre `ConfirmDialog` variant="danger" con descripción "Transferirás el ownership de {orgName} a {memberEmail}. Tú pasarás a ser admin."
- Test: click transferir → llama `transferOwnership` con `{ membershipId }`.

**NO implementamos la vista de audit log en frontend** — eso queda fuera de alcance.

#### 14. Verificación final

```bash
pnpm build && pnpm lint && pnpm test
```

Todo verde. Smoke manual:
1. Login como owner de org no-personal con 2 miembros.
2. `/settings/organization` → ver botón "Transferir" junto a un miembro.
3. Click → confirmar → roles se intercambian.
4. `curl GET /organizations/:id/audit-log` → ver evento `organization.ownership_transferred`.
5. Intentar delete-account ahora (ya no sos owner) → success.

## Archivos a crear / modificar

**Crear:**
- `packages/core/src/entities/audit-event.ts`
- `packages/core/src/repositories/audit-event-repository.ts`
- `packages/auth/src/use-cases/transfer-organization-ownership.ts`
- `packages/auth/src/use-cases/list-audit-log.ts`
- `packages/auth/tests/use-cases/transfer-organization-ownership.test.ts`
- `packages/auth/tests/use-cases/list-audit-log.test.ts`
- `packages/auth/tests/doubles/in-memory-audit-event-repository.ts`
- `packages/shared/src/organizations/transfer-ownership.dto.ts`
- `packages/db-prisma/src/repositories/prisma-audit-event-repository.ts`
- `packages/db-prisma/src/mappers/audit-event-mapper.ts`
- `packages/db-mongoose/src/repositories/mongoose-audit-event-repository.ts`
- `packages/db-mongoose/src/schemas/audit-event.schema.ts`
- `packages/db-mongoose/src/mappers/audit-event-mapper.ts`

**Modificar:**
- `packages/core/src/entities/index.ts` (export)
- `packages/core/src/repositories/index.ts` (export)
- `packages/core/src/errors.ts` (+ `AlreadyOwnerError`)
- `packages/auth/src/use-cases/index.ts` (exports)
- Use cases: `UpdateMemberRole`, `RemoveMember`, `InviteToOrganization`, `RevokeInvitation`, `UpdateOrganization`, `IssueApiKey`, `RevokeApiKey`, `ConfirmEmailChange`, `ChangePassword`, `DeleteAccount` — agregar `auditEvents` a repos + `create` call
- `apps/api/src/auth/controllers/organizations.controller.ts` (+ transfer + audit-log routes)
- `apps/api/src/auth/use-case-providers/*.ts` (wire audit repo + transfer use case)
- `apps/api/src/auth/filters/domain-error.filter.ts` (+ AlreadyOwnerError → 422)
- `apps/api/src/database/prisma-infra.module.ts` (audit repo provider)
- `apps/api/src/database/mongoose-infra.module.ts` (audit repo provider)
- `apps/api/src/auth/auth.module.ts` (imports)
- `packages/db-prisma/prisma/schema.prisma` (AuditEvent model)
- `packages/db-prisma/src/index.ts`, `packages/db-mongoose/src/index.ts` (exports)
- `apps/web/src/features/auth/api.ts` (+ transferOwnership)
- `apps/web/src/features/auth/hooks.ts` (+ useTransferOwnership)
- `apps/web/src/routes/settings-organization-page.tsx` (transfer button)
- `apps/web/tests/org-and-keys.test.tsx` (transfer test)

## Commits esperados (orden)

1. `feat(core): add AlreadyOwnerError`
2. `feat(auth): add TransferOrganizationOwnership use case`
3. `feat(shared): add TransferOwnershipDto`
4. `feat(api): add POST /organizations/:id/transfer-ownership route`
5. `feat(core): add AuditEvent entity and AuditEventRepository interface`
6. `feat(auth): add InMemoryAuditEventRepository`
7. `feat(db-prisma): add AuditEvent model and PrismaAuditEventRepository`
8. `feat(db-mongoose): add AuditEvent schema and MongooseAuditEventRepository`
9. `feat(auth): integrate audit logging into existing use cases`
10. `feat(auth): add ListAuditLog use case`
11. `feat(api): wire audit repo and add GET /organizations/:id/audit-log`
12. `feat(web): add transfer ownership button to organization settings`
13. `test(web): add transfer ownership test`

## Riesgos

- **11 use cases to touch for audit**: cada uno es un cambio pequeño (agregar repo dep + 1 create call), pero el riesgo de olvido es real. Tarea 9 debe hacer una checklist explícita.
- **Audit event en DeleteAccount**: el evento se crea ANTES del delete del user pero dentro del mismo UoW. Si el delete falla, el evento se rollbackea también. Correcto.
- **Volumen en producción**: sin retención/TTL. Aceptable para un boilerplate. El consumer final debería agregar cleanup jobs.
- **Pruebas de integración**: los contract tests del audit repo validan CRUD, pero la integración "use case escribe evento en la misma tx" se valida indirectamente vía los tests e2e existentes (que ahora verifican que la ruta funciona) + los unit tests del use case (que verifican que `auditEvents.create` se llama).

## Plan siguiente

Con 7e cerrado, el boilerplate está feature-complete para auth/org/user management. Pendientes opcionales:
- **CI/CD** — GitHub Actions, Docker
- **Playwright E2E** — tests automatizados en browser
- **Pivot al dominio real** — P2P / Binance API
