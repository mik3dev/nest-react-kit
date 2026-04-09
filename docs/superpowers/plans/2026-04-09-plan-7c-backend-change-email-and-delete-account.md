# Plan 7c — Backend: Change Email & Delete Account

## Context

Dos pendientes visibles en `/settings/profile` y `/settings/security`:

1. **Cambiar email del usuario** — hoy `PATCH /me` solo permite cambiar `name`. No hay flujo para cambiar el email.
2. **Eliminar cuenta** — no existe `DELETE /me`. Falta la capacidad de un usuario de borrar su propia cuenta (GDPR / derecho al olvido).

Ambos comparten tema ("acciones sensibles sobre el propio user") y requieren re-confirmación con password. Los juntamos en un solo plan.

## Decisiones clave

### Cambio de email — flujo con confirmación

**Opción elegida:** email de confirmación enviado al **nuevo** address con un token de un solo uso. Cuando el usuario hace click:
- El email del User se actualiza.
- `emailVerifiedAt` se re-setea al momento del consume (el nuevo email ahora está verificado).
- Las sesiones existentes NO se invalidan (el usuario ya probó posesión del password al iniciar el flujo; el email cambió, no el password).

**Alternativa descartada:** actualizar inmediatamente y enviar un email "informativo" al viejo address. Más simple pero permite secuestrar una cuenta si se obtiene acceso temporal — el atacante cambia el email y el dueño real nunca lo recupera. El flujo con confirmación previene eso.

**Reglas:**
- El request a `PATCH /me/email` requiere el password actual en el body (re-confirm).
- Si el nuevo email ya está en uso por otro user → error `email_already_in_use`.
- Se crea un `VerificationToken` con `purpose='email_change'` (nuevo) con `metadata: { newEmail }`.
- El token expira en 1 hora (más corto que verification normal).
- Solo puede haber un token pendiente por user a la vez — al crear uno nuevo se eliminan los pendientes con `deletePendingByUserAndPurpose`.
- El endpoint responde `202 Accepted` — no cambia el email aún.
- `POST /auth/confirm-email-change` (con token) consume y aplica el cambio.

**Purpose nuevo:** `email_change` se agrega a `VerificationPurpose`.

### Delete account — soft-delete vs hard-delete

**Opción elegida:** **hard-delete** con cascada. Motivos:
- GDPR exige borrado efectivo del PII.
- El boilerplate es simple — añadir soft-delete ahora implica filtrar en todos los queries del repo por `deletedAt === null`, es mucha cirugía.
- Si en el futuro se quiere audit trail, se puede introducir soft-delete por feature flag.

**Cascada a borrar (en este orden):**
1. API keys emitidas por el user (o por su personal org)
2. Sessions del user
3. Verification tokens del user
4. Memberships del user
5. Personal organization (solo si es la única con `isPersonal: true` del user y el user es su único miembro — debería ser siempre true por construcción)
6. **Organizaciones donde el user es el único owner** — se BLOQUEA el delete con error `cannot_delete_account_last_owner` listando las orgs afectadas. El user debe transferir ownership o eliminar esas orgs primero.
7. El user record mismo

**Reglas:**
- Requiere password actual en el body (re-confirm).
- `DELETE /me` con `{ currentPassword: string }`.
- Tras éxito, limpia cookies (`access_token`, `refresh_token`, `csrf_token`) igual que logout.
- Respuesta `200 { ok: true }`.

### Transferencia de ownership: fuera de alcance

No escribimos `TransferOrganizationOwnership` en este plan. El workaround para un usuario con orgs que bloquean el delete: invitar a otro usuario, promoverlo a owner, luego el original se elimina manualmente de la org (o la app sugiere "eliminar la organización primero"). Futuro: Plan 7d.

## Fuera de alcance

- Transferencia explícita de ownership
- Notificación por email al old address tras cambio exitoso (nice-to-have, podría añadirse después)
- Cooldown / rate limit específico para change-email (usa el throttler global)
- Exportación de datos del user (GDPR data portability)
- Soft-delete

## Tareas (14, orden estricto)

