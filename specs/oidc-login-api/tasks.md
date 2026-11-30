# Tasks — oidc-login-api

Tests en `apps/api/test/`. «flujo» = `oidc-flow.test.ts` (nuevo), «cuentas» = `oidc-accounts.test.ts` (nuevo). Las tasks `(retirada)` no se hacen aquí: están en `specs/oidc-link-app-api/tasks.md` (#100).

## Configuración y discovery

- [ ] T1 — `packages/shared/src/schemas/auth.ts` (`authConfigSchema`, `OIDC_ERROR_CODES`) y export en el índice. Cubre: R10, R33.
- [ ] T2 — Grupo `OIDC_*` en `apps/api/src/config.ts` → `config.OIDC`. Cubre: R1, R2, R3, R4.
- [ ] T3 — Tests en `config.test.ts`: `leaves OIDC off without variables`, `rejects an incomplete OIDC configuration naming the missing variables` (cada combinación, solo `OIDC_PROVIDER_NAME`, sin el secreto en el mensaje), `treats blank OIDC variables as undefined`, `rejects an invalid OIDC issuer URL`; y en `job-cli.test.ts`: `fails with an incomplete OIDC configuration`. Cubre: R1, R2, R3, R4.
- [ ] T4 — Filas en `docs/self-hosting.md`, rutas en «Exposición a internet» y `.env.example` (comentadas); `config-docs.test.ts` › `documents every environment variable` en verde. Cubre: R5.
- [ ] T5 — `jose` como dependencia directa de `apps/api` (misma versión instalada) y `better-auth` a la versión exacta instalada (`1.7.7`, sin `^`) en `apps/api/package.json` y en `apps/web/package.json`, con el lockfile; comprobar que el build y el límite de tamaño siguen en verde. Cubre: R20, R45.
- [ ] T6 — `apps/api/src/oidc/discovery.ts`. Cubre: R6, R7, R8, R9.
- [ ] T7 — Tests en `oidc-discovery.test.ts` (nuevo): `aborts a hanging request`, `rejects an invalid document` (404, no JSON, issuer distinto, URL ausente o no http), `accepts an issuer differing in the trailing slash`, `retries once after 30 s with a single request in flight`, `logs failures without secrets`. Cubre: R7, R8, R9.
- [ ] T8 — `createFakeIdp` y `CookieJar` en `apps/api/test/oidc-provider.ts` (design › Tests). Cubre: R12, R14, R20.

## Proveedor, plugin y conexión

- [ ] T9 — `apps/api/src/oidc/errors.ts`: traducción de códigos y destinos. Cubre: R13, R33.
- [ ] T10 — `apps/api/src/oidc/provider.ts`. Cubre: R7, R12, R15, R16, R20, R21, R22, R23, R32.
- [ ] T11 — Tests en `oidc-provider.test.ts` (nuevo): `aborts hanging token, JWKS and userinfo requests`, `authenticates at the token endpoint with the announced method`, `falls back to RS256`. Cubre: R7, R20.
- [ ] T12 — `apps/api/src/oidc/plugin.ts`: `login` y `complete` (web), cookie `oidc_flow` y 400 para otro `client`. Cubre: R12, R13, R14, R33, R34, R38, R44.
- [ ] T13 — `apps/api/src/auth.ts`: con OIDC, plugin, `disabledPaths`, `onAPIError`, `validateUserInfo` y `rateLimit.customRules` (`false` solo en `/oidc/*` y `/callback/oidc`). Cubre: R1, R46, R17, R18, R24, R25, R26, R27, R31.
- [ ] T14 — `apps/api/src/app.ts`: crear el discovery con el `fetch` de `AppDeps`, lanzarlo sin `await` y conectarlo. Cubre: R6.
- [ ] T42 — Puente de `plugins/auth.ts`, solo con OIDC: límite por `request.ip` con `app.createRateLimit` sobre la ruta ya resuelta (design › Rate limit) y redirección de R35. Cubre: R19, R35, R46.
- [ ] T15 — `modules/auth-config/routes.ts` y registro en `app.ts`. Cubre: R9, R10, R11.
- [ ] T16 — Redacción en `lib/logging.ts`. Cubre: R36.
- T17 — (retirada) `link`: #100, T3. Antes cubría: R28, R29, R30.
- T18 — (retirada) rama `app` y `exchange`: #100, T4–T6. Antes cubría: R37, R39, R40, R41, R42, R43.

## Tests de integración

- [ ] T19 — `auth-config.test.ts` (nuevo): `answers null without OIDC` (y sin ninguna petición de red), `announces the provider name and nothing else` (sin sesión, `no-store`, sin ids ni secretos), `answers null at once while discovery hangs or fails`, `announces the provider after it recovers`, `adds CORS headers for the app`. Cubre: R1, R9, R10, R11.
- [ ] T20 — flujo: `does not change login without OIDC` (alta, login, Bearer, `list-accounts`; `/api/auth/oidc/*` 404) y `keeps password login and sessions working while discovery hangs`. Cubre: R1, R6.
- [ ] T21 — flujo: `sends the authorization request` (parámetros de R12) y `redirects with provider_unavailable`. Cubre: R12, R13.
- [ ] T22 — flujo: `completes the flow and creates a session` (`/api/me` con la cookie, destino `/`, `user_settings`) y `names the user from the available claims`. Cubre: R14, R16.
- [ ] T23 — flujo: `signs in the same account after its email changes`, `does not reuse an account of another issuer with the same sub` y `does not overwrite the user with provider data` (email, nombre y claim `role`). Cubre: R15, R18.
- [ ] T24 — flujo, `it.each` `rejects an invalid identity`: sin `id_token` (con userinfo válido), firma de otra clave, `none`, HS256 con el client secret, `iss`, `aud`, `azp`, `exp`, sin `sub`, sin `nonce` y `nonce` ajeno → `provider_error` y cero filas nuevas. Cubre: R20.
- [ ] T25 — flujo: `reads the profile from userinfo`, `rejects a userinfo with another sub`, `does not mix the email and email_verified sources` y `rejects a missing or invalid email`. Cubre: R21, R22, R23.
- [ ] T26 — flujo: `closes the core social endpoints` (los seis, con y sin sesión, `sign-in/social` con un `idToken` válido y variantes de la ruta con barras y mayúsculas). Cubre: R24.
- [ ] T27 — flujo: `maps every failure to a stable code` (error del IdP conocido y desconocido, con `error_description`; token endpoint 400) y `expires the flow` (sin state, desconocido, repetido, caducado y cookie de otro navegador). Cubre: R33, R34.
- [ ] T28 — flujo: `redirects when the callback fails without a redirect` (usuario desactivado entre `validateUserInfo` y la sesión, forzado con un trigger o espía). Cubre: R35.
- [ ] T29 — `rate-limit.test.ts`, con `remoteAddress` y sin cabecera de proxy: `limits the OIDC endpoints per IP without a proxy header` (`it.each` login, complete y callback: la IP A recibe 429 en la petición 21, `application/problem+json` con `retry-after` y, en el callback, sin redirección; la IP B sigue igual; otro endpoint de A también) y `does not bypass the limit with dot segments` (socket real con `node:http`, porque `inject` normaliza la ruta: `/api/auth/x/../oidc/login` y `%2e%2e`). Cubre: R19, R35.
- [ ] T43 — `rate-limit.test.ts`, con `NODE_ENV=production` y OIDC: `does not share a bucket between IPs in production` (6 IP × 20 peticiones en el mismo endpoint, ninguna 429: el cubo de Better Auth es de 100 por 10 s) y `keeps the Better Auth limit on other auth routes` (cuarto `sign-in/email` en 10 s: 429 con `{ message }` y `x-retry-after`, con y sin OIDC; el cubo es global al proceso: aislar cada caso con `vi.resetModules` o su propia IP en `X-Forwarded-For`). Cubre: R1, R19, R46.
- [ ] T30 — `logging.test.ts`: `redacts the OIDC query` (variantes de R36) y flujo: `never logs code, state or tokens` con `logStream`. Cubre: R36.
- [ ] T31 — cuentas: `makes the first OIDC user admin` (con y sin `DISABLE_SIGNUP`) y `rejects an OIDC user without an account when sign-up is disabled` (y admite al ya vinculado). Cubre: R17, R25.
- [ ] T32 — cuentas, `it.each` `links by email only when both sides are verified`: `email_verified` `true`, `false`, `"true"`, `"false"`, `1`, ausente y claim `emailVerified: true`, con local verificada y no verificada; comprueba filas, contraseña y verificación. Cubre: R22, R26, R27.
- [ ] T33 — cuentas: `creates an unverified account from an unverified email` (R16) y `does not change the password or sessions of the pre-registered account`. Cubre: R16, R27.
- T34 — (retirada) vinculación explícita: #100, T8–T10. Antes cubría: R28, R29, R30.
- [ ] T35 — cuentas: `neither signs in nor links a disabled account` (ya vinculada, por email con y sin verificar). Cubre: R31.
- [ ] T36 — cuentas: `stores no provider tokens` (alta, nuevo login, vinculación implícita, y búsqueda de los valores en todas las tablas). Cubre: R32.
- T37 — (retirada) #100, T12 y T13. Antes cubría: R37, R39, R40.
- [ ] T38 — flujo: `rejects an unsupported client` (`app` con y sin challenge, valor desconocido, vacío y repetido: 400, sin cookie ni fila en `verification`). Cubre: R38.
- T39 — (retirada) #100, T15. Antes cubría: R41, R42, R43.
- [ ] T40 — flujo: `does not complete outside its flow` (sin cookie, cookie manipulada, sin sesión y sesión anterior al inicio; con un error en la query tampoco llega al éxito). Cubre: R44.
- [ ] T41 — Ejecutar `pnpm harness --full` y documentar trazabilidad en `progress/impl_oidc-login-api.md`. Cubre: R45.
