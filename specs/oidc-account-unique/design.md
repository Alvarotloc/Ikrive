# Design — oidc-account-unique

Sobre `main` y Better Auth (BA) 1.7.7 exacta; no necesita los flujos `link` y `app` (#100). Comprobado con un prototipo en una copia de la API, sin IdP real. Sin UI ni cambios del contrato HTTP.

## Decisiones a validar en Gate 1

Aceptadas al partir #100:

1. **Excepción a «nunca escribas el SQL a mano»**, solo para el SQL de datos: `drizzle-kit generate --custom` crea la migración vacía (con su snapshot y su entrada del journal) y en ella se escriben las tres sentencias de «Migración». El índice sale de `pnpm db:generate` sin editar.
2. **Duplicadas de usuarios distintos: se borran todas** (salvo `credential`). Hoy esa identidad ya no entra en ninguna cuenta (BA falla con `provider_error`), así que nadie pierde un acceso que tuviera; elegir una fila sí podría dárselo a quien no es. Quien solo tuviera OIDC vuelve a entrar si su email está verificado en los dos lados (#91 R26, que la vincula de nuevo en ese login); si no, `account_not_linked`. Ninguna versión publicada (v0.3.0) tiene OIDC: solo afecta a quien despliegue `main` (aviso en las notas de #93).
3. **Los callbacks OIDC de un proceso escriben de uno en uno.** Cambia #91: dos logins simultáneos de una identidad entran los dos, donde antes uno acababa en `provider_error`. Ningún R ni test de #91 lo cubría.
4. **El índice es la segunda barrera:** con un proceso no se llega a chocar. Con dos procesos sobre la misma base (no soportado), `provider_error` sin huérfano, pero no se garantiza un solo `admin`.

Nuevas:

5. **Un solo admin, entre altas OIDC** (R7). Un alta con contraseña simultánea a otra o a una OIDC sigue pudiendo dar dos admin: es anterior (`countUsers` e INSERT en pasos distintos) y poner `sign-up/email` en la cola haría esperar al hash con el turno tomado. Fuera de alcance.
6. **Sin timeout del turno** (ver «Qué lo acota»): solo un fallo de programación puede retenerlo, y R11 tiene un test que lo detecta.
7. **Fuera de un callback no hay turno: se rechaza** (R13). `getUserInfo` lo captura y da `provider_error`, en lugar de escribir sin cola.

## Archivos

| Capa | Archivo | Cambio |
|---|---|---|
| db | `packages/db/src/schema/auth.ts` | `uniqueIndex('account_provider_account_unique').on(t.providerId, t.accountId)` |
| db | `packages/db/migrations/` | `0015_dedupe_accounts` (`--custom`) y `0016_account_unique` (generada) |
| api | `src/oidc/turn.ts` (nuevo) | Cola y limpieza del usuario sin cuenta |
| api | `src/oidc/provider.ts` | `takeTurn?: () => Promise<void>` en `OidcProviderDeps`, al final de `getUserInfo` |
| api | `src/plugins/auth.ts` | `runTurn` opcional: ejecuta `auth.handler` dentro de la cola solo si `url.pathname === OIDC_CALLBACK_PATH` |
| api | `src/auth.ts` | `user.create.before` añade `id` si hay `newUserId()` |
| api | `src/app.ts` | Crea la cola (una por app, solo con OIDC) y la conecta |
| docs | `docs/PLAN.md` | Índice en el modelo de datos |

## Migración

La API (`runMigrations`, al arrancar el servidor y los jobs) y el modo local (`migrateLocal`, al abrir la base) aplican **los mismos ficheros** de `packages/db/migrations`, con todas las pendientes en una transacción. Basta con dos migraciones, en este orden:

```bash
pnpm --filter @ikrive/db exec drizzle-kit generate --custom --name=dedupe_accounts   # y se escribe el SQL
pnpm db:generate --name=account_unique                                              # tras editar el esquema
```

```sql
UPDATE `account` SET `account_id` = `id` WHERE `provider_id` = 'credential' AND `account_id` <> `user_id` AND `account_id` IN (SELECT `account_id` FROM `account` WHERE `provider_id` = 'credential' GROUP BY `account_id` HAVING count(*) > 1);
--> statement-breakpoint
DELETE FROM `account` WHERE `provider_id` <> 'credential' AND (`provider_id`, `account_id`) IN (SELECT `provider_id`, `account_id` FROM `account` GROUP BY `provider_id`, `account_id` HAVING count(DISTINCT `user_id`) > 1);
--> statement-breakpoint
DELETE FROM `account` WHERE rowid NOT IN (SELECT min(rowid) FROM `account` GROUP BY `provider_id`, `account_id`);
```

| Duplicadas | Qué se hace | Por qué |
|---|---|---|
| `oidc`, mismo usuario | Queda la de menor `rowid` | Son equivalentes (sin tokens ni contraseña) y vuelve a poder entrar |
| `oidc`, usuarios distintos | Se borran todas | Decisión 2 |
| `credential`, mismo usuario, `account_id` = `user_id` | Queda la de menor `rowid` | Es la que usa hoy el login (comprobado, sea cual sea el `id`); el cambio de contraseña actualiza todas |
| `credential`, mismo usuario, `account_id` ≠ `user_id` | Se conservan todas, con `account_id = id` | BA no acepta ninguna para entrar, ni antes ni después, aunque el usuario tenga además la suya o el `account_id` sea de otro (comprobado) |
| `credential`, usuarios distintos | La que no es suya (`account_id` ≠ `user_id`) conserva su hash con `account_id = id` | BA solo acepta la que tiene `account_id` = `user_id`: no valía y sigue sin valer. Ponerle `user_id` la activaría |

`rowid` y no `created_at`, que puede repetirse. Las subconsultas no van correlacionadas: borrar una fila no cambia el grupo de las siguientes. Sin comentarios ni `RETURNING` en el SQL, y sin columnas `sql_deleted`/`last_modified` en el esquema, el plugin de Android ejecuta el `DELETE` tal cual (leído en su código; no probado en un dispositivo). En local `account` está vacía.

Alternativas descartadas: **anteponer el SQL a la migración generada** (mezcla lo escrito y lo generado); **deduplicar en código antes de migrar** (dos implementaciones, fuera de la transacción); **conservar la más reciente o la de email coincidente** (decide de quién es una identidad con un dato que cambia); **renombrar las `oidc` ajenas en vez de borrarlas** (`list-accounts` las mostraría como vinculadas); **reconstruir la tabla** (copia datos sin necesidad).

**Export e import:** el zip no lleva `account`; sin cambios. **Restaurar una copia** de una versión anterior: se migra al arrancar, como cualquier actualización. **Volver a una versión anterior:** su migrador ignora las migraciones más nuevas y el índice no impide ninguna escritura suya salvo crear duplicadas; al volver a actualizar no se repite nada. Lo borrado no vuelve: la guía ya pide copia antes de actualizar.

## Cola

Qué hace BA con el índice y **sin** cola (reproducido con una barrera antes de escribir):

| Caso | BA | Usuario |
|---|---|---|
| Vinculación por email | `unable_to_link_account` | `/login?oidc_error=provider_error` |
| Dos primeros logins, mismo email | Choca `user.email`: `unable_to_create_user` | El segundo, `provider_error` |
| Dos primeros logins, emails distintos | El usuario se inserta y la cuenta choca | `provider_error` y **usuario huérfano, incluso `admin`** (el adaptador no usa transacción) |

```ts
// src/oidc/turn.ts
interface TurnRequest { turn?: Promise<void>; release?: () => void; created?: string; ended?: boolean }
createTurn(undo: (userId: string) => void): {
  run<T>(fn: () => Promise<T>): Promise<T>; // AsyncLocalStorage por petición; en finally: ended, undo si created, release
  take(): Promise<void>;                    // rechaza sin petición o con ended; si no, request.turn ??= acquire()
  newUserId(): string | undefined;          // randomUUID y lo anota en created; undefined fuera de run
}
```

- **Reentrante (R10):** se guarda la **promesa** del turno, no un booleano. La primera versión miraba `release`, que ya existe mientras se espera: una segunda llamada simultánea habría pasado sin turno. Comprobado: dos `take()` seguidos no bloquean y dos a la vez esperan los dos. `ended` evita que una tarea que sobreviva a la petición tome un turno que nadie soltaría.
- **Dónde:** se pide tras la última petición al proveedor (token, JWKS y userinfo ya leídos) y se suelta en el `finally` del puente. Una sola cola, no por identidad: dos identidades con el mismo email o en una instancia vacía también compiten. FIFO.
- **Deshacer:** `user.create.before` fija el `id` (BA lo respeta: `forceAllowId`) y, antes de soltar el turno, `DELETE FROM user WHERE id = … AND NOT EXISTS (SELECT 1 FROM account WHERE user_id = …)`. Solo puede borrar el usuario que insertó esa petición. Fuera de la cola el id lo pone BA. No sirve `user.create.after`: con un error en la cuenta BA no lo ejecuta. Si el borrado falla, se registra con `describeFailure` y se conserva la respuesta; el turno se suelta igual.

### Qué se ejecuta con el turno tomado

Desde que `take()` resuelve (final de `getUserInfo`) hasta el `finally` de `run`. «BD»: better-sqlite3 es síncrono; las promesas del adaptador son microtareas.

| Paso (BA 1.7.7) | Qué espera |
|---|---|
| `toOAuthProfileRecord`, `resolveOAuthAccountKey` → nuestro `accountSubject` | Nada (texto) |
| `handleOAuthUserInfo`: `findAccountOwnerByKey`, `findUserByEmail`, `linkAccount`, `updateAccount`, `updateUser`, `createUser`, `createAccount`, `createSession` | BD. `secondaryStorage` sin configurar: sus ramas no se ejecutan |
| `runWithTransaction` y `getCurrentAdapter` | Microtareas (`transaction: false`: sin BEGIN). `checkSchema`, BD y con caché |
| `setTokenUtil` | Nada: el proveedor no entrega tokens y no se cifran |
| `validateUserInfo` (nuestro) | BD: `isDisabled`, `countUsers` |
| `databaseHooks` `user.create.before/after` y `session.create.before` (nuestros) | BD |
| `parseAdditionalUserInput…`, `getIP`, `generateId`, `randomUUID` | Nada (`randomBytes` síncrono) |
| `dispatchVerificationEmail`, `runInBackgroundOrAwait`, `backgroundTasks` | No se ejecutan: sin `emailVerification` ni `backgroundTasks` |
| `setAccountCookie`, `setCookieCache` | Nada: `storeAccountCookie` y `cookieCache` desactivados. La primera no se ejecuta; la segunda se llama y vuelve en su primera línea |
| `setSessionCookie`: `getSignedCookie` de `dont_remember` y `setSignedCookie` de la sesión y, si aquella vale, también de `dont_remember` | **De una a tres operaciones HMAC de WebCrypto, en el threadpool**: las únicas esperas fuera de microtareas, internas y finitas. Sin la cookie, o sin forma de firmada (44 caracteres acabados en `=`), una firma; falsificada con esa forma, verificación y firma; válida, verificación y dos firmas |
| `importKey` de WebCrypto, antes de cada operación HMAC | Microtareas: en Node 24.19 importa la clave en el propio hilo. Solo deja `PROMISE` |
| `assertValidUserInfo` | Solo a `validateUserInfo` |
| `queueAfterTransactionHook` | Microtareas y BD: ejecuta `user.create.after` al acabar `runWithTransaction`, aún con el turno |
| `runWithEndpointContext` y el `import()` del `AsyncLocalStorage` de BA | Microtareas: el `import()` se lanza al cargar el módulo y ya está resuelto |
| `pendingHooks` de `runWithAdapter` | Nada: vacíos |
| `linkOAuthAccount` | No se ejecuta: el `state` no lleva `link` |
| `applyUpdateUserInfoOnLink` | Nada: vuelve en su primera línea (`updateUserInfoOnLink` sin poner) |
| `redirectOnError` | Nada: lanza la redirección |
| `toResponse` de better-call | Nada: síncrono |
| `import('@opentelemetry/api')` de `withSpan` | No se espera. Se lanza una vez por proceso, en el primer `withSpan`, que siempre es anterior al turno |
| After hooks: los de `bearer` (copia la cabecera); `oidcPlugin` y las opciones no tienen | Nada |
| `onResponse` de plugins | Ninguno lo define. `onRequest`, los before hooks y el límite de BA son anteriores al turno |
| `withSpan` (instrumentación) | Nada: sin `@opentelemetry/api` registrado; si lo hubiera, los spans no se esperan. `publishTelemetry` no se llama aquí |
| `onAPIError.onError`, `logger` (nuestros) | Nada: formato y consola |
| `undo` | BD |

Fuera ya del turno: conversión de la respuesta y envío en el puente, y la redirección a `complete` (otra petición).

**El test (R11)** no es una lista. Con `vi.mock` envuelve `createTurn` (sin código de test en producción) y, mientras una petición tiene el turno:

1. Sondea con `setImmediate` fuera de su contexto: si el event loop llega ahí y no hay ninguna operación HMAC de WebCrypto (firma o verificación) pendiente (`async_hooks`, entre `init` y `before`), la petición está esperando otra cosa → falla. Al acabar, tampoco puede quedar ninguna pendiente.
2. Solo admite estos tipos de recurso en su contexto: `PROMISE`, `Microtask`, `TickObject`, `RANDOMBYTESREQUEST` y `SIGNREQUEST`/`VERIFYREQUEST` (en Node 24.19 `verify` aparece como `SIGNREQUEST`). Caza lo que acabe dentro de la misma vuelta.
3. Cero llamadas al `fetch` inyectado.

Prototipo: 0 avisos en 5 pasadas y en 6 con la CPU ocupada por 14 procesos; con mutaciones (temporizador, `setImmediate`, `fetch` en `validateUserInfo`, en los hooks de usuario y sesión y en un after hook con `onResponse`, lectura de fichero, evento ajeno) avisó en todas, con una pasada por mutación y entre los tres puntos (la máquina tiene 28 hilos: 14 procesos no la saturan). Límite: solo recorre las ramas que ejecuta el test; por eso enumera los casos (alta, login, vinculación por email, rechazos, choque y la cookie `dont_remember` válida y falsificada). Al actualizar BA hay que revisar esta tabla (la versión es exacta).

### Qué lo acota

- **Cliente que se va:** Fastify no cancela el handler y el `Request` del puente no lleva `signal`. La petición termina, escribe y suelta el turno; si aún lo esperaba, lo toma en su orden (comprobado por socket).
- **Antes del turno** nada lo retiene: discovery, JWKS (5 s), token y userinfo (10 s) están acotados y no lo tienen.
- **Con el turno:** SQLite espera como mucho `busy_timeout` (5 s) por sentencia y lanza (síncrono: además para todo el proceso, como hoy); las operaciones HMAC (de una a tres, según `dont_remember`) pueden hacer cola tras otros trabajos del threadpool, todos finitos. Un error o una excepción pasan por el `finally`.
- **Un handler que no terminara nunca** con el turno lo retendría **hasta reiniciar**: los callbacks OIDC siguientes quedarían esperando sin respuesta (tampoco los vencería Fastify; sí el proxy). El resto, incluido el login con contraseña, seguiría. No hay nada que hoy pueda causarlo; lo vigila R11.
- **Proceso muerto:** la cola es de memoria. Si muere entre los dos INSERT queda un usuario sin cuenta (riesgo de #91).

Alternativas descartadas:
- **Timeout que suelte el turno:** JavaScript no puede cancelar la escritura en marcha; dos callbacks escribirían a la vez y volverían los fallos de la tabla.
- **Timeout de quien espera** (sin soltarlo): sería seguro, pero solo cambia un error raro por otro y añade temporizadores para un caso que no existe.
- **Solo el índice** (tabla anterior); **transacción real** (better-sqlite3 no admite callbacks async y la conexión es compartida); **reintentar o traducir el choque en el adaptador** (no evita el huérfano y depende de textos de SQLite); **cola de toda la petición** (un IdP lento bloquearía los logins).

## Tests

`createFakeIdp`, `createOidcApp` y `CookieJar` de #91, sin cambios. La simultaneidad se fuerza con una barrera en userinfo (id_token sin email y JWKS ya leído): es la última petición antes de escribir; un `Promise.all` sin ella no llega a competir. El choque, con un trigger `BEFORE INSERT` que inserta antes la misma pareja y con dos `buildApp` sobre la misma base (dos colas). `oidc-provider.test.ts` no cambia: `takeTurn` es opcional.

## Fuera de alcance

Flujos `link` y `app` (#100); dos admin con altas por contraseña simultáneas; varios procesos sobre la misma base como configuración soportada; la prueba en un APK y las notas de la release (#93).
