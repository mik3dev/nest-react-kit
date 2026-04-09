# Plan 7d — Transactional Propagation (Real UnitOfWork)

## Context

Hoy `PrismaUnitOfWork.run` es un **no-op** y `MongooseUnitOfWork.run` abre una sesión pero los repos no la usan — ambos devuelven el callback ejecutándose fuera de toda transacción. Los use cases que invocan `uow.run(() => {...})` compilan y pasan sus unit tests (in-memory), pero en producción no hay garantía atómica.

**Ejemplos reales del riesgo ya en master:**

- `CreateOrganization` crea una `Organization` + una `Membership` (owner) en dos llamadas separadas. Si el proceso muere entre la primera y la segunda, queda una org sin owner — imposible de gobernar.
- `DeleteAccount` (entregado en 7c) borra api-keys → sessions → verification-tokens → memberships → personal org → user. Crash a medio camino = estado inconsistente no recuperable.
- `AcceptInvitation` crea la membership + consume el token. Si el segundo paso falla, el user recibió acceso pero el token queda reutilizable.

Plan 7d convierte el `UnitOfWork` en real usando **AsyncLocalStorage (ALS)** para propagar el cliente/sesión transaccional a todos los repositorios sin cambiar la firma de sus métodos (que sería un refactor masivo).

## Decisiones clave

### Propagación via AsyncLocalStorage

**Opción elegida:** cada driver mantiene un `AsyncLocalStorage<TxClient>` en el módulo del UoW. Los repos hacen `const client = this.als.getStore() ?? this.rootClient` al inicio de cada método. `UnitOfWork.run` envuelve el callback con `als.run(txClient, async () => work(ctx))`.

**Alternativas descartadas:**

1. **Pasar `TransactionContext` por parámetro a cada repo method** — invasivo, rompe todos los use cases y cada método del repo, cambia los contract tests. Es la forma "pura" pero el costo de cirugía no compensa.
2. **Usar `cls-hooked` o wrappers a nivel app** — introduce dependencias adicionales cuando Node tiene `AsyncLocalStorage` nativo desde v16.
3. **Remover `UnitOfWork` del contrato** — los use cases que hoy lo declaran seguirían siendo no-transaccionales. Regresión funcional.

### Prisma: `$transaction(callback)` + ALS

```ts
export class PrismaUnitOfWork implements UnitOfWork {
  constructor(
    private readonly client: PrismaClient,
    private readonly als: AsyncLocalStorage<Prisma.TransactionClient>,
  ) {}

  async run<T>(work: (ctx: TransactionContext) => Promise<T>): Promise<T> {
    return this.client.$transaction(async (tx) => {
      return this.als.run(tx, () => work({ _tag: 'TransactionContext' }));
    });
  }
}
```

Los repos Prisma reciben en el constructor `(client, als)` y hacen:

```ts
private get db(): PrismaClient | Prisma.TransactionClient {
  return this.als.getStore() ?? this.client;
}
```

Todos los métodos usan `this.db.xxx.create(...)` en vez de `this.client.xxx.create(...)`.

**Importante SQLite:** SQLite serializa escrituras globalmente. Una transacción larga bloquea toda la DB. Los tests e2e deben usar transacciones cortas y no hacer operaciones concurrentes dentro de una UoW. Los tests contract cubren esto.

### Mongoose: `session.withTransaction` + ALS

```ts
export class MongooseUnitOfWork implements UnitOfWork {
  constructor(
    private readonly connection: Connection,
    private readonly als: AsyncLocalStorage<ClientSession>,
  ) {}

  async run<T>(work: (ctx: TransactionContext) => Promise<T>): Promise<T> {
    const session = await this.connection.startSession();
    try {
      let captured: T | undefined;
      let captureSet = false;
      await session.withTransaction(async () => {
        captured = await this.als.run(session, async () => work({ _tag: 'TransactionContext' }));
        captureSet = true;
      });
      if (!captureSet) throw new Error('MongooseUnitOfWork: work callback did not complete');
      return captured as T;
    } finally {
      await session.endSession();
    }
  }
}
```

Los repos Mongoose pasan `{ session: this.als.getStore() }` a cada operación (`Model.find({...}).session(...)`, `Model.create([data], { session })`, etc.).

