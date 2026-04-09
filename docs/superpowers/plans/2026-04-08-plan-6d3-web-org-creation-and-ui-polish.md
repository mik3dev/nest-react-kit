# Plan 6d-3 — Web: Org Creation & UI Polish

## Context

Plans 6d-1 y 6d-2 cubrieron las páginas protegidas del boilerplate. Plan 6d-3 cierra el frontend con los pendientes que NO requieren cambios en backend:

1. **Crear nueva organización desde la UI** — el endpoint `POST /organizations` ya existe y es consumible con `organization:write`. Falta flujo en la UI.
2. **`ConfirmDialog` reusable** — reemplaza los `window.confirm()` nativos actuales en `/settings/api-keys` (revocar) y `/settings/organization` (remover miembro) con un modal consistente y accesible.
3. **Primitivos shadcn `Dialog` y `Select`** — instalación manual siguiendo el patrón de los primitivos ya copiados (`button`, `card`, `input`, `label`, `alert`). Se usan para (a) el modal del `plainKey` en `/settings/api-keys`, (b) el `ConfirmDialog`, (c) el modal de "crear organización", y (d) el `OrganizationSwitcher` en el header (reemplaza el `<select>` nativo de 6d-2) + el selector de rol en la lista de miembros.

**Fuera de alcance (deferido a un plan futuro de backend):**
- Editar nombre/slug de la organización (requiere `PATCH /organizations/:id` nuevo)
- Resolver `userId → email` en miembros (requiere expandir DTO backend o endpoint de lookup batch)

## Dependencias nuevas

Ya instaladas desde 6d-1: `@radix-ui/react-label`, `@radix-ui/react-slot`. Plan 6d-3 añade:

```
@radix-ui/react-dialog
@radix-ui/react-select
```

Ambos son primitivos headless, siguiendo el estilo shadcn/ui (copy-paste en `apps/web/src/components/ui/`).

## Tareas (7, orden estricto)

### 1. Instalar primitivos y agregar `dialog.tsx` + `select.tsx`

- `pnpm --filter @repo/web add @radix-ui/react-dialog @radix-ui/react-select`
- Crear `apps/web/src/components/ui/dialog.tsx` — wrapper sobre `@radix-ui/react-dialog` con `Dialog`, `DialogTrigger`, `DialogContent`, `DialogHeader`, `DialogTitle`, `DialogDescription`, `DialogFooter`, `DialogClose`. Estilos Tailwind siguiendo el look de los Cards existentes (`rounded-lg border border-neutral-200 bg-white shadow-lg`), overlay con `bg-neutral-900/40`, animaciones `data-[state=open]:animate-in fade-in-0`.
- Crear `apps/web/src/components/ui/select.tsx` — wrapper sobre `@radix-ui/react-select` con `Select`, `SelectTrigger`, `SelectContent`, `SelectItem`, `SelectValue`. Estilos consistentes con `Input` (`h-10 rounded-md border border-neutral-300 bg-white px-3 text-sm`).
- Smoke test opcional: renderizar un `Dialog` y un `Select` en un test minimal para validar que radix + jsdom juegan bien.

### 2. `ConfirmDialog` reusable

Crear `apps/web/src/components/common/confirm-dialog.tsx`:

```ts
interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel?: string;         // default: "Confirmar"
  cancelLabel?: string;          // default: "Cancelar"
  variant?: 'default' | 'danger'; // styles confirm button
  onConfirm: () => void | Promise<void>;
  isPending?: boolean;
}
```

- Usa el primitivo `Dialog` de la tarea 1.
- Botón confirm con `variant="danger"` cuando `variant === 'danger'`.
- Cierra automáticamente tras `onConfirm` exitoso (el consumer maneja errors; el dialog solo cierra si no lanzó).

### 3. Migrar `window.confirm()` → `ConfirmDialog`

- `apps/web/src/routes/settings-api-keys-page.tsx` — "Revocar key" ahora abre el dialog con `variant="danger"`, description `"La key '{name}' dejará de funcionar inmediatamente. Esta acción no se puede deshacer."`
- `apps/web/src/routes/settings-organization-page.tsx` — "Remover miembro" usa `ConfirmDialog` con `variant="danger"`, description `"{userId} dejará de tener acceso a {orgName}."`
- State local: `const [pendingRevoke, setPendingRevoke] = useState<ApiKeyListItem | null>(null)` (y análogo para `pendingRemove`).
- Actualizar tests existentes en `protected-pages.test.tsx` y `org-and-keys.test.tsx` — los tests que antes asumían `window.confirm` (si los hay) ahora simulan el click en el confirm del dialog. Usar `getByRole('alertdialog')` y `getByRole('button', { name: /revocar/i })` dentro del dialog.

### 4. Modal de `plainKey` → `Dialog`

- `settings-api-keys-page.tsx`: reemplazar la card inline del `plainKey` por un `<Dialog open={!!plainKey}>` con:
  - Título: "Guarda tu nueva API key"
  - Descripción: alert de advertencia sobre ver la key solo una vez
  - Body: input readonly con la key en `font-mono`, botón "Copiar" con `navigator.clipboard.writeText`
  - Footer: botón "Entendido" que limpia `plainKey` a `null`
- Actualizar los tests afectados (el dialog ahora es un `role="dialog"`, no una card con heading).

