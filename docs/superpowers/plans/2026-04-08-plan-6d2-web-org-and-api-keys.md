# Plan 6d-2 — Web: Organization & API Keys Pages

## Context

Plan 6d-1 entregó las páginas protegidas básicas (Dashboard, `/settings/profile`, `/settings/security`) con sidebar. El backend ya expone los controllers de organizaciones, miembros, invitaciones y API keys — falta cablearlos en el frontend.

Plan 6d-2 añade:
- `/settings/organization` — nombre/slug de la org actual, lista de miembros, cambiar rol, remover miembro, invitar por email
- `/settings/api-keys` — listar keys, crear (mostrar `plainKey` UNA vez en un modal), revocar
- `OrganizationSwitcher` en el header del `AppLayout` — lista las orgs del usuario y cambia de org activa vía `POST /me/switch-organization`, invalidando `['me']`

No toca backend. Sigue los patrones establecidos en 6d-1.

## Endpoints a consumir (todos existentes)

| Método | Ruta | Scope | Uso |
|---|---|---|---|
| GET | `/organizations/:id` | `organization:read` | Detalle de la org actual |
| GET | `/organizations/:organizationId/members` | `members:read` | Lista miembros |
| PATCH | `/organizations/:organizationId/members/:membershipId` | `members:write` | Cambiar rol |
| DELETE | `/organizations/:organizationId/members/:membershipId` | `members:write` | Remover miembro |
| POST | `/organizations/:organizationId/invitations` | `members:invite` | Invitar (202) |
| GET | `/organizations/:organizationId/api-keys` | `api_keys:read` | Listar |
| POST | `/organizations/:organizationId/api-keys` | `api_keys:write` | Crear (retorna `plainKey`) |
| DELETE | `/organizations/:organizationId/api-keys/:keyId` | `api_keys:write` | Revocar |
| POST | `/me/switch-organization` | — | Cambiar org activa (ya tiene hook en 6d-1) |

DTOs ya exportados desde `@repo/shared`: `CreateInvitationDto`, `UpdateMemberRoleDto` (+ `MembershipRoleSchema`), `CreateApiKeyDto`.

## Tareas (8, orden estricto)

### 1. Extender `apps/web/src/features/auth/api.ts`

Agregar funciones y tipos:

```ts
export interface MembershipListItem {
  id: string;
  userId: string;
  organizationId: string;
  role: 'owner' | 'admin' | 'member';
  createdAt: string;
}
export interface MembersResponse { memberships: MembershipListItem[] }

export interface ApiKeyListItem {
  id: string;
  name: string;
  prefix: string;
  scopes: string[];
  ipAllowlist: string[];
  expiresAt: string | null;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}
export interface ApiKeysResponse { apiKeys: ApiKeyListItem[] }

export interface CreatedApiKey {
  apiKey: Omit<ApiKeyListItem, 'lastUsedAt' | 'revokedAt'>;
  plainKey: string;
}

// fetchOrganization(id) → { organization, membership }
// listMembers(orgId)
// updateMemberRole(orgId, membershipId, role)
// removeMember(orgId, membershipId)
// inviteMember(orgId, body: CreateInvitationDto)
// listApiKeys(orgId)
// createApiKey(orgId, body: CreateApiKeyDto) → CreatedApiKey
// revokeApiKey(orgId, keyId)
```

Usar `apiFetch` con method correcto. Respuestas con `ok: true` → return `{ ok: true }` como el resto.

### 2. Hooks en `apps/web/src/features/auth/hooks.ts`

Agregar keys y hooks:

```ts
export const ORG_QUERY_KEY = (id: string) => ['organization', id] as const;
export const MEMBERS_QUERY_KEY = (orgId: string) => ['organization', orgId, 'members'] as const;
export const API_KEYS_QUERY_KEY = (orgId: string) => ['organization', orgId, 'api-keys'] as const;

// useOrganization(id)             → useQuery
// useMembers(orgId)                → useQuery
// useUpdateMemberRole(orgId)       → useMutation, invalidate MEMBERS_QUERY_KEY
// useRemoveMember(orgId)           → useMutation, invalidate MEMBERS_QUERY_KEY
// useInviteMember(orgId)           → useMutation (no invalidation — invitation no toca lista)
// useApiKeys(orgId)                → useQuery
// useIssueApiKey(orgId)            → useMutation, invalidate API_KEYS_QUERY_KEY, returns CreatedApiKey
// useRevokeApiKey(orgId)           → useMutation, invalidate API_KEYS_QUERY_KEY
```

Las queries deben tener `enabled: orgId.length > 0`.

### 3. `OrganizationSwitcher` en `app-layout.tsx`

- En el header, junto al nombre del usuario, agregar un `<select>` controlado listando `me.data.organizations` (ya retornado por `/me`).
- `value = me.data.currentOrganizationId`, `onChange` llama a `useSwitchOrganization` (hook ya existe de 6d-1) y tras `onSuccess` invalida `ME_QUERY_KEY` + `MEMBERS_QUERY_KEY(newOrgId)` + `API_KEYS_QUERY_KEY(newOrgId)`.
- Si el usuario solo tiene una org, ocultar el switcher (no renderizar `<select>`).
- Primitivo minimal: usar `<select>` nativo con clases Tailwind — no crear componente shadcn `Select` todavía.

### 4. Crear `apps/web/src/routes/settings-organization-page.tsx`

Layout (3 Cards):

