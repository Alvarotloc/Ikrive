# Review — #108 oidc-account-unique

**Veredicto:** APPROVED

«Medido» = ejecutado por mí (Node v24.19.0, BA 1.7.7), en el repo o en una copia nueva de `mktemp -d`. «Leído» = solo lectura de código.

## Trazabilidad requirements ↔ tests

Todos abiertos y leídos; en verde al ejecutarlos.

- R1: [x] `apps/api/test/account-migration.test.ts` › `rejects a repeated identity` (error UNIQUE, filas iguales, solo la pareja es única); `apps/web/src/lib/data-source/local/database.test.ts` › `migrates a local database with repeated accounts` (índice y esquema igual al de la API)
- R2: [x] `account-migration` › `keeps one row per identity` (4) y `stays readable by the previous version`; el mismo de la web (filas exactas y datos locales iguales)
- R3: [x] `keeps the password that worked` (2), `keeps the two passwords of a user that are not its own` (3, logins antes y después), `keeps the identity repeated in one user`
- R4: [x] `frees an identity shared by two users` (usuarios, resto de filas y ajustes iguales; `account_not_linked`; revinculación)
- R5: [x] `activates no password` (2) y las 3 variantes anteriores (hash y logins)
- R6: [x] `oidc-concurrency.test.ts` › `signs in both first logins` (2), `links by email once` (filas, dos sesiones y `/api/me` 200 en las dos)
- R7: [x] `makes a single admin` (2)
- R8: [x] `survives the unique index` (2), `leaves no user behind with two servers`, `keeps the answer and gives the turn back when the user cannot be deleted`
- R9: [x] `does not wait for another login's provider` (token y userinfo)
- R10: [x] `oidc-turn.test.ts` › `takes a turn once per request` (3)
- R11: [x] `oidc-turn-waits.test.ts` (10 casos y 6 controles)
- R12: [x] `gives the turn back` (5), `cleans up before the next turn`, `finishes the request of a client that left`
- R13: [x] `refuses a turn outside a request` (2)
- R14: [x] `pnpm harness --full`

## Tasks
- T1..T14: [x]

## Checkpoints
- C1: [x] harness con código 0, una feature activa, rama correcta
- C2: [x]
- C3: [x] solo los archivos del design, los tests y docs de seguimiento
- C4: [x] SQL de datos escrito a mano por la decisión 1 del Gate 1; el resto no aplica o se cumple
- C5: [x]
- C6: [x] sin UI; el `vi.mock` envuelve el `createTurn` real, como pide el design, sin mocks de BD
- C7: [x]

## Comprobaciones

**Verificación (medido).** `pnpm harness --full`: verde (API 754, web 881). Los cuatro ficheros nuevos: 15 pasadas con los tests en orden aleatorio y 36 en tandas de 12 a la vez sobre 3 núcleos, 0 fallos.

**1. Migraciones (medido).** `0015` es literalmente el SQL del design. `drizzle-kit generate` posterior: sin cambios. Snapshots encadenados; el 0015 igual al 0014 y el 0016 solo cambia `account`. Journal: solo dos entradas añadidas; ninguna migración anterior modificada. 5000 bases aleatorias (8268 filas duplicadas) contra las reglas de R2–R5: ninguna desviación, y la contraseña que entra en cada usuario no cambia. La elección de la fila de login en esta prueba es un modelo; la de BA la comprueban T5/T6. Modo local: test de T7. Plugin de Android: no comprobado en un dispositivo.

**2. `turn.ts` (medido).** 3000 ejecuciones aleatorias de 8 peticiones (18 390 turnos: errores antes y después, peticiones que acaban esperando o sin pedirlo, `take` repetido, `undo` que lanza): 0 solapes, 0 cambios de orden, 0 `undo` con otro dentro, nunca atascada. Cliente que se va por socket **esperando** el turno y **con** él: las dos escriben y el siguiente login entra. `created` no puede perder un id: `newUserId` se llama una vez por alta y ninguna en un login (medido); en BA hay un solo `createUser` por callback y `runWithTransaction` no repite `fn` una vez llamada (leído).

