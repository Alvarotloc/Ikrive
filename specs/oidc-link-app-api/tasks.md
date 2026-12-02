# Tasks — oidc-link-app-api

Sobre #108, ya en `main`. T19, la última. Tests en `apps/api/test/`. «vinculación» = `oidc-link.test.ts` (nuevo), «app» = `oidc-app.test.ts` (nuevo), «concurrencia» = `oidc-concurrency.test.ts` (#108).

## Código

- [x] T1 — `packages/shared/src/schemas/auth.ts`: los tres códigos nuevos de `OIDC_ERROR_CODES`. Cubre: R4, R16.
- [x] T2 — `src/oidc/errors.ts`: códigos y destinos de `link` y `app`. Cubre: R4, R16, R20.
- [x] T3 — `src/oidc/plugin.ts`: `link`, su rama en `complete` y la prueba `done`. Cubre: R1, R2, R3, R5, R7, R15.
- [x] T4 — `src/oidc/plugin.ts`: `client=app` y `code_challenge` en `login`. Cubre: R8, R9.
- [x] T5 — `src/oidc/plugin.ts`: rama `app` de `complete`. Cubre: R7, R8, R10, R13, R15.
- [x] T6 — `src/oidc/plugin.ts`: `exchange`, con `Origin` y usuario borrado. Cubre: R11, R12, R14, R21.
- [x] T7 — `src/auth.ts` (`state_session_mismatch` y `email_not_verified`), `OIDC_PATHS` con los dos endpoints (rate limit) y rutas en `docs/self-hosting.md`. Cubre: R4, R6, R17, R18, R20.

## Tests