### Backend — parte 1: VerificationPurpose `email_change`

#### 1. Extender enum y el schema de ambos drivers

- `packages/core/src/entities/verification-token.ts`: agregar `'email_change'` a `VerificationPurpose`.
- `packages/db-prisma/prisma/schema.prisma`: si `purpose` es `String` ya acepta; si es enum, extenderlo. Regenerar client con `prisma generate`.
- `packages/db-mongoose/src/schemas/verification-token.schema.ts`: agregar al `enum` del field.
- Contract tests: no cambian (son genéricos sobre el tipo).

### Backend — parte 2: cambio de email

#### 2. DTOs en `@repo/shared`

`packages/shared/src/auth/change-email.dto.ts`:

```ts
import { z } from 'zod';

export const RequestEmailChangeDto = z.object({
  newEmail: z.string().email().transform((v) => v.toLowerCase().trim()),
  currentPassword: z.string().min(1),
});
export type RequestEmailChangeDto = z.infer<typeof RequestEmailChangeDto>;

export const ConfirmEmailChangeDto = z.object({
  token: z.string().min(1),
});
export type ConfirmEmailChangeDto = z.infer<typeof ConfirmEmailChangeDto>;
```

Exportar desde barrels. Mantener alias `EmailVerificationConfirmDto` si el patrón es reusar.

#### 3. Use case `RequestEmailChange`

`packages/auth/src/use-cases/request-email-change.ts`:

```ts
export interface RequestEmailChangeInput {
  userId: Id;
  newEmail: string;
  currentPassword: string;
}

export class RequestEmailChange {
  constructor(
    private readonly repos: {
      users: UserRepository;
      verificationTokens: VerificationTokenRepository;
    },
    private readonly ports: {
      hasher: PasswordHasher;
      tokens: TokenGenerator;
      clock: Clock;
      emailSender: EmailSender;
    },
    private readonly config: { appName: string; appUrl: string; ttlMinutes: number },
  ) {}

  async execute(input: RequestEmailChangeInput): Promise<void> {
    const user = await this.repos.users.findById(input.userId);
    if (!user) throw new UserNotFoundError();
    if (!user.hashedPassword) throw new InvalidCredentialsError();

    const ok = await this.ports.hasher.verify(input.currentPassword, user.hashedPassword);
    if (!ok) throw new InvalidCredentialsError();

    const newEmail = input.newEmail.toLowerCase().trim();
    if (newEmail === user.email) {
      throw new SameEmailError();
    }

    const existing = await this.repos.users.findByEmail(newEmail);
    if (existing) {
      throw new EmailAlreadyInUseError();
    }

    // Drop any pending email_change tokens for this user
    await this.repos.verificationTokens.deletePendingByUserAndPurpose(user.id, 'email_change');

    const { plain, hashed } = this.ports.tokens.generate(32);
    const expiresAt = new Date(
      this.ports.clock.now().getTime() + this.config.ttlMinutes * 60_000,
    );
    await this.repos.verificationTokens.create({
      purpose: 'email_change',
      hashedToken: hashed,
      userId: user.id,
      email: newEmail,            // target email
      organizationId: null,
      metadata: { oldEmail: user.email },
      expiresAt,
    });

    const link = `${this.config.appUrl}/confirm-email-change?token=${plain}`;
    await this.ports.emailSender.send({
      to: newEmail,
      subject: `Confirm your new email for ${this.config.appName}`,
      // template or plain body — follow existing email senders' style
      text: `...link: ${link} (expires in ${this.config.ttlMinutes} minutes)`,
    });
  }
}
```

Nuevos errores (en `@repo/core/errors.ts`):
- `SameEmailError` → 422
- `EmailAlreadyInUseError` → 409

Tests unitarios (7 casos): ok, user not found, password vacío, password incorrecto, same email, email en uso, reemplaza pending previo (verifica que `deletePendingByUserAndPurpose` se llamó).

#### 4. Use case `ConfirmEmailChange`

`packages/auth/src/use-cases/confirm-email-change.ts`:

```ts
export interface ConfirmEmailChangeInput {
  token: string; // plain
}

export class ConfirmEmailChange {
  constructor(
    private readonly repos: {
      users: UserRepository;
      verificationTokens: VerificationTokenRepository;
    },
    private readonly ports: { tokens: TokenGenerator; clock: Clock },
    private readonly _config: Record<string, never>,
  ) {}

  async execute(input: ConfirmEmailChangeInput): Promise<{ userId: Id; newEmail: string }> {
    const hashed = this.ports.tokens.hash(input.token);
    const record = await this.repos.verificationTokens.findByHashedToken(hashed);
    if (!record || record.purpose !== 'email_change') {
      throw new TokenNotFoundError();
    }
    if (record.consumedAt !== null) throw new TokenAlreadyConsumedError();
    if (record.revokedAt !== null) throw new TokenRevokedError();
    if (record.expiresAt.getTime() <= this.ports.clock.now().getTime()) {
      throw new TokenExpiredError();
    }
    if (!record.userId || !record.email) throw new TokenNotFoundError();

    // Double-check that the new email is still free (race: someone else signed up meanwhile)
    const collision = await this.repos.users.findByEmail(record.email);
    if (collision && collision.id !== record.userId) {
      throw new EmailAlreadyInUseError();
    }

    await this.repos.users.update(record.userId, {
      email: record.email,
      emailVerifiedAt: this.ports.clock.now(),
    });
    await this.repos.verificationTokens.consume(record.id);

    return { userId: record.userId, newEmail: record.email };
  }
}
```

Tests unitarios (7 casos): ok, token not found, already consumed, revoked, expired, email collision en el consume, token purpose wrong.

Los errores `TokenNotFoundError`, `TokenExpiredError`, `TokenAlreadyConsumedError`, `TokenRevokedError` ya existen (los usan verify-email y magic-link). Reutilizar.

#### 5. Rutas en `MeController` y `AuthController`

`MeController`:

```ts
@Post('email/change-request')
@HttpCode(202)
async requestEmailChange(
  @CurrentPrincipal() principal: Principal | undefined,
  @Body(new ZodValidationPipe(RequestEmailChangeDto)) body: RequestEmailChangeDto,
) {
  const userId = requireUserId(principal);
  await this.requestEmailChangeUseCase.execute({
    userId,
    newEmail: body.newEmail,
    currentPassword: body.currentPassword,
  });
  return { ok: true as const };
}
```

`AuthController` (confirmar NO requiere autenticación — el token es la prueba):

```ts
@Post('email/confirm-change')
@Public()     // o el decorator que desactive AnyAuthGuard
@HttpCode(200)
async confirmEmailChange(
  @Body(new ZodValidationPipe(ConfirmEmailChangeDto)) body: ConfirmEmailChangeDto,
) {
  await this.confirmEmailChangeUseCase.execute({ token: body.token });
  return { ok: true as const };
}
```

Si no hay `@Public()`, usar el patrón existente de rutas públicas (revisar cómo está marcada `/auth/login` u otras públicas) — posiblemente via metadata en `AnyAuthGuard`.

Mapper de errores: agregar `SameEmailError → 422`, `EmailAlreadyInUseError → 409`.

Wire providers en `apps/api/src/auth/use-case-providers/auth.providers.ts` o el archivo correspondiente.

#### 6. Tests e2e de email-change en `apps/api/tests/controllers/me-controller.test.ts` y `auth-controller.test.ts`

- POST `/me/email/change-request` happy path → 202, email capturado por `FileEmailSender` contiene el link
- Password incorrecto → 401
- Same email → 422
- Email colisión → 409
- Sin sesión → 401
- POST `/auth/email/confirm-change` con token válido → 200, user email actualizado en DB
- Token expirado/revocado/consumed → 410
- Token inválido → 404

### Backend — parte 3: delete account

#### 7. DTO

`packages/shared/src/auth/delete-account.dto.ts`:

```ts
export const DeleteAccountDto = z.object({
  currentPassword: z.string().min(1),
});
export type DeleteAccountDto = z.infer<typeof DeleteAccountDto>;
```

