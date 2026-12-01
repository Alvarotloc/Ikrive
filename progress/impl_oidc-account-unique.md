# Implementación — oidc-account-unique (#108)

T1–T14 completas. Node `v24.19.0` (28 hilos), BA 1.7.7. Ningún test existente cambia: en `database.test.ts` (web) solo hay un test nuevo y sus imports.

## Bloqueo anterior (resuelto)

La primera pasada paró tras T1: faltaba en la tabla la espera de la cookie `dont_remember` (de una a tres operaciones HMAC). El humano aprobó corregir el spec (`e55edd5`) y seguir.

## Cambios

- `packages/db`: `0015_dedupe_accounts.sql` (`--custom`, las tres sentencias literales del design), `0016_account_unique.sql` (generada, sin editar), snapshots, journal e índice en `schema/auth.ts`. Un `pnpm db:generate` posterior no genera nada; `sha256sum` de los SQL y snapshots anteriores, sin cambios.
- `apps/api/src/oidc/turn.ts` (nuevo): `createTurn`.
- `apps/api/src/oidc/provider.ts`: `takeTurn` opcional, al final de `getUserInfo` y dentro de su `try`.
- `apps/api/src/plugins/auth.ts`: `runTurn` envuelve solo `OIDC_CALLBACK_PATH`.
- `apps/api/src/auth.ts`: `id` de `newUserId()` en `user.create.before`.
- `apps/api/src/app.ts`: una cola por app, solo con OIDC; borrado del usuario sin cuenta, con su fallo registrado por `describeFailure`.
- `docs/PLAN.md`: una frase.
- Tests: `account-migration` (12), `oidc-turn` (11), `oidc-concurrency` (12), `oidc-turn-waits` (16) y uno en `database.test.ts` (web).

Modo local comprobado: `vite build` mete las dos migraciones en `assets/local-*.js` con su SQL entero; con `BUNDLED_MIGRATIONS` hasta `0014` y duplicadas, reabrir deja las filas esperadas (ya es el test de T7). `Database.java` 8.1.1 hace `trim()` antes de mirar el tipo y `deleteSQL` devuelve el `DELETE` tal cual sin `last_modified`/`sql_deleted`. Leído, no probado en un dispositivo.

## Trazabilidad

| R | Test |
|---|---|
| R1 | `account-migration` › rejects a repeated identity; `database.test.ts` (web) › migrates a local database with repeated accounts |
| R2 | `account-migration` › keeps one row per identity › *; stays readable by the previous version; el mismo de la web |
| R3 | `account-migration` › keeps the password that worked (2); keeps the two passwords of a user that are not its own (3); keeps the identity repeated in one user |
| R4 | `account-migration` › frees an identity shared by two users |
| R5 | `account-migration` › activates no password (2); keeps the two passwords… (3) |
| R6 | `oidc-concurrency` › signs in both first logins (2); links by email once |
| R7 | `oidc-concurrency` › makes a single admin (2) |
| R8 | `oidc-concurrency` › survives the unique index (2); leaves no user behind with two servers; keeps the answer and gives the turn back when the user cannot be deleted |
| R9 | `oidc-concurrency` › does not wait for another login's provider (token, userinfo) |
| R10 | `oidc-turn` › takes a turn once per request › * (3) |
| R11 | `oidc-turn-waits` › waits for nothing outside the process… (10); detects an external wait › * (6) |
| R12 | `oidc-turn` › gives the turn back › * (5); cleans up before the next turn; `oidc-concurrency` › finishes the request of a client that left |
| R13 | `oidc-turn` › refuses a turn outside a request › * (2) |
| R14 | `pnpm harness --full` |

## T12: pasadas

Con el código final, 20 pasadas por carga de cada fichero, salvo `account-migration`, que no se repitió. **0 fallos y 0 falsos avisos en las 60 de `oidc-turn-waits`.** Las mismas 60 ya habían dado 0 antes del ajuste de `turn.ts` (ver T13), así que son 120.

| Carga | `loadavg` | `oidc-turn-waits` | `oidc-concurrency` | `oidc-turn` | `account-migration` (solo antes del ajuste de `turn.ts`) |
|---|---|---|---|---|---|
| Normal | 1,3 | 20/20, test más lento 125 ms | 20/20, 136 ms | 20/20, 4 ms | 20/20, 113 ms |
| 14 procesos | 12–15 | 20/20, 273 ms | 20/20, 307 ms | 20/20, 4 ms | 20/20, 252 ms |
| 28 procesos (añadida) | 41–46 | 20/20, 1062 ms | 20/20, 1107 ms (1671 ms en la tanda anterior) | 20/20, 17 ms | 20/20, 1000 ms |