1. **Tu organización** — muestra `organization.name`, `organization.slug`, `membership.role`. Sólo lectura por ahora (editar nombre queda fuera de alcance — no hay endpoint `PATCH /organizations/:id`).
2. **Miembros** — tabla/lista simple con columnas: email (derivar de `userId` — por ahora muestra `userId`; TODO deferido), rol (select controlado con `MembershipRoleSchema` opciones), acciones (Remover). El usuario actual no puede remover ni cambiar su propio rol. Owners no pueden ser degradados si son el único owner (el backend ya valida — solo mostramos el error).
3. **Invitar miembro** — form con `email` + `role` (select). Submit con `zodResolver(CreateInvitationDto)`. Muestra success alert "Invitación enviada" (el backend responde 202). Reset form on success.

Usar `useCurrentUser` para obtener `currentOrganizationId`, luego `useOrganization(orgId)` y `useMembers(orgId)`.

### 5. Crear `apps/web/src/routes/settings-api-keys-page.tsx`

Layout (2 Cards):

1. **Crear API key** — form con `name` (required), `scopes` (por ahora `<textarea>` con scopes separados por coma, parseados a `string[]`), `ipAllowlist` (idem), `expiresAt` (input `date`, optional → `null`). Submit con `zodResolver(CreateApiKeyDto)`.
   - En `onSuccess`, guardar `plainKey` en state local y mostrar en un **modal inline** (no Dialog de radix por ahora — card destacada con fondo `bg-brand-50` + botón "Copiar" usando `navigator.clipboard.writeText` + botón "Entendido" que limpia el state).
   - Alert de advertencia: "Esta es la única vez que verás esta clave. Guárdala en un lugar seguro."
2. **Keys activas** — lista de `apiKeys` filtradas por `!k.revokedAt`. Cada fila: `name`, `prefix` (formato `prefix…` con monospace), `scopes` (badges), `createdAt`, `lastUsedAt` (o "Nunca"), botón "Revocar" (con `confirm()` nativo por ahora). Si está revocada, omitir del listado.

### 6. Wire rutas en `apps/web/src/routes/index.tsx`

Agregar a los children del `AppLayout`:
- `{ path: 'settings/organization', element: <SettingsOrganizationPage /> }`
- `{ path: 'settings/api-keys', element: <SettingsApiKeysPage /> }`

Y en el sidebar de `app-layout.tsx`, agregar bajo la sección "Settings" dos `SidebarLink` nuevos: "Organization" (icon `Building2`) y "API keys" (icon `KeyRound`).

### 7. Smoke tests en `apps/web/tests/org-and-keys.test.tsx`

Seguir el patrón de `protected-pages.test.tsx` (mismo renderAt con `createMemoryRouter`, `QueryClientProvider`, mocks de `authApi` con `vi.spyOn`). Tests (mínimo 6):

**SettingsOrganizationPage:**
- renderiza org name + rol actual
- lista los miembros (mock: 2 memberships)
- invita a un nuevo miembro → llama `inviteMember` con `{ email, role }` normalizado
- muestra error del backend cuando `removeMember` falla (ej. `ApiError(409, last_owner)`)

**SettingsApiKeysPage:**
- lista api keys (filtrando revocadas)
- crea una key → muestra el modal con `plainKey` y se puede cerrar
- revoca una key → llama `revokeApiKey(orgId, keyId)`

Importante: los tests mockean `useCurrentUser` retornando `{ user, currentOrganizationId: 'org1', organizations: [...] }` — reutilizar el helper `mockMe` que ya existe en `protected-pages.test.tsx` (o extraer a `apps/web/src/test/test-fixtures.ts` si crece).

### 8. Verificación final

```bash
pnpm --filter @repo/web lint
pnpm --filter @repo/web test
pnpm build
pnpm lint
pnpm test
```

Todo verde. Manual smoke (opcional):
1. Crear org extra vía backend (o desde dashboard si existiera form — queda para otro plan)
2. `/settings/organization` → ver miembro actual, invitar email de prueba, validar que llega al FileEmailSender
3. `/settings/api-keys` → crear una key, copiar el `plainKey`, revocar

## Fuera de alcance

- Editar nombre/slug de la organización (no hay endpoint)
- Crear nueva organización desde la UI (endpoint existe, pero deferido a Plan 6d-3)
- Resolver `userId → email` de miembros (necesita endpoint de lookup batch o expandir el DTO de members en backend — deferido)
- Componente `Dialog` de radix para el modal de `plainKey` (por ahora card inline)
- Selector shadcn `Select` estilizado para el switcher y roles (por ahora `<select>` nativo)
- UI para aceptar invitación (ya existe `/accept-invitation` desde Plan 6c)

## Archivos a crear / modificar

**Modificar:**
- `apps/web/src/features/auth/api.ts` — +8 funciones, +tipos
- `apps/web/src/features/auth/hooks.ts` — +7 hooks, +3 query keys
- `apps/web/src/routes/app-layout.tsx` — OrganizationSwitcher en header + 2 SidebarLinks
- `apps/web/src/routes/index.tsx` — 2 rutas nuevas

**Crear:**
- `apps/web/src/routes/settings-organization-page.tsx`
- `apps/web/src/routes/settings-api-keys-page.tsx`
- `apps/web/tests/org-and-keys.test.tsx`

## Commits esperados (orden)

1. `feat(web): add organization/members/api-keys API functions`
2. `feat(web): add hooks for organization, members and api keys`
3. `feat(web): add OrganizationSwitcher to app layout header`
4. `feat(web): add /settings/organization page`
5. `feat(web): add /settings/api-keys page with plain-key reveal`
6. `feat(web): wire org and api-keys routes + sidebar links`
7. `test(web): add smoke tests for org and api-keys pages`

## Plan siguiente (fuera de alcance)

- **Plan 6d-3** — crear nueva organización desde la UI, editar perfil de org (requiere endpoint backend nuevo), member email resolution, shadcn Dialog/Select estilizados, quizá migrar los `confirm()` nativos a un ConfirmDialog reusable.
