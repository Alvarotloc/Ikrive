# Tasks — oidc-link-app-api

Requiere #91 en `main`. Tests en `apps/api/test/`. «vinculación» = `oidc-link.test.ts` (nuevo), «app» = `oidc-app.test.ts` (nuevo).

## Código

- [ ] T1 — `packages/shared/src/schemas/auth.ts`: los tres códigos nuevos de `OIDC_ERROR_CODES`. Cubre: R4, R16.
- [ ] T2 — `src/oidc/errors.ts`: códigos y destinos de `link` y `app`. Cubre: R4, R16.
- [ ] T3 — `src/oidc/plugin.ts`: `link`, y su rama en `complete`. Cubre: R1, R2, R3, R5, R7, R15.
- [ ] T4 — `src/oidc/plugin.ts`: `client=app` y `code_challenge` en `login`. Cubre: R8, R9.
- [ ] T5 — `src/oidc/plugin.ts`: rama `app` de `complete`. Cubre: R7, R8, R10, R13, R15.
- [ ] T6 — `src/oidc/plugin.ts`: `exchange`. Cubre: R11, R12, R14.
- [ ] T7 — `src/auth.ts` (`email_not_verified`), `src/app.ts` (rate limit de los dos endpoints) y rutas en `docs/self-hosting.md`. Cubre: R4, R6, R17, R18.

## Tests

- [ ] T8 — vinculación: `starts the link flow from a cookie session` (parámetros de la URL, cookie `oidc_flow`) y `links explicitly from a session` (`it.each`: local no verificada, `DISABLE_SIGNUP` y ya vinculada; destino, contraseña y sesión intactas; después entra por OIDC y por contraseña en la misma cuenta). Cubre: R1, R2, R3.
- [ ] T9 — vinculación, `it.each` `rejects an explicit link`: email distinto, `email_verified` `false`, `"true"` y ausente, sin email, e identidad de otro usuario → código en `/settings` y cero filas nuevas en `account`. Cubre: R4, R16.
- [ ] T10 — vinculación: `guards the link endpoint` (401 sin sesión, 400 con Bearer y con Bearer más cookie, 403 con otro origen, 503 sin discovery; sin cookie ni fila en `verification`). Cubre: R5.
- [ ] T11 — vinculación: `does not link a user disabled during the flow` y `stores no provider tokens when linking` (búsqueda de los valores en todas las tablas; también tras un flujo `app`). Cubre: R6, R7.
- [ ] T12 — app: `hands a one-time code to the app and exchanges it` (fragmento; ni el token de sesión ni `set-auth-token` en una URL; sesión y cookie del navegador borradas; origen `https://localhost`, `set-auth-token` expuesto por CORS; Bearer en `/api/me` y `sign-out`). Cubre: R8, R10, R11.
- [ ] T13 — app: `returns errors in the fragment` (IdP conocido y desconocido con `error_description`, `provider_unavailable`, `account_not_linked`), y en vinculación `returns link errors to settings` (`access_denied`, desconocido, token endpoint 400). Cubre: R16.
- [ ] T14 — app: `rejects an invalid start` (`client` desconocido, challenge ausente, corto, largo, repetido y con caracteres no válidos), retirando `app` con challenge válido del caso `rejects an unsupported client` de `oidc-flow.test.ts`. Cubre: R9.
- [ ] T15 — app: `rejects an unknown, used, expired or foreign code` (tras un verifier erróneo el correcto tampoco vale; dos canjes en paralelo crean una sesión), `stores only the hash of the code` y `rejects a user disabled before the exchange`. Cubre: R12, R13, R14.
- [ ] T16 — app: `issues no code outside its flow` (sin cookie, cookie manipulada, sin sesión y sesión anterior al inicio) y vinculación: `expires a link flow without its cookie or session`. Cubre: R15.
- [ ] T17 — `rate-limit.test.ts`: añadir `link` y `exchange` a `limits the OIDC endpoints per IP without a proxy header` y a `does not share a bucket between IPs in production` (#91), y `adds CORS to a rate-limited exchange`. Cubre: R17.
- [ ] T18 — flujo: ampliar `does not change login without OIDC` de `oidc-flow.test.ts` con `link` y `exchange` en 404. Cubre: R18.
- [ ] T19 — Ejecutar `pnpm harness --full` y documentar trazabilidad en `progress/impl_oidc-link-app-api.md`. Cubre: R19.