El más lento es siempre el primero del fichero. Ninguno se acerca a 5 s. El caso `otherWaits` de «somebody else's event» espera dos vueltas del event loop, y no un tiempo, para que el control positivo no dependa de la carga.

**Procesos:** se pararon por PID, comprobando antes `/proc/<pid>/cmdline` y `cwd`. Una excepción: en la primera tanda de 28, el `timeout` con el que lancé el script venció y su señal a su propio grupo paró el script y sus 28 procesos. Eran solo los míos y no quedó ninguno, pero sin esa comprobación previa. Esa tanda se descartó y se repitió entera.

## T13: mutaciones

En una copia (`mktemp -d`, con su propio `@ikrive/db`), los cuatro ficheros (51 tests), una pasada por mutación. La base da 0 fallos antes y después.

| Mutación | Fallan | Aserción |
|---|---|---|
| Booleano en vez de promesa | T8 `takes a turn once… in two calls at once` | `['second']` ≠ `[]` |
| Sin `undo` | T10 `survives the unique index: sign-up` | hay 2 usuarios ≠ 1 |
| | T10 `leaves no user behind with two servers` | longitud 2 ≠ 1 |
| | T10 `keeps the answer… cannot be deleted` | no se registra el fallo |
| | T9 `makes a single admin (first fails)` | 4 usuarios ≠ 3 |
| | T8 `gives the turn back when the cleanup throws`, `cleans up before the next turn` | no rechaza; `['next']` |
| Sin la 1.ª sentencia | T5 `keeps one row per identity` (los 4) | faltan filas |
| | T6 `activates no password` (los 2) | antes: `[]` ≠ `['pass-own']`; después: falta `dormant` |
| Sin la 2.ª | T6 `frees an identity…` | queda una fila de la identidad |
| | T5 `keeps one row… in every case at once` | 8 filas ≠ 7 |
| Sin la 3.ª | T5 `…in every case at once`, T6 `keeps the password that worked` (2), `keeps the identity repeated in one user` | `DrizzleError` al crear el índice: falla la migración |
| Sin pedir el turno | T9 `signs in both` (2), `links by email once` | un login acaba en otra página |
| | T9 `makes a single admin` (2) | `[admin ×4]`; `[admin ×3]` |
| | T12, los 10 casos | no se tomó el turno |
| Cola por identidad | T9 `makes a single admin` (2), y nada más | `[admin ×4]`; `[admin ×3]` |
| Turno antes de userinfo | T11 `does not wait…: userinfo`; T9, los 5 | timeout de 5 s (la barrera no se completa) |
| Soltado antes de limpiar | T8 `cleans up before the next turn` | `Promise { undefined }` en vez de `<pending>` |
| Lo mismo con un `await` (temporizador) en medio | T8 `cleans up…` | `['next', …]` |
| | T9 `makes a single admin (first fails)` | `['user','user','user']` |
| | T12, los 10 casos y 2 controles | espera y `Timeout` |

**No dieron lo esperado a la primera:**

- «Soltado antes de limpiar» **no hacía fallar T8** con mi primera versión de `turn.ts`: encadenaba `last = turn.then(() => released)`, una promesa derivada que sigue `<pending>` aunque el turno ya se haya soltado. Corregí `turn.ts` (soltar resuelve la promesa que espera la siguiente; si la petición acaba antes de tener el turno, lo hace en su orden) sin tocar el test, y repetí todas las mutaciones y las 60 pasadas.
- «Con un `await` en medio», si el `await` es solo una microtarea (`await undefined`), falla T8 pero **no** T9: no llega a colarse ninguna escritura. Con un temporizador fallan los dos. El spec no dice qué `await`.

Añadidas por mí, todas cazadas: soltar sin esperar el orden (T8 `when the request ends while it waits`), `undo` sin `NOT EXISTS` (13), no soltar si se creó un usuario (13), no mirar `ended` (T8 `from a task that outlives it`), sin índice (T5 y T10).

### Esperas con el turno (T12)

Cada celda: puntos de la sonda que avisan (1 event loop, 2 tipo de recurso, 3 `fetch` inyectado). Las combinaciones del spec y las añadidas avisan todas; los motivos son los de la sonda en todos los fallos, nunca un error de otra cosa.