#### 8. Use case `DeleteAccount`

`packages/auth/src/use-cases/delete-account.ts`:

```ts
export interface DeleteAccountInput {
  userId: Id;
  currentPassword: string;
}

export class DeleteAccount {
  constructor(
    private readonly repos: {
      users: UserRepository;
      memberships: MembershipRepository;
      organizations: OrganizationRepository;
      sessions: SessionRepository;
      verificationTokens: VerificationTokenRepository;
      apiKeys: ApiKeyRepository;
    },
    private readonly ports: { hasher: PasswordHasher },
    private readonly _config: Record<string, never>,
  ) {}

  async execute(input: DeleteAccountInput): Promise<void> {
    const user = await this.repos.users.findById(input.userId);
    if (!user) throw new UserNotFoundError();
    if (!user.hashedPassword) throw new InvalidCredentialsError();
    const ok = await this.ports.hasher.verify(input.currentPassword, user.hashedPassword);
    if (!ok) throw new InvalidCredentialsError();

    // Collect memberships
    const memberships = await this.repos.memberships.listByUser(user.id);

    // Check for orgs where user is sole owner and the org is NOT personal
    const blockers: { organizationId: Id; organizationName: string }[] = [];
    for (const m of memberships) {
      if (m.role !== 'owner') continue;
      const org = await this.repos.organizations.findById(m.organizationId);
      if (!org || org.isPersonal) continue;
      const members = await this.repos.memberships.listByOrganization(m.organizationId);
      const otherOwners = members.filter((x) => x.role === 'owner' && x.userId !== user.id);
      if (otherOwners.length === 0) {
        blockers.push({ organizationId: org.id, organizationName: org.name });
      }
    }
    if (blockers.length > 0) {
      throw new CannotDeleteAccountLastOwnerError(blockers);
    }

    // Cascade
    await this.repos.apiKeys.deleteByCreator(user.id);          // may need new repo method (see below)
    await this.repos.sessions.deleteAllForUser(user.id);
    await this.repos.verificationTokens.deleteAllForUser(user.id); // may need new repo method
    // Delete personal org (the one with isPersonal: true) if any
    for (const m of memberships) {
      const org = await this.repos.organizations.findById(m.organizationId);
      if (!org) continue;
      if (org.isPersonal) {
        await this.repos.memberships.delete(m.id);
        await this.repos.organizations.delete(org.id);
      } else {
        // Non-personal, not sole owner — just leave
        await this.repos.memberships.delete(m.id);
      }
    }
    await this.repos.users.delete(user.id);
  }
}
```

**Repo additions needed (tarea 9):**
- `UserRepository.delete(id)` — puede que ya exista; si no, agregar.
- `ApiKeyRepository.deleteByCreator(userId)` o equivalente. Si el ApiKey entity no tiene `createdBy`, usar `deleteByOrganization` de la personal org del user. Revisar.
- `VerificationTokenRepository.deleteAllForUser(userId)` — nuevo método en el contract.
- `MembershipRepository.delete(id)` y `MembershipRepository.listByUser(userId)` — revisar si existen.
- `OrganizationRepository.delete(id)` ya existe (visto en `organization-repository.ts`).

Nuevo error: `CannotDeleteAccountLastOwnerError` que lleva en el `details` la lista de orgs bloqueadoras (usar el mismo patrón de payload estructurado que usan otros errores con metadata).

#### 9. Extender repositorios con los métodos faltantes

- `VerificationTokenRepository.deleteAllForUser(userId)` — contract tests + impls Prisma + Mongoose.
- `MembershipRepository.listByUser(userId)` y `.delete(id)` — verificar existencia, añadir si faltan.
- `ApiKeyRepository` — decidir cómo se asocia al user. Si las api keys son de la org, no del user, entonces el delete cascadea por org. Verificar entity y repo.
- `UserRepository.delete(id)` — verificar existencia.

**Si un método ya existe, no duplicar.** Solo agregar los que falten.

Contract tests y ambos drivers implementan cualquier método nuevo.

#### 10. Tests unitarios `DeleteAccount`