**3. `undo` (medido).** Con otro usuario sin cuenta en la base no lo toca. Si falla `user.create.after` o la sesión, el usuario (ya con cuenta) se conserva. Sin `NOT EXISTS` fallan 13 tests. La cascada (leído): `user` la propaga a sesión, ajustes, vehículos, etc., pero el usuario borrado lo acaba de insertar esa petición y no tiene ninguno: BA crea la sesión después de la cuenta y los ajustes salen de `user.create.after`.

**4. Sin OIDC y otras altas (medido).** Sin OIDC no hay cola. Con OIDC, el alta por email no pasa por `run`, conserva el `id` de BA y, si falla la cuenta, queda como antes. No existe un alta de usuario por el admin en el código (leído). Rutas alternativas del callback: `x/../callback/oidc` y `./oidc` se normalizan y entran con turno; `%6fidc`, barra final y doble barra no llegan al callback.

**5. Tabla «Qué se ejecuta con el turno tomado» (leído contra 1.7.7).** Recorridos callback, `link-account`, `with-hooks`, `internal-adapter`, `transaction`, cookies, `dispatch`, router, `bearer` y better-call: no falta ninguna espera. Correcta la frase de `setCookieCache` (se llama siempre y vuelve en su primera línea; `setAccountCookie` no se llama). La del prototipo no es comprobable (no lo he ejecutado), pero es coherente con lo medido: cada mutación la caza alguno de los tres puntos, no siempre los mismos.

**6. T12 (medido).** Cazados: temporizador en `validateUserInfo`, fichero en la sesión, `fetch` `data:` en `user.before`, `setImmediate` en `user.after`, `crypto.subtle.digest`, DNS, `fetch` inyectado, `fetch` por socket real (respondido y rechazado) y `net.connect` en el hook de sesión. Un `fetch` a un puerto bloqueado no avisa, y es correcto: undici lo rechaza sin E/S. Los casos `dont_remember` llegan a su rama: la aserción exige exactamente 3 y 2 HMAC, y en BA esos totales solo salen con la cookie válida y con la falsificada que llega a `verify`. Estado: `hook.disable` en `afterAll`, `current` se limpia en `finally`, vitest aísla cada fichero.

**7. T13 (medido, 37 mutaciones, contando las de T12; sobreviven tres: el puerto bloqueado, `runTurn` en todas las rutas — ver Avisos — y quitar `withAuthLogging`, ajeno a estos cuatro ficheros).** Coinciden con el informe: booleano, sin `undo`, sin cada sentencia, sin turno, turno antes de userinfo, soltado antes de limpiar. Con `await` en medio: con temporizador y con `setImmediate` fallan T8 y T9 (y T12); con 1 y con 20 microtareas, solo T8. T13 no fija cuál y en todos los casos falla algún test: no es un incumplimiento. No repetida: cola por identidad.

**8. Tests añadidos.** Orden FIFO, petición que acaba esperando, fallo del borrado, identidad repetida en un usuario y login que verifica el email: cubren R3, R8, R10–R12 o frases del design. No exceden el alcance.

## Hallazgos

Ninguno que bloquee.

## Avisos para el humano (no bloquean)

- `apps/api/src/plugins/auth.ts:87` — Ningún test de los cuatro ficheros falla si `runTurn` se aplica a todas las rutas y no solo al callback (mutación superviviente). El código es correcto; solo falta quien lo vigile. Encaja en #100, que vuelve a tocar el puente.
- `0015_dedupe_accounts.sql` — `account_id = id` supone que ese `id` no coincide con el `account_id` de otra `credential` ni con el `user_id` de la fila. BA genera ids aleatorios de 32 caracteres: solo posible con datos hechos a mano.
- La lista de recursos admitidos de T12 depende de la versión de Node (p. ej. `importKey` en el propio hilo, medido en 24.19). Si la CI sube a otra 24.x y falla, mirar ahí primero.
- El control de «HMAC pendiente al acabar» (`hmacLeft`) no tiene un caso positivo propio en `detects an external wait`.
- Antes de `user.create.after` y de la sesión ya hay cuenta: un fallo ahí deja al usuario sin ajustes o sin sesión, pero puede volver a entrar. Es como antes y queda fuera de R8.

## Cambios requeridos

Ninguno.