| Dónde | Casos que fallan (de 10) | Temporizador | `setImmediate` | Fichero | `fetch` global (`data:`) | `fetch` inyectado | Evento ajeno |
|---|---|---|---|---|---|---|---|
| `validateUserInfo` | 9 | 1, 2 | 1, 2 | 1, 2 | 2 | **3** | 1 |
| `user.create.before` | 3 | 1, 2 | 1, 2 | 1, 2 | 2 | **3** | 1 |
| `user.create.after` | 2 | 1, 2 | 1, 2 | 1, 2 | 2 | **3** | 1 |
| `session.create.before` | 6 | 1, 2 | 1, 2 | 1, 2 | 2 | **3** | 1 |
| After hook de plugin | 10 | 1, 2 | 1, 2 | 1, 2 | 2 | **3** | — |
| `onResponse` de plugin | 10 | 1, 2 | 1, 2 | 1, 2 | 2 | **3** | — |
| `provider.ts`, tras `takeTurn` | 10 | 1, 2 | 1, 2 | 1, 2 | 2 | **3** | — |

La aserción es siempre `observed.map(warnings)` ≠ `[NONE]`. Los casos que no fallan no pasan por ese código (`account_not_linked` no llega a `validateUserInfo`; el alta que choca no llega a `user.create.after`). «—»: no probado.

**El `fetch` de `provider.ts`:** confirmado que el inyectado solo lo caza el punto 3 (el del IdP simulado responde en microtareas). Sin el punto 3 no avisaría nadie. También hay un control fijo en el test (`a fetch that answers at once`). Sin probar: un `fetch` por socket real.

Además de los casos del spec, T12 recorre un login que marca el email verificado (`updateUser`), y comprueba el número de operaciones HMAC de cada caso (0, 1, 2 o 3) para saber que se llegó a la rama.

## Tabla de `design.md` contra el código instalado

Revisada fila a fila con el design nuevo. **No falta ninguna espera.**

| Fila | Resultado |
|---|---|
| `toOAuthProfileRecord`, `resolveOAuthAccountKey` | Coincide. Espera a nuestro `accountSubject`, síncrono |
| `handleOAuthUserInfo` y sus operaciones | Coincide: solo adaptador. `updateAccount` escribe en cada login (`freshTokens` lleva siempre `providerId`) |
| `runWithTransaction`, `getCurrentAdapter`, `checkSchema` | Coincide. `checkSchema` ya se esperó en `onRequest` |
| `setTokenUtil` | Coincide: síncrono |
| `validateUserInfo`, `assertValidUserInfo` | Coincide |
| `databaseHooks` | Coincide: `async` sin `await`, BD |
| `queueAfterTransactionHook` | Coincide: `user.create.after` se ejecuta al acabar `runWithTransaction`, con el turno. El de `account` no existe |
| `parseAdditionalUserInput…`, `getIP`, `generateId`, `randomUUID` | Coincide |
| `dispatchVerificationEmail`, `runInBackgroundOrAwait`, `backgroundTasks` | Coincide: no se ejecutan |
| `setAccountCookie`, `setCookieCache` | Coincide |
| `setSessionCookie` | Coincide: medido en T12, 1 sin cookie, 2 falsificada y 3 válida; 0 en los rechazos |
| `importKey` | Coincide: solo `PROMISE` (si dejara otro recurso, el punto 2 avisaría) |
| `runWithEndpointContext` y el `import()` del ALS | Coincide: `core/async_hooks` lo lanza al cargar el módulo |
| `pendingHooks` de `runWithAdapter` | Coincide: vacíos |
| `linkOAuthAccount` | Coincide: no se ejecuta |
| `applyUpdateUserInfoOnLink` | Coincide: vuelve en su primera línea |
| `redirectOnError` | Coincide: lanza |
| `toResponse` de better-call | Coincide: síncrono |
| After hooks | Coincide: solo el de `bearer`, sin esperas |
| `onResponse` | Coincide: ningún plugin lo define |
| `withSpan` e `import('@opentelemetry/api')` | Coincide: no está instalado; el `import()` no se espera |
| `onAPIError.onError`, `logger` | Coincide |
| `undo` | Coincide: un `DELETE` síncrono |

## `pnpm harness --full`

```
packages/shared 328 · packages/db 3 · apps/api 754 (54 ficheros) · apps/web 881 · e2e (unitarios) 6
[OK] pnpm test
[OK] Arnés en verde.
```

## Desviaciones

- Ninguna del spec. Añadidos: los tests no pedidos que se citan arriba (fallo del borrado, orden, petición que acaba esperando, identidad repetida en un usuario).
- De procedimiento, en la primera pasada: escribí por error en `<scratchpad>/copy`, un prototipo anterior, y reemplacé ficheros suyos más antiguos que los del árbol (`apps/api/src/auth.ts` entre ellos). No son recuperables. De ahí la regla nueva de `AGENTS.md`. El árbol de trabajo no se vio afectado.