8 casos:
- Happy path: user sin orgs extra, solo personal → se borra todo, user desaparece.
- Happy path: user es owner en personal + member en una org → la personal se borra, la membership también.
- Bloqueado: user es único owner de org no-personal → `CannotDeleteAccountLastOwnerError` con la lista.
- No bloqueado: user es uno de dos owners → cascade normal, la org permanece.
- No bloqueado: user es admin (no owner) en varias orgs → cascade normal.
- Password incorrecto → `InvalidCredentialsError`.
- Password vacío / user sin hashedPassword → `InvalidCredentialsError`.
- User inexistente → `UserNotFoundError`.

#### 11. Ruta `DELETE /me` + limpieza de cookies

`MeController`:

```ts
@Delete()
@HttpCode(200)
async delete(
  @CurrentPrincipal() principal: Principal | undefined,
  @Body(new ZodValidationPipe(DeleteAccountDto)) body: DeleteAccountDto,
  @Res({ passthrough: true }) res: Response,
) {
  const userId = requireUserId(principal);
  await this.deleteAccountUseCase.execute({
    userId,
    currentPassword: body.currentPassword,
  });
  this.cookieService.clearAuthCookies(res); // same helper used by logout
  return { ok: true as const };
}
```

Mapper de errores: `CannotDeleteAccountLastOwnerError → 409` con body `{ error: 'cannot_delete_account_last_owner', details: { organizations: [...] } }`.

#### 12. Tests e2e `DELETE /me`

- Happy path: registra user, delete, verifica que el login posterior falla.
- Bloqueo por single-owner: crea una segunda org, invita otro user, remueve al otro, intenta delete → 409 con lista.
- Password incorrecto → 401.
- Las cookies se limpian en la response.

### Frontend — consumir los endpoints

#### 13. API + hooks + páginas

**`apps/web/src/features/auth/api.ts`:**

```ts
export async function requestEmailChange(body: RequestEmailChangeDto): Promise<{ ok: true }>
export async function confirmEmailChange(token: string): Promise<{ ok: true }>
export async function deleteAccount(body: DeleteAccountDto): Promise<{ ok: true }>
```

**`apps/web/src/features/auth/hooks.ts`:**

```ts
export function useRequestEmailChange()  // useMutation
export function useConfirmEmailChangeQuery(token: string)  // useQuery like verify-email / magic-link
export function useDeleteAccount()       // useMutation; onSuccess → setQueryData(ME_QUERY_KEY, null)
```

**UI changes:**

**`settings-profile-page.tsx`** — nueva Card "Cambiar email" debajo de la card actual:
- Form con `newEmail` + `currentPassword`, `zodResolver(RequestEmailChangeDto)`.
- Submit llama `useRequestEmailChange`. On success: alert `"Te enviamos un enlace de confirmación a <newEmail>. Revisa tu bandeja de entrada."`. Reset form.
- Manejo de errores: `same_email`, `email_already_in_use`, `invalid_credentials`.

**Nueva ruta `/confirm-email-change`** (pública, bajo `AuthLayout`):
- `apps/web/src/routes/confirm-email-change-page.tsx` — mismo patrón que `verify-email-page.tsx`. Lee `token` del querystring, llama `useConfirmEmailChangeQuery`. Success → "Tu email fue actualizado" + botón a login/dashboard. Error → mensaje del código.
- Registrar la ruta en `apps/web/src/routes/index.tsx` bajo el `AuthLayout`.

**`settings-security-page.tsx`** — nueva Card al final "Eliminar cuenta" (`variant` visual peligroso):
- Texto de warning largo listando qué se borra.
- Botón "Eliminar mi cuenta" abre un `ConfirmDialog` con `variant="danger"`. El dialog contiene un form con un único input `currentPassword` — reutilizar el `ConfirmDialog` existente o crear una variante que acepte `children` en el body.
  - **Decisión:** extender `ConfirmDialog` para aceptar `children` opcional que se renderiza entre `description` y los botones, así el dialog de delete cuenta puede meter el input password sin crear un dialog especializado.
