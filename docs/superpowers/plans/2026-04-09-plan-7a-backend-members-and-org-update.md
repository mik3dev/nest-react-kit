# Plan 7a — Backend: Members with User Details + Update Organization

## Context

La UI de `/settings/organization` (entregada por planes 6d-2 y 6d-3) tiene dos carencias visibles que dependen del backend:

1. **Lista de miembros muestra `userId` crudo** (ULID de 26 chars) en vez de email/nombre. El use case `ListOrganizationMembers` retorna solo memberships sin expandir el user asociado.
2. **Card "Tu organización" es read-only.** No existe `PATCH /organizations/:id` en el backend — el owner no puede renombrar la organización.

Plan 7a ataca ambos en un solo ciclo: expande el use case de miembros para incluir detalles del usuario, agrega un use case nuevo `UpdateOrganization` con su ruta, y conecta la UI existente a las respuestas mejoradas.

**Por qué juntos:** ambos tocan `OrganizationsController`/`MembersController` y el `/settings/organization` frontend, tienen tests e2e compartidos, y el footprint de cada uno por separado es pequeño. Juntos suman ~1 día.

## Fuera de alcance

- Editar `slug` — el slug se mantiene inmutable por ahora (razones: SEO, URLs estables, evitar complejidad de redirect). Sólo `name` es editable.
- Listar invitaciones pendientes → Plan 7b
- `PATCH /me/email`, `DELETE /me` → Plan 7c
- Transferir ownership explícitamente → futuro

## Tareas (12, orden estricto)

### Backend — parte 1: ListOrganizationMembers con detalles

#### 1. Extender `ListOrganizationMembersOutput`

`packages/auth/src/use-cases/list-organization-members.ts`:

```ts
export interface MemberWithUser {
  membership: Membership;
  user: {
    id: Id;
    email: string;
    name: string;
    emailVerifiedAt: Timestamp | null;
  };
}

export interface ListOrganizationMembersOutput {
  members: MemberWithUser[];
}
```

- Agregar `users: UserRepository` a `ListOrganizationMembersRepos`.
- En `execute`: tras obtener `memberships`, hacer `Promise.all(memberships.map((m) => users.findById(m.userId)))`. Si algún user es `null` (race condition, data corrupta), **omitir** esa membership del output (fail-safe, log opcional).
- **Breaking change interno:** el campo `memberships: Membership[]` pasa a `members: MemberWithUser[]`. Los tests del use case y el controller actualizan la forma.

#### 2. Actualizar contract tests en `@repo/core/testing` si aplica

- Verificar que `@repo/core/testing` no exporte tests específicos de `ListOrganizationMembers` (es un use case, no un repo — probablemente no hay). Si hay, actualizarlos.
- Los contract tests de `MembershipRepository.listByOrganization` no cambian.

#### 3. Actualizar tests unitarios de `ListOrganizationMembers`

`packages/auth/tests/list-organization-members.test.ts` (si existe; si no, crear):

- Given: dos users + dos memberships en una org.
- When: `actorUserId` es uno de los miembros.
- Then: retorna `members` con `{ membership, user }` cada uno con `email`/`name` correctos.
- Edge case: si `users.findById` retorna `null` para uno de los userIds, ese miembro se omite del resultado.
- Edge case: actor no es miembro → `NotAMemberError`.

#### 4. Actualizar `MembersController.list` response shape

`apps/api/src/auth/controllers/members.controller.ts`:

```ts
return {
  members: members.map((m) => ({
    id: m.membership.id,
    userId: m.user.id,
    email: m.user.email,
    name: m.user.name,
    role: m.membership.role,
    createdAt: m.membership.createdAt,
    // organizationId se omite — ya está en la URL
  })),
};
```

- Nota: la response envelope cambia de `{ memberships: [...] }` a `{ members: [...] }`. Actualizar tests e2e del controller.

#### 5. Wire `users` repo al módulo en `apps/api/src/auth/auth.module.ts`

- Agregar el provider del `UserRepository` a la fábrica de `ListOrganizationMembers`. Ya debería estar disponible (se usa en login/register) — solo hay que pasarlo en `repos: { memberships, users }`.

### Backend — parte 2: UpdateOrganization

#### 6. DTO en `@repo/shared`

Crear `packages/shared/src/organizations/update-organization.dto.ts`:

```ts
import { z } from 'zod';

export const UpdateOrganizationDto = z.object({
  name: z.string().min(2).max(100).trim(),
});

export type UpdateOrganizationDto = z.infer<typeof UpdateOrganizationDto>;
```

Exportar desde `packages/shared/src/organizations/index.ts` y desde el barrel root del paquete.

#### 7. Use case `UpdateOrganization`

Crear `packages/auth/src/use-cases/update-organization.ts`:

```ts
export interface UpdateOrganizationInput {
  actorUserId: Id;
  organizationId: Id;
  name: string;
}

export interface UpdateOrganizationOutput {
  organization: Organization;
}

export class UpdateOrganization {
  constructor(
    private readonly repos: {
      organizations: OrganizationRepository;
      memberships: MembershipRepository;
    },
    private readonly _ports: Record<string, never>,
    private readonly _config: Record<string, never>,
  ) {}

  async execute(input: UpdateOrganizationInput): Promise<UpdateOrganizationOutput> {
    const actor = await this.repos.memberships.findByUserAndOrg(
      input.actorUserId,
      input.organizationId,
    );
    if (!actor) throw new NotAMemberError();
    if (actor.role !== 'owner') throw new InsufficientPermissionsError();

    const org = await this.repos.organizations.findById(input.organizationId);
    if (!org) throw new OrganizationNotFoundError();

    if (org.isPersonal) {
      throw new CannotModifyPersonalOrganizationError();
    }

    const updated = await this.repos.organizations.update(input.organizationId, {
      name: input.name,
    });
    return { organization: updated };
  }
}
```

- **Reglas:**
  - Solo owners pueden editar (los admins NO pueden renombrar la org — decisión del plan, puede relajarse luego).
  - Orgs `isPersonal: true` no son editables (el nombre refleja al usuario; cambiar el nombre de la personal org genera confusión con el flujo de rename de profile).
  - `slug` NO se toca.
  - Error específico `CannotModifyPersonalOrganizationError` — agregar a `@repo/core/errors.ts`.

#### 8. Tests unitarios de `UpdateOrganization`

`packages/auth/tests/update-organization.test.ts`:

- Owner renombra org no-personal → ok, retorna org actualizada.
- Admin intenta renombrar → `InsufficientPermissionsError`.
- Member intenta renombrar → `InsufficientPermissionsError`.
- No-miembro intenta renombrar → `NotAMemberError`.
- Owner intenta renombrar personal org → `CannotModifyPersonalOrganizationError`.
- Org inexistente → `OrganizationNotFoundError` (aunque en práctica el `findByUserAndOrg` fallaría antes).

#### 9. Ruta `PATCH /organizations/:id`

`apps/api/src/auth/controllers/organizations.controller.ts`:

```ts
@Patch(':id')
@HttpCode(200)
@RequireScope('organization:write')
async update(
  @CurrentPrincipal() principal: Principal | undefined,
  @Param('id') id: string,
  @Body(new ZodValidationPipe(UpdateOrganizationDto)) body: UpdateOrganizationDto,
) {
  const userId = requireUserId(principal);
  const { organization } = await this.updateOrganization.execute({
    actorUserId: userId,
    organizationId: id,
    name: body.name,
  });
  return {
    organization: {
      id: organization.id,
      name: organization.name,
      slug: organization.slug,
      isPersonal: organization.isPersonal,
    },
  };
}
```

- Inyectar `UpdateOrganization` en el constructor.
- Provider wiring en `auth.module.ts`.
- Tests e2e en `apps/api/tests/organizations.e2e.test.ts` (o el archivo existente) cubriendo: happy path owner, 403 admin, 403 not-member, 400 nombre corto, 422 personal org. Incluye manejo del mapper de errores de dominio → HTTP.

#### 10. Mapper de errores

Verificar que `CannotModifyPersonalOrganizationError` y `InsufficientPermissionsError` estén mapeados en el `DomainExceptionFilter` (o equivalente) a `422` y `403` respectivamente. Si `InsufficientPermissionsError` ya no está mapeado, usarlo; de lo contrario, añadir uno nuevo.

### Frontend — consumir los cambios

#### 11. Actualizar `apps/web/src/features/auth/api.ts`