**Importante MongoDB:** las transacciones requieren replica set o cluster — no funcionan en un `mongod` standalone. El CI / dev typical standalone **no** soporta transacciones. Hay dos opciones:
- **(a) Tests de integración Mongoose con replica set** en memoria (`mongodb-memory-server` con `--replSet`).
- **(b) Fallback elegante:** si `session.withTransaction` tira `MongoServerError: Transaction numbers are only allowed on a replica set member`, caer al path sin transacción con un warning. Esto preserva compatibilidad con Mongo standalone en dev.

**Elegido:** (a) — `mongodb-memory-server` ya se usa en los contract tests (verificar), así que lanzar el server con replica set cuesta ~1 linea de config. Si no está instalado, se instala en este plan.

### Scope de refactor: repos + wiring, no use cases

Los use cases **no cambian**. Siguen llamando `uow.run(async () => { ... })` como antes. La magia sucede dentro del repo via ALS.

Los tests in-memory de use cases tampoco cambian — el fake `InMemoryUnitOfWork` ya ejecuta el callback directamente.

### Contract tests atomicidad

Los contract tests existentes cubren las operaciones una por una. Este plan agrega **un contract test nuevo por driver** que verifica la atomicidad:

```ts
it('rolls back all writes when work throws', async () => {
  const uow = ctx.unitOfWork;
  await expect(
    uow.run(async () => {
      await ctx.organizations.create({ name: 'A', slug: 'a', isPersonal: false });
      throw new Error('boom');
    }),
  ).rejects.toThrow('boom');

  const found = await ctx.organizations.findBySlug('a');
  expect(found).toBeNull();
});

it('commits all writes when work resolves', async () => {
  await uow.run(async () => {
    await ctx.organizations.create({ ... });
    await ctx.memberships.create({ ... });
  });
  // verify both exist
});
```

## Fuera de alcance

- **Transferencia de ownership** (`TransferOrganizationOwnership`) — sigue siendo un pendiente, pero va en Plan 7e.
- **Audit log** — Plan 7e.
- **Retry automático en `TransientTransactionError` de Mongo** — opcional, futuro.
- **Savepoints / nested transactions** — NO los soportamos; `uow.run` dentro de `uow.run` falla (o el inner ejecuta sin wrapping — definir en el plan).
- **Optimistic concurrency (version fields)** — futuro.

## Tareas (10, orden estricto)

### 1. Preparar contract test harness con UoW real

- `packages/core/src/testing/unit-of-work.contract.ts` (nuevo): exporta `makeUnitOfWorkContractTests(setupFn)` con los 2 casos atomicidad + 1 caso de propagación (operaciones dentro del callback son visibles en queries hechas dentro del mismo callback).
- Actualizar la firma del `ContractTestContext` existente para incluir `unitOfWork: UnitOfWork`.
- Los drivers ya tienen el harness — solo hay que agregar el UoW al contexto.

### 2. Prisma: ALS + refactor de repos

- Agregar `als: AsyncLocalStorage<Prisma.TransactionClient>` al módulo del driver (`packages/db-prisma/src/als.ts` exportando una instancia singleton).
- Constructor de todos los repos Prisma ahora recibe `(client, als)`. Método helper `private get db() { return this.als.getStore() ?? this.client; }`.
- Reemplazar `this.client.xxx` por `this.db.xxx` en TODOS los métodos de TODOS los repos Prisma.
- `PrismaUnitOfWork` usa `$transaction` + `als.run(tx, ...)` como se describe arriba.
- Actualizar el factory en `apps/api/src/database/prisma-infra.module.ts` para crear el ALS singleton y pasarlo a todos los repos + al UoW.

### 3. Prisma: contract tests UoW

- `packages/db-prisma/tests/contract/unit-of-work.test.ts` — corre los tests genéricos del paso 1. Verifica rollback real con SQLite.
- Importante: los tests de contract corren con `prisma db push` sobre un temp SQLite file. Verificar que `$transaction` no deadlockea (el docstring actual menciona el issue). La solución: usar `$transaction(callback)` en vez de `$transaction([queries])` — el callback mode abre una transaction client propio que comparte la misma connection.

### 4. Mongoose: ALS + refactor de repos

