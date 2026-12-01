# Tasks — oidc-account-unique

Tests en `apps/api/test/` salvo que se diga. «migración» = `account-migration.test.ts`, «cola» = `oidc-turn.test.ts`, «concurrencia» = `oidc-concurrency.test.ts` (nuevos).

## Código

- [ ] T1 — `packages/db`: migración `--custom` `dedupe_accounts` con el SQL de `design.md`, índice en `schema/auth.ts` y `pnpm db:generate --name=account_unique`; nota en `docs/PLAN.md`. Cubre: R1, R2, R3, R4, R5.
- [ ] T2 — `src/oidc/turn.ts`: `createTurn`. Cubre: R10, R12, R13.
- [ ] T3 — `takeTurn` en `src/oidc/provider.ts`, `runTurn` en `src/plugins/auth.ts` (solo el callback) y conexión en `src/app.ts`. Cubre: R6, R7, R9, R11, R13.
- [ ] T4 — `src/auth.ts` (`newUserId()` en `user.create.before`) y borrado del usuario sin cuenta en `src/app.ts`, con su fallo registrado sin valores. Cubre: R8.

## Tests

- [ ] T5 — migración (base con el journal hasta `0014`): `rejects a repeated identity`, `keeps one row per identity` (cada caso de la tabla de `design.md`, y las no duplicadas intactas; las dos `credential` de un usuario con `account_id` ≠ `user_id`, en tres variantes: solas, con la suya además y con el `account_id` de otro usuario que tiene la suya: se conservan las dos con su hash y el login de ambos usuarios da lo mismo antes y después) y `stays readable by the previous version` (migrar con el journal hasta `0014`, alta, y volver a migrar). Cubre: R1, R2, R3.
- [ ] T6 — migración: `keeps the password that worked` (`id` menor y mayor; login antes y después), `frees an identity shared by two users` (la migración no da acceso a ninguna; con un email sin verificar, `account_not_linked`; con los dos lados verificados, se vuelve a vincular) y `activates no password` (la dormida sigue sin valer y conserva su hash, insertada antes y después de la del dueño, que sigue entrando). Cubre: R3, R4, R5.
- [ ] T7 — `apps/web/src/lib/data-source/local/database.test.ts`: `migrates a local database with repeated accounts` (`BUNDLED_MIGRATIONS` hasta `0014`, duplicadas y reapertura; índice presente y datos locales intactos). Cubre: R1, R2.
- [ ] T8 — cola (sin app): `takes a turn once per request` (dos `take()` seguidos y dos a la vez mientras otra petición lo tiene), `gives the turn back` (éxito, error antes y después de tomarlo, `undo` que lanza), `cleans up before the next turn` (dentro de `undo`, con `util.inspect`, la promesa de `take()` de la petición que espera sigue `<pending>`; después se resuelve) y `refuses a turn outside a request` (sin petición y desde una tarea que la sobrevive; la siguiente petición lo obtiene). Cubre: R10, R12, R13.
- [ ] T9 — concurrencia: `signs in both first logins` (mismo email y distinto) y `links by email once` (en los dos: un usuario, una fila, dos sesiones), y `makes a single admin` (instancia vacía, cuatro identidades distintas; y con la primera alta fallida, el admin es la siguiente: trigger de un solo uso con `RAISE(FAIL)`, que falla en el primer INSERT en `account` sea cual sea el orden). El IdP simulado asigna cada identidad por el `nonce` y por el access token, nunca por orden de llegada: los callbacks se cruzan y el test daría fallos intermitentes. Cubre: R6, R7.
- [ ] T10 — concurrencia: `survives the unique index` (`it.each` alta y vinculación por email, con trigger: destino, filas iguales, sin cookie de sesión ni `user_settings`, y el reintento funciona) y `leaves no user behind with two servers`. Cubre: R8.
- [ ] T11 — concurrencia: `does not wait for another login's provider` (discovery ya leído; token y userinfo colgados) y `finishes the request of a client that left` (por socket: escribe, y el siguiente login entra). Cubre: R9, R12.
- [ ] T12 — `oidc-turn-waits.test.ts` (nuevo, por su `vi.mock`): `waits for nothing outside the process while it has the turn` según `design.md` (alta, login, vinculación por email, `account_not_linked`, `account_disabled`, `signup_disabled` y choque; y un login que termina con la cookie `dont_remember` válida, de un login con `rememberMe: false`, y otro con la falsificada, con una firma de 44 caracteres acabada en `=` que sea base64 válido: si no, no se llega a `verify`), comprobando que el turno se tomó en cada caso, y `detects an external wait` (la misma sonda sobre un `run` que espera un temporizador, un evento ajeno, un fichero y un `fetch` avisa en todos). Ejecutarlo 20 veces con carga normal y 20 con la CPU ocupada (14 procesos, parados por PID), con el Node de la CI (`.nvmrc`: `24`, que la CI resuelve a la última 24.x; anotar `node --version`, en local `v24.19.0`), y anotar los fallos en el informe. Si alguno es un falso aviso, el implementer para y responde `blocked`: no relaja la sonda. Cubre: R11.
- [ ] T13 — Mutaciones documentadas en el informe: `await` externo en `validateUserInfo`, en cada hook de `databaseHooks` y en un after hook de plugin → T12 falla; booleano en vez de promesa → T8 falla; sin `undo` → T10 falla. Y estas, cada una por separado:
  - sin la 1.ª sentencia de `dedupe_accounts` (`UPDATE`) → `activates no password` (T6) y `keeps one row per identity` (T5);
  - sin la 2.ª (`DELETE` de usuarios distintos) → `frees an identity shared by two users` (T6);
  - sin la 3.ª (`DELETE` del resto) → `keeps one row per identity` (T5: falla la migración);
  - sin pedir el turno → `signs in both first logins`, `links by email once` y `makes a single admin` (T9);
  - cola por identidad en vez de única → `makes a single admin` (T9, las dos variantes);
  - turno pedido antes de userinfo → `does not wait for another login's provider` (T11, userinfo colgado; la barrera de T9 tampoco se completa);
  - turno soltado antes de la limpieza → `cleans up before the next turn` (T8); si además hay un `await` entre medias, también `makes a single admin` con la primera alta fallida (T9).

  Incluir la tabla de `design.md` revisada contra el BA instalado. Cubre: R2, R3, R4, R5, R6, R7, R8, R9, R10, R11, R12.
- [ ] T14 — Ejecutar `pnpm harness --full` y documentar trazabilidad en `progress/impl_oidc-account-unique.md`. Cubre: R14.