- On confirm: llama `useDeleteAccount` con el password. On success → limpiar cache de query client (`qc.clear()`) + navigate `/login` con un flash opcional.
- On error `cannot_delete_account_last_owner`: mostrar alert dentro del dialog listando las orgs bloqueadoras (`error.body.details.organizations[].organizationName`).
- On error `invalid_credentials`: alert "Contraseña incorrecta" dentro del dialog.

Actualizar `error-messages.ts` con los nuevos códigos.

#### 14. Tests web

`apps/web/tests/protected-pages.test.tsx`:
- `SettingsProfilePage`: submit de cambio de email llama `requestEmailChange` con email lowercase.
- `SettingsProfilePage`: muestra error de `email_already_in_use`.
- `SettingsSecurityPage`: click "Eliminar mi cuenta" → dialog aparece con input password.
- `SettingsSecurityPage`: confirm llama `deleteAccount` y navega a `/login`.
- `SettingsSecurityPage`: error `cannot_delete_account_last_owner` muestra las orgs bloqueadoras en el dialog.

`apps/web/tests/token-pages.test.tsx`:
- `ConfirmEmailChangePage`: token ausente → invalid-link fallback.
- Token válido → success.
- Token expirado → error.

## Verificación final

```bash
pnpm --filter @repo/shared test
pnpm --filter @repo/core test
pnpm --filter @repo/db-prisma test
pnpm --filter @repo/db-mongoose test
pnpm --filter @repo/auth test
pnpm --filter @repo/api test
pnpm --filter @repo/web test
pnpm build && pnpm lint && pnpm test
```

Smoke manual:
1. Login como user A. `/settings/profile` → cambiar email a `new@test.com`. Ver que llega email al `tmp/emails/` con el link.
2. Click link → `/confirm-email-change?token=...` → success.
3. Logout. Login con `new@test.com` + password viejo → OK.
4. Crear org adicional, intentar delete → bloqueado con mensaje claro.
5. Eliminar la org extra. Intentar delete cuenta → success. Login falla.

## Commits esperados (orden)

1. `feat(core): add email_change verification purpose and new auth errors`
2. `feat(core): extend user/membership/verification repos with methods for account deletion`
3. `feat(db-prisma): implement new repo methods for email change and account deletion`
4. `feat(db-mongoose): implement new repo methods for email change and account deletion`
5. `feat(shared): add RequestEmailChange, ConfirmEmailChange and DeleteAccount DTOs`
6. `feat(auth): add RequestEmailChange use case`
7. `feat(auth): add ConfirmEmailChange use case`
8. `feat(auth): add DeleteAccount use case with last-owner guard`
9. `feat(api): add email change request and confirm routes`
10. `feat(api): add DELETE /me route with password re-confirmation`
11. `feat(web): add requestEmailChange, confirmEmailChange and deleteAccount APIs and hooks`
12. `feat(web): allow changing email from /settings/profile and add confirmation page`
13. `feat(web): add delete account flow to /settings/security`
14. `test(web): add tests for email change and delete account flows`

## Riesgos

- **Cascada incompleta:** si se olvida un adjacent aggregate (api-keys, audit logs futuros), el delete deja huérfanos. Mitigación: unit tests del use case cubriendo cada relación.
- **Race en email change:** el chequeo `findByEmail` en request puede pasar, y para cuando llega el confirm otro user puede haber tomado el email. Por eso el ConfirmEmailChange también valida. Si colisiona en el confirm, el token queda sin consumir y el user puede reintentar (pedir otro flow).
- **Cookies limpiadas solo si el delete fue éxito:** si el delete falla después de borrar algunas relaciones pero antes del user, el estado queda inconsistente. Este es el caso donde un `UnitOfWork` real salvaría la vida. Aceptamos el riesgo por ahora (escenario extremadamente raro — es solo repos in-memory/SQLite/Mongoose, no hay corrupción posible sin crash del proceso).
- **DeleteAccount y PrismaUnitOfWork no-op:** el wrap transaccional no existe hoy. Plan 7d debería implementarlo.

## Plan siguiente

**Plan 7d — Transacciones, transferencia de ownership y audit log.**