- `packages/db-mongoose/src/als.ts` con `AsyncLocalStorage<ClientSession>`.
- Constructor de los repos Mongoose recibe `(connection_or_model, als)` según el patrón actual. Cada `find/findOne/create/updateOne/deleteOne/etc.` se hace con `.session(this.als.getStore() ?? null)` o `{ session }` en opts.
- **Plural create**: `Model.create([doc], { session })` devuelve array — los repos actuales probablemente hacen `Model.create(doc)` directo. Hay que normalizar a la forma con array para que acepte `session`.
- `MongooseUnitOfWork` integra ALS.

### 5. Mongoose: replica-set para tests

- Verificar cómo está instanciado `mongodb-memory-server` en los tests actuales. Probablemente `MongoMemoryServer.create()` — cambiar a `MongoMemoryReplSet.create({ replSet: { count: 1 } })` y esperar a `awaitRunningFor()` o equivalente.
- Si los tests contract actuales tardaban X ms, el replset puede agregar latencia. Aceptable — seguimos midiendo en segundos.
- `packages/db-mongoose/tests/contract/unit-of-work.test.ts` — contract tests del UoW.

### 6. Actualizar wiring en apps/api

- `apps/api/src/database/prisma-infra.module.ts`: crear ALS, pasarlo a cada provider de repo Prisma + al PrismaUnitOfWork.
- `apps/api/src/database/mongoose-infra.module.ts`: idem.
- Los providers existentes en `apps/api/src/auth/use-case-providers/*.ts` que ya declaran `UnitOfWork` como dep siguen funcionando — el cambio es transparente para el consumidor.

### 7. Actualizar use cases para usar UoW donde corresponde

Los use cases que hoy mencionan `uow.run` (los listados en `use-case-providers/identity.providers.ts` y `organization.providers.ts` como que lo inyectan) pero probablemente no lo usan adentro, o sí. **Auditar cada uno:**

- `CreateOrganization` — debe envolver `orgs.create` + `memberships.create` en `uow.run`.
- `AcceptInvitation` — debe envolver `memberships.create` + `verificationTokens.consume` + (si aplica) `users.update`.
- `DeleteAccount` — debe envolver TODA la cascada.
- `ChangePassword` — debe envolver `users.update` + `sessions.deleteAllForUser`.
- `ConfirmEmailChange` — debe envolver `users.update` + `verificationTokens.consume`.
- `RegisterUser` (si crea user + personal org + membership) — envolver.
- `VerifyEmail` — user.update + consume. Envolver.

Para cada use case sin envoltura: agregar el `uow.run(async () => { ... })`, pasar el `UnitOfWork` por constructor/ports. Tests in-memory siguen verdes porque `InMemoryUnitOfWork.run` ejecuta el callback directo.

Commit separado por cada use case envuelto, para que el diff sea reviewable.

### 8. Manejo de nested `uow.run`

Decisión explícita: `uow.run` anidado **no** es soportado. Si el ALS store ya tiene un cliente transaccional al entrar a `run`, tirar un error `NestedTransactionNotSupportedError` (nuevo en `@repo/core/errors.ts`, mapeado a 500 ya que es un bug de programación, no de dominio).

Alternativa (más amigable): el inner simplemente ejecuta el callback directamente, reutilizando la transacción outer. Esta es la semántica REQUIRED de Spring/EF. Más flexible pero oculta bugs.

**Elegido:** la semántica REQUIRED (join) — si ya hay tx en ALS, el inner no abre una nueva, solo ejecuta el callback. Más práctico y menos ruido.

### 9. Tests e2e de atomicidad real en apps/api

Un test e2e que fuerza un error en medio de `DeleteAccount` (monkeypatching el repo de memberships para fallar en la segunda llamada) y verifica que el user SIGUE existiendo + las api-keys NO fueron borradas. Esto es el "smoke" real de que todo funciona end-to-end.

- `apps/api/tests/auth/transactional-rollback.test.ts` — 2-3 casos cubriendo CreateOrganization, DeleteAccount, AcceptInvitation.

### 10. Verificación final + doc

- `pnpm build && pnpm lint && pnpm test`
- Actualizar `CLAUDE.md` sección "Dual DB driver strategy": reemplazar "`PrismaUnitOfWork` es no-op" por "transaccional real via AsyncLocalStorage".
- Nota en el README si lo hay.