### 5. `CreateOrganizationDialog` + botón en dashboard

- Crear `apps/web/src/components/organizations/create-organization-dialog.tsx`:
  - Controlled `open`/`onOpenChange`
  - Form con `react-hook-form` + `zodResolver(CreateOrganizationDto)` (ya existe en `@repo/shared`)
  - Un solo campo: `name` (min 2, max 100 — validado por el DTO)
  - Submit con `useCreateOrganization` (nuevo hook, ver tarea 6)
  - `onSuccess`: mostrar breve toast inline "Organización creada" y cerrar el dialog tras ~800ms + invalidar `ME_QUERY_KEY` (el backend retorna la nueva org; el usuario aparece como owner automáticamente por el use case)
  - Manejo de errores con `errorMessage(error)` y `<Alert variant="danger">`
- Botón "Nueva organización" en `dashboard-page.tsx`, en la card de "Organizaciones", a la derecha del título. Abre el dialog.

### 6. Hook `useCreateOrganization` + función `createOrganization` en api.ts

- `apps/web/src/features/auth/api.ts`:
  ```ts
  export interface CreatedOrganization {
    organization: { id: string; name: string; slug: string; isPersonal: boolean };
    membership: { id: string; role: 'owner' | 'admin' | 'member' };
  }
  export async function createOrganization(body: CreateOrganizationDto): Promise<CreatedOrganization>
  ```
  usando `POST /organizations`.
- `apps/web/src/features/auth/hooks.ts`:
  ```ts
  export function useCreateOrganization() {
    const qc = useQueryClient();
    return useMutation({
      mutationFn: createOrganization,
      onSuccess: () => qc.invalidateQueries({ queryKey: ME_QUERY_KEY }),
    });
  }
  ```

### 7. Reemplazar selectores nativos con shadcn `Select`

- `app-layout.tsx` OrganizationSwitcher: reemplazar `<select>` con el primitivo `Select`. Mantener la lógica de ocultar cuando hay una sola org. Actualizar tests que interactúan con el switcher — radix `Select` no usa el evento `change` nativo; los tests deben hacer click en el trigger y luego en el `SelectItem` (usar `userEvent.click`).
- `settings-organization-page.tsx` role selector (en la lista de miembros): reemplazar `<select>` con `Select`. Mantener opciones `owner` / `admin` / `member` desde `MembershipRoleSchema.options`.
- Verificar que el `enabled` state y los disabled rows siguen funcionando (no cambiar rol del usuario actual, no degradar al único owner — el backend valida).

## Verificación final

```bash
pnpm --filter @repo/web lint
pnpm --filter @repo/web test
pnpm build
pnpm lint
pnpm test
```

Todo verde. Smoke manual:
1. `pnpm dev`, login
2. Dashboard → click "Nueva organización" → crear "Test Org 2" → aparece en el switcher + en la card
3. `/settings/api-keys` → crear key → dialog muestra plainKey, copiar, cerrar → revocar key → dialog de confirmación → ok
4. `/settings/organization` → cambiar rol con Select → remover miembro (si hay otro) → dialog de confirmación

## Archivos a crear / modificar

**Crear:**
- `apps/web/src/components/ui/dialog.tsx`
- `apps/web/src/components/ui/select.tsx`
- `apps/web/src/components/common/confirm-dialog.tsx`
- `apps/web/src/components/organizations/create-organization-dialog.tsx`

**Modificar:**
- `apps/web/package.json` — +2 deps
- `apps/web/src/features/auth/api.ts` — +`createOrganization` + tipo
- `apps/web/src/features/auth/hooks.ts` — +`useCreateOrganization`
- `apps/web/src/routes/app-layout.tsx` — Switcher con shadcn `Select`
- `apps/web/src/routes/dashboard-page.tsx` — botón + dialog de crear org
- `apps/web/src/routes/settings-api-keys-page.tsx` — plainKey Dialog + ConfirmDialog para revocar
- `apps/web/src/routes/settings-organization-page.tsx` — role `Select` + ConfirmDialog para remover
- `apps/web/tests/protected-pages.test.tsx` — ajustes si el switcher cambia comportamiento
- `apps/web/tests/org-and-keys.test.tsx` — ajustes para dialogs (revocar, plainKey, remover, role select)
- `apps/web/tests/app.smoke.test.tsx` — ajuste si aplica

## Commits esperados (orden)

1. `feat(web): add shadcn Dialog and Select primitives`
2. `feat(web): add reusable ConfirmDialog component`
3. `refactor(web): replace native confirm() with ConfirmDialog in api-keys and org pages`
4. `refactor(web): use Dialog for api key plain-key reveal`
5. `feat(web): add createOrganization api function and hook`
6. `feat(web): add CreateOrganizationDialog and dashboard entry point`
7. `refactor(web): replace native selects with shadcn Select in switcher and member roles`

## Plan siguiente (fuera de alcance)

- **Backend: `PATCH /organizations/:id`** — editar nombre/slug (requiere nuevo use case + route + tests)
- **Backend: expandir `ListOrganizationMembers`** para incluir email/name de cada user, o endpoint `GET /users/lookup?ids=...`
- Toast system global (en vez de alerts inline tras success)
- Dark mode
- Paginación en lista de miembros y api keys cuando crezca