- [x] T8 — vinculación: `starts the link flow from a cookie session` (parámetros de la URL, cookie `oidc_flow`) y `links explicitly from a session` (`it.each`: local no verificada, `DISABLE_SIGNUP` y ya vinculada; destino, contraseña y sesión intactas; después entra por OIDC y por contraseña en la misma cuenta). Cubre: R1, R2, R3.
- [x] T9 — vinculación, `it.each` `rejects an explicit link`: email distinto, `email_verified` `false`, `"true"` y ausente, sin email, e identidad de otro usuario → código en `/settings` y cero filas nuevas en `account`. Cubre: R4, R16.
- [x] T10 — vinculación: `guards the link endpoint` (401 sin sesión, 400 con Bearer y con Bearer más cookie, 403 con otro origen, `null` o ninguno, 503 sin discovery; sin cookie ni fila en `verification`). Cubre: R5.
- [x] T11 — vinculación: `does not link a user disabled during the flow` y `stores no provider tokens when linking` (búsqueda de los valores en todas las tablas; también tras un flujo `app`). Cubre: R6, R7.
- [x] T12 — app: `hands a one-time code to the app and exchanges it` (fragmento; ni el token de sesión ni `set-auth-token` en una URL; sesión y cookie del navegador borradas; origen `https://localhost`, `set-auth-token` expuesto por CORS; Bearer en `/api/me` y `sign-out`). Cubre: R8, R10, R11.
- [x] T13 — app: `returns errors in the fragment` (IdP conocido y desconocido con `error_description`, `provider_unavailable`, `account_not_linked`), y en vinculación `returns link errors to settings` (`access_denied`, desconocido, token endpoint 400). Cubre: R16.
- [x] T14 — app: `rejects an invalid start` (`client` desconocido, challenge ausente, corto, largo, repetido y con caracteres no válidos), retirando el caso con challenge válido (no `client=app` a secas) de `rejects an unsupported client` de `oidc-flow.test.ts`. Cubre: R9.
- [x] T15 — app: `rejects an unknown, used, expired or foreign code` (tras un verifier erróneo el correcto tampoco vale; dos canjes en paralelo crean una sesión), `stores only the hash of the code` y `rejects a user disabled before the exchange`; borrado antes del canje → 400. Cubre: R12, R13, R14.
- [x] T16 — app: `issues no code outside its flow` (sin cookie, cookie manipulada, sin sesión y sesión anterior al inicio) y vinculación: `expires a link flow without its cookie or session`. En los dos, `done` ausente, repetido, de otro flujo e inventado; en app, `issues no code for a session of another login` (login con contraseña tras el inicio). Cubre: R15.
- [x] T17 — `rate-limit.test.ts`: añadir `link` y `exchange` a `limits the OIDC endpoints per IP without a proxy header` y a `does not share a bucket between IPs in production` (#91), con su método y su estado por endpoint (hoy fijan GET y 302), y a `does not bypass the limit with dot segments` y `does not bypass the limit of %s with %s`; `counts every method together` (GET, HEAD y POST, por socket), y `adds CORS to a rate-limited exchange`. Cubre: R17.
- [x] T18 — flujo: ampliar `does not change login without OIDC` de `oidc-flow.test.ts` con `link` y `exchange` por POST en 404 (hoy los pide con GET). Cubre: R18.
- [x] T23 — vinculación: `does not link after the session ends or changes` (sesión borrada, otro usuario en el navegador, usuario borrado; cero filas nuevas). Cubre: R20.
- [x] T24 — app: `rejects an exchange from an untrusted origin` (sin cookie y con ella; después el código sigue valiendo) y `accepts only a JSON body` (`text/plain`, formulario y JSON cortado, sin sesión ni código gastado). Cubre: R21.
- [x] T25 — app: `never logs the code, the verifier or the token` (`LOG_LEVEL=trace`, logger y consola; flujo completo, JSON cortado, código como clave, en la query, `Host` no válido, forma absoluta y `/%61pi/`, choque con el índice). Cubre: R22.
- [x] T26 — app: `keeps the code usable after a malformed exchange`, y en vinculación `does not change the flows of the other clients` (`web` sin `done`). Cubre: R12, R15.

## Concurrencia

- T20 (retirado) — En `oidc-account-unique` (#108), T1. Antes cubría: R23, R24, R25, R26, R27.
- T21 (retirado) — En `oidc-account-unique` (#108), T2 y T3. Antes cubría: R28, R29, R31.
- T22 (retirado) — En `oidc-account-unique` (#108), T4. Antes cubría: R30.
- T27 (retirado) — En `oidc-account-unique` (#108), T5 y T6. Antes cubría: R23, R24, R25, R26, R27.
- T28 (retirado) — En `oidc-account-unique` (#108), T7. Antes cubría: R23, R24.
- T29 (retirado) — En `oidc-account-unique` (#108), T9 y T11, y en T31 de este spec. Antes cubría: R28, R29, R31.
- T30 (retirado) — En `oidc-account-unique` (#108), T8 y T10, y en T31 de este spec. Antes cubría: R30.
- [x] T31 — concurrencia: `start` de `createConcurrentApp` gana el inicio de `link` (con sesión) y `app`. En `simultaneous logins`, `links once` con `finishTogether` (mismo usuario: los dos `linked`; otro: `already_linked`; una fila). En `clash with the unique index`, `survives the unique index: %s` gana `link` y `app`: su destino con `provider_error`, filas iguales, ningún usuario nuevo, sin cookie de sesión en `app`, la sesión previa intacta en `link`, y el reintento funciona. Cubre: R28, R30.
- [x] T32 — `oidc-turn-waits.test.ts` (#108): cada `Case` gana un inicio propio para `link` y `app` (hoy todos hacen `jar.login`). Añadir a `waits for nothing outside the process while it has the turn` estos casos, con su número de operaciones HMAC (`hmac`), que debe salir según `design.md` › Archivos:
  - `link` correcto (1), con `dont_remember` válida (2) y falsificada (2), con la sesión por renovar (2) y por renovar con la falsificada (4);
  - `link` con email distinto (1), email no verificado (1), identidad de otro usuario (1), sesión de otro usuario (1), sesión borrada (1), usuario desactivado (0) y choque con el índice (1);
  - `app` (1) y `app` con `dont_remember` válida (3).
  En `detects an external wait`, el caso positivo de `hmacLeft`: `an HMAC still under way` (una firma lanzada sin `await` antes de acabar `run` da `hmacLeft: 1`). Medido en una copia de `main`: avisa con la firma y deja de avisar sin ella. Una sola ejecución (design › Decisiones, 13). Cubre: R28.
- [x] T33 — `oidc-turn-waits.test.ts`: `takes the turn only in the callback`. La sonda cuenta las llamadas a `run`; un login `web`, una vinculación y un flujo `app` con su canje dan una por callback. Mutación documentada en el informe: `runTurn` en todas las rutas de `plugins/auth.ts` → falla solo este test. Medido en una copia de `main` con un login `web`: 3 en vez de 1. Cubre: R28.

## Cierre

- [x] T19 — Ejecutar `pnpm harness --full` y documentar trazabilidad en `progress/impl_oidc-link-app-api.md`. Cubre: R19.