## Archivos a crear / modificar

**Crear:**
- `packages/core/src/testing/unit-of-work.contract.ts`
- `packages/core/src/errors.ts` — (+ `NestedTransactionNotSupportedError` si se toma la otra decisión; en la elegida no)
- `packages/db-prisma/src/als.ts`
- `packages/db-prisma/tests/contract/unit-of-work.test.ts`
- `packages/db-mongoose/src/als.ts`
- `packages/db-mongoose/tests/contract/unit-of-work.test.ts`
- `apps/api/tests/auth/transactional-rollback.test.ts`

**Modificar:**
- `packages/db-prisma/src/prisma-unit-of-work.ts`
- `packages/db-prisma/src/repositories/*.ts` (todos — ~8 archivos)
- `packages/db-mongoose/src/mongoose-unit-of-work.ts`
- `packages/db-mongoose/src/repositories/*.ts` (todos)
- `packages/db-mongoose/tests/mongoose-test-harness.ts` (o donde se instancie `mongodb-memory-server`) — replica set
- `packages/core/src/testing/contract-test-context.ts` — `unitOfWork` en el contexto
- `packages/db-prisma/tests/contract/setup.ts` — exponer UoW
- `packages/db-mongoose/tests/contract/setup.ts` — exponer UoW
- `apps/api/src/database/prisma-infra.module.ts`
- `apps/api/src/database/mongoose-infra.module.ts`
- Cada use case que deba envolver operaciones en `uow.run` (ver tarea 7)
- `packages/auth/src/use-cases/*.ts` (varios — ~6 archivos)
- `CLAUDE.md`

## Commits esperados (orden)

1. `feat(core): add UnitOfWork contract tests for atomicity and propagation`
2. `feat(db-prisma): implement transactional propagation via AsyncLocalStorage`
3. `test(db-prisma): add UnitOfWork contract tests with real rollback`
4. `chore(db-mongoose): use replica set in test harness for transactions`
5. `feat(db-mongoose): implement transactional propagation via AsyncLocalStorage`
6. `test(db-mongoose): add UnitOfWork contract tests with real rollback`
7. `refactor(auth): wrap CreateOrganization in uow.run`
8. `refactor(auth): wrap AcceptInvitation in uow.run`
9. `refactor(auth): wrap DeleteAccount cascade in uow.run`
10. `refactor(auth): wrap ChangePassword, ConfirmEmailChange, VerifyEmail in uow.run`
11. `refactor(auth): wrap RegisterUser in uow.run`
12. `test(api): add e2e tests verifying transactional rollback`
13. `docs: update CLAUDE.md to reflect real UnitOfWork propagation`

## Riesgos

- **SQLite deadlock**: el docstring actual advierte de deadlock al wrap en `$transaction`. El riesgo se mitiga usando el **callback mode** de Prisma (`$transaction(async (tx) => {...})`) que abre un transaction client propio. Si aún así hay deadlock, el plan se detiene y reevaluamos (opciones: usar isolation level explícito, o `maxWait`/`timeout` del transaction options).
- **Mongoose replica set en tests**: latencia adicional. Si supera 5s por test, los CI budgets pueden saltar. Mitigación: usar `{ storageEngine: 'wiredTiger' }` y minimal config.
- **Repos Mongoose omiten `session` en alguna llamada**: fácil de olvidar — un `Model.findOne()` sin `.session()` corre fuera de la transacción. **Mitigación**: agregar un helper `private sessioned<T>(q: T): T { const s = this.als.getStore(); return s ? (q as any).session(s) : q; }` y usarlo en cada query. Plus: revisar línea por línea en el code review.
- **Use cases que declaran `UnitOfWork` pero no lo usan**: auditar los providers actuales. Si algún use case tiene el parameter pero jamás llama `uow.run`, queda no-transaccional silenciosamente. Tarea 7 debe revisar cada uno.

## Plan siguiente

**Plan 7e — Transfer ownership + Audit log.** Con UoW real en su lugar, `TransferOrganizationOwnership` puede implementarse confiablemente (cambia un owner y degrada al actual en la misma tx). Audit log también se beneficia del UoW para escribir el evento en la misma tx que la acción.