```ts
export interface MemberListItem {
  id: string;
  userId: string;
  email: string;
  name: string;
  role: 'owner' | 'admin' | 'member';
  createdAt: string;
}

export interface MembersResponse { members: MemberListItem[] }

// Existing listMembers is fine — just update the parsing of the response
// from { memberships } to { members }

export async function updateOrganization(
  id: string,
  body: UpdateOrganizationDto,
): Promise<{ organization: OrganizationResponse['organization'] }> {
  return apiFetch(`/organizations/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(body),
  });
}
```

- Actualizar el tipo en `hooks.ts`: el query `useMembers` ahora retorna `MemberListItem[]`.
- Agregar hook:

```ts
export function useUpdateOrganization(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: UpdateOrganizationDto) => updateOrganization(orgId, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ORG_QUERY_KEY(orgId) });
      qc.invalidateQueries({ queryKey: ME_QUERY_KEY });
    },
  });
}
```

#### 12. Actualizar `settings-organization-page.tsx`

**(a) Lista de miembros** — renderizar `email` (primary) + `name` (secondary, neutral-500). Eliminar el `userId` ULID visible.

**(b) Card "Tu organización" editable** — si la org NO es `isPersonal` y el membership es `owner`:

- Form con `react-hook-form` + `zodResolver(UpdateOrganizationDto)`, campo único `name`, default value del `organization.name` actual.
- Botón "Guardar" con `disabled={!isDirty || isPending}`.
- `onSuccess`: `reset({ name: updated.organization.name })` para limpiar `dirty` state; opcional mostrar alert success inline que se auto-limpie en 2s.
- Manejo de errores: `invalid_organization_name`, `insufficient_permissions`, `cannot_modify_personal_organization` → mensajes legibles via `error-messages.ts`.

Si es personal org o no-owner: renderizar igual que antes (read-only, texto plano).

Actualizar `error-messages.ts` con los nuevos códigos.

**(c) Tests** — actualizar `apps/web/tests/org-and-keys.test.tsx`:

- Mock de `listMembers` retorna `{ members: [{ email: 'a@x', name: 'Alice', ... }, ...] }` en la forma nueva.
- Mock de `fetchOrganization` retorna `isPersonal: false` en los tests del edit flow, `isPersonal: true` en el test de read-only.
- Nuevo test: owner renombra org → botón guardar envía `updateOrganization` con `{ name: 'New Name' }`.
- Nuevo test: personal org renderiza read-only (no form).
- Nuevo test: admin renderiza read-only (no form).
- Tests existentes que asumían `memberships` en la response → actualizar a `members` con email/name.

## Verificación final

```bash
pnpm --filter @repo/shared test
pnpm --filter @repo/auth test
pnpm --filter @repo/api test
pnpm --filter @repo/web test
pnpm build && pnpm lint && pnpm test
```

Todo verde. Smoke manual:

1. `pnpm dev`, login como owner de una org no-personal
2. `/settings/organization` → verificar miembros con email/nombre
3. Renombrar la org → ver que el switcher del header también cambia (gracias a la invalidación de `ME_QUERY_KEY`)
4. Login como member/admin → el form no aparece, solo read-only
5. Login como personal-org owner (el user que acaba de registrarse) → read-only

## Archivos a crear / modificar

**Crear:**
- `packages/shared/src/organizations/update-organization.dto.ts`
- `packages/auth/src/use-cases/update-organization.ts`
- `packages/auth/tests/update-organization.test.ts`

**Modificar:**
- `packages/shared/src/organizations/index.ts` (export DTO)
- `packages/auth/src/use-cases/list-organization-members.ts` (MemberWithUser + users repo)
- `packages/auth/src/use-cases/index.ts` (export new use case)
- `packages/auth/tests/list-organization-members.test.ts` (new shape)
- `packages/core/src/errors.ts` (+ `CannotModifyPersonalOrganizationError`)
- `apps/api/src/auth/controllers/members.controller.ts` (new response shape)
- `apps/api/src/auth/controllers/organizations.controller.ts` (+ PATCH route)
- `apps/api/src/auth/auth.module.ts` (provider wiring)
- `apps/api/src/common/domain-exception.filter.ts` (error mapper)
- `apps/api/tests/organizations.e2e.test.ts` (or members.e2e) — new tests
- `apps/web/src/features/auth/api.ts` — MemberListItem, updateOrganization
- `apps/web/src/features/auth/hooks.ts` — updated useMembers, new useUpdateOrganization
- `apps/web/src/lib/error-messages.ts` — new codes
- `apps/web/src/routes/settings-organization-page.tsx` — editable form + member details
- `apps/web/tests/org-and-keys.test.tsx` — updated mocks + new tests

## Commits esperados (orden)

1. `feat(shared): add UpdateOrganizationDto`
2. `feat(core): add CannotModifyPersonalOrganizationError`
3. `feat(auth): list members with user details (email, name)`
4. `feat(auth): add UpdateOrganization use case`
5. `feat(api): expand members response with email and name`
6. `feat(api): add PATCH /organizations/:id route`
7. `feat(web): show member email and name in organization settings`
8. `feat(web): allow owners to rename non-personal organizations`
9. `test(web): update and extend organization page tests`

## Riesgos

- **Breaking response shape**: `{ memberships } → { members }` y la forma interna de cada item rompe cualquier consumidor externo del API. Como el único consumer es `@repo/web`, el riesgo es interno y controlado en este mismo plan.
- **N+1 implícito en ListMembers**: `Promise.all` con un `findById` por miembro. Para orgs con miles de miembros será lento. Aceptable por ahora (orgs típicas < 50 miembros); futuro: `UserRepository.findManyByIds(ids)` batch lookup.
- **Error message i18n**: los mensajes nuevos son en español, consistentes con el resto. No introducimos i18n en este plan.

## Plan siguiente

**Plan 7b — Listar y revocar invitaciones pendientes.**
