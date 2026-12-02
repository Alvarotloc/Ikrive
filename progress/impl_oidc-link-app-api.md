# Implementación — oidc-link-app-api (#100)

Rama `feat/oidc-link-app-api`, sin commits. Tasks en vigor hechas: T1–T19, T23–T26 y T31–T33. Las retiradas (T20–T22, T27–T30) no se han tocado. La cola, `turn.ts`, la sonda y los helpers de #108 se reutilizan sin cambiarlos.

## Cambios por archivo

| Archivo | Cambio |
|---|---|
| `packages/shared/src/schemas/auth.ts` | `OIDC_ERROR_CODES` + `email_not_verified`, `email_mismatch`, `already_linked` (T1). |
| `apps/api/src/oidc/errors.ts` | `OidcClient`; códigos `email_not_verified`, `email_does_not_match` → `email_mismatch`, `account_already_linked_to_different_user` → `already_linked` (`state_session_mismatch` ya era `flow_expired`, por `state_`); destinos por flujo: `oidcErrorUrl(baseUrl, code, client)`, `oidcLinkedUrl`, `oidcAppCodeUrl` (T2). |
| `apps/api/src/oidc/plugin.ts` | `startFlow` común (estado, cookie `oidc_flow`, URL; en `link` y `app`, `callbackURL = complete?done=<32 bytes>` y la cookie guarda su SHA-256 en `proof`). `oidcLogin`: `client=web` o `client=app&code_challenge=^[A-Za-z0-9_-]{43}$` (unión de zod, 400 en otro caso; `provider_unavailable` va al destino del flujo). `oidcLink` (POST): 400 `COOKIE_SESSION_REQUIRED` con `Authorization`, 401 sin sesión, 503 `PROVIDER_UNAVAILABLE` sin discovery, 200 `{ url }`; el origen lo comprueba BA. `oidcComplete`: cookie discriminada por `client`, `done` obligatorio en `link` y `app` (comparación sin tiempo variable), sesión en los tres, `createdAt >= startedAt` en `web` y `app`; `link` → `/settings?oidc=linked`; `app` → código de 32 bytes, fila `oidc-app:<sha256>` con `{ userId, challenge }` y 2 min, borra la sesión del navegador y su cookie, `/app-login#code=`. `oidcExchange` (POST `{ code, codeVerifier }`): `Origin` no confiable → 403 antes de gastar nada; `consumeVerificationValue`; SHA-256 del verifier contra el challenge con `timingSafeEqual`; usuario inexistente → 400 `INVALID_CODE`; `createSession` (el hook de desactivados da 403) y `setSessionCookie` (el plugin `bearer` emite `set-auth-token`); 200 `{ user: { id } }`. `OIDC_PATHS` + `/oidc/link` y `/oidc/exchange` (T3–T7). |
| `apps/api/src/auth.ts` | `validateUserInfo` async con `ctx`: tras `account_disabled`, si `getOAuthState()` trae `link`, `getSessionFromCtx` debe ser del usuario del `link` (si no, `state_session_mismatch`) y `emailVerified === true` (si no, `email_not_verified`) (T7). |
| `docs/self-hosting.md` | «Exposición a internet»: rutas `link`, `exchange` y `client=app`, con el límite de 20/min por IP (T7). |
| `apps/api/test/oidc-provider.ts` | `CookieJar` gana `post`, `signIn`, `startLink`/`link` y `startApp`/`loginApp` (y `store`, común con `get`); nuevos `pkce`, `codeOf`, `exchange`, `APP_ORIGIN`, `LINKED_URL`, `linkErrorUrl`, `appErrorUrl`. |
| `apps/api/test/oidc-link.test.ts` (nuevo) | Gate 2: `ignores the destinations of the body`. T8–T11, T13 (vinculación), T16 (vinculación), T23, T26 (vinculación). |
| `apps/api/test/oidc-app.test.ts` (nuevo) | T12, T13 (app), T14, T15, T16 (app), T24, T25, T26 (app). |
| `apps/api/test/oidc-flow.test.ts` | T14: fuera el caso `client=app&code_challenge=<43>` de `rejects an unsupported client` (`client=app` a secas sigue). T18: `link` y `exchange` por POST (con cookie, origen y cuerpo válidos) dan 404 sin OIDC. |
| `apps/api/test/rate-limit.test.ts` | T17: `ENDPOINTS` con método y estado (`link` POST 401, `exchange` POST 400) en los cuatro tests de #91; `does not bypass the limit with dot segments` pasa a `it.each` (`login`, `link`, `exchange`); nuevos `counts every method together` (GET, HEAD y POST por socket) y `adds CORS to a rate-limited exchange`. |
| `apps/api/test/oidc-concurrency.test.ts` | T31: `start(who, app, { client, jar })` inicia `web`, `link` (con la sesión de `jar`) o `app`; `links once: %s`; `survives the unique index: %s` con `link` y `app`. |
| `apps/api/test/oidc-turn-waits.test.ts` | T32: `Case.run` (inicio propio; por defecto `jar.login`) y `page: string \| RegExp`; 14 casos nuevos en `cases`; `an HMAC still under way` en `detects an external wait`. Con T33, 16 tests nuevos en el fichero. T33: la sonda cuenta `runs`; `the queue › takes the turn only in the callback`. |

## Trazabilidad

| R | Test (archivo › nombre) |
|---|---|
| R1 | `oidc-link.test.ts` › `explicit link starts the link flow from a cookie session` |
| R2 | `oidc-link.test.ts` › `links explicitly from a session: %s` (local no verificada, `DISABLE_SIGNUP`, ya vinculada) |
| R3 | `oidc-link.test.ts` › `links explicitly from a session: %s` (después entra por OIDC y por contraseña en la misma cuenta) |
| R4 | `oidc-link.test.ts` › `rejects an explicit link: %s` (5 casos) y `rejects an explicit link: an identity of another user` |
| R5 | `oidc-link.test.ts` › `guards the link endpoint` (401, 400, 403), `answers 503 to a link while the provider is not available` e `ignores the destinations of the body` (destino fijo; 403 `INVALID_CALLBACK_URL`, 415) |
| R6 | `oidc-link.test.ts` › `does not link a user disabled during the flow` |
| R7 | `oidc-link.test.ts` › `stores no provider tokens when linking` (todas las tablas, también tras `app` y su canje) |
| R8 | `oidc-app.test.ts` › `hands a one-time code to the app and exchanges it` |
| R9 | `oidc-app.test.ts` › `rejects an invalid start: %s` (10 casos); `oidc-flow.test.ts` › `rejects an unsupported client: %s` |
| R10 | `oidc-app.test.ts` › `hands a one-time code to the app and exchanges it`, `signs the browser out of the session it had` |
| R11 | `oidc-app.test.ts` › `hands a one-time code to the app and exchanges it` (CORS, Bearer en `/api/me` y `sign-out`) |
| R12 | `oidc-app.test.ts` › `rejects an unknown, used, expired or foreign code`, `rejects a user deleted before the exchange`, `keeps the code usable after a malformed exchange` |
| R13 | `oidc-app.test.ts` › `stores only the hash of the code` |
| R14 | `oidc-app.test.ts` › `rejects a user disabled before the exchange` |
| R15 | `oidc-app.test.ts` › `issues no code outside its flow`, `issues no code for a session of another login`; `oidc-link.test.ts` › `expires a link flow without its cookie or session`, `does not change the flows of the other clients` |
| R16 | `oidc-app.test.ts` › `returns errors in the fragment: …` (IdP conocido y desconocido con `error_description`, `provider_unavailable`, `account_not_linked`); `oidc-link.test.ts` › `returns link errors to settings: %s %j`, `rejects an explicit link: %s` |
| R17 | `rate-limit.test.ts` › `limits the OIDC endpoints per IP without a proxy header: %s`, `does not bypass the limit with dot segments: %s`, `does not bypass the limit of %s with %s`, `counts every method together: %s`, `adds CORS to a rate-limited exchange`, `does not share a bucket between IPs in production: %s` |
| R18 | `oidc-flow.test.ts` › `does not change login without OIDC` |
| R19 | `pnpm harness --full` (abajo) |
| R20 | `oidc-link.test.ts` › `does not link after the session ends or changes: %s` (sesión borrada, otro usuario, usuario borrado) |
| R21 | `oidc-app.test.ts` › `rejects an exchange from an untrusted origin: %s` (sin cookie y con ella; después el código vale), `accepts an exchange without an origin and without cookies` |
| R22 | `oidc-app.test.ts` › `never logs the code, the verifier or the token` |
| R28 | `oidc-concurrency.test.ts` › `links once: %s`; `oidc-turn-waits.test.ts` › `waits for nothing outside the process while it has the turn` (casos `link*` y `app*`), `detects an external wait an HMAC still under way`, `the queue takes the turn only in the callback` |
| R30 | `oidc-concurrency.test.ts` › `survives the unique index: link` y `: app`; `oidc-turn-waits.test.ts` › `link that clashes with the unique index`; `oidc-app.test.ts` › `never logs…` (choque en `app`) |

HMAC medidos por T32 (todos coinciden con `design.md` › Archivos): `link` 1, con `dont_remember` válida 2 y falsificada 2, por renovar 2, por renovar con la falsificada 4; email distinto 1, no verificado 1, identidad ajena 1, sesión de otro usuario 1, sesión borrada 1, desactivado 0, choque 1; `app` 1, `app` con `dont_remember` válida 3. Ninguno con esperas, recursos ni `fetch` con el turno: no ha aparecido ninguna espera fuera del design.

## Mutaciones

En una copia nueva del scratchpad (`mktemp -d`, `node_modules` enlazados entrada a entrada para que la caché de Vitest quedara en la copia), ejecutando solo los ficheros de test afectados, una pasada cada una. Son 19 mutaciones en 18 filas (la de la sesión del navegador tiene dos variantes); todas fallan. Las copias están borradas.

| Mutación | Falla |
|---|---|
| `runTurn` en todas las rutas de `plugins/auth.ts` (T33) | solo `the queue takes the turn only in the callback` (1 de 189 en `oidc-turn-waits`, `oidc-concurrency`, `oidc-turn`, `oidc-flow`, `oidc-link`, `oidc-app`) |
| Sin la firma en `an HMAC still under way` (T32) | solo ese caso |
| Sin la comprobación de sesión en `validateUserInfo` | 3 de `does not link after the session ends or changes` y `link with the session of another user` |
| Sin `email_not_verified` | los 4 casos de verificación de `rejects an explicit link` |
| Sin comprobar `done` | `issues no code outside its flow`, `issues no code for a session of another login`, `expires a link flow without its cookie or session` |
| Sin `createdAt >= startedAt` | `issues no code outside its flow`, `does not complete outside its flow` (#91) |
| Sin el origen en `exchange` | `rejects an exchange from an untrusted origin` sin cookie (con cookie lo para BA) |
| Sin comprobar el usuario en `exchange` | `rejects a user deleted before the exchange` |
| Sin comparar el verifier | `rejects an unknown, used, expired or foreign code` |
| `findVerificationValue` en vez de `consume` | `rejects an unknown, used, expired or foreign code` |
| Código en claro en `verification` | 12, entre ellos `stores only the hash of the code` y `never logs…` |
| Sin borrar la sesión del navegador / solo su cookie | 11 / 2 (`hands a one-time code…`, `signs the browser out…`) |
| `OIDC_PATHS` sin `link` y `exchange` | 21 de `rate-limit.test.ts` |
| `link` con Bearer | `guards the link endpoint` |
| Destino de error de `link` en `/login` | 14 de `oidc-link.test.ts` |
| Sin traducir `already_linked` | `links once: another user`, `rejects an explicit link: an identity of another user` |
| `account_disabled` después de la sesión | 7 (incluidos `link of a disabled user` con 0 HMAC y tests de #108) |
| `link` acepta `callbackURL` en el cuerpo y lo pasa al `state` (Gate 2, aviso 1; copia nueva, solo `oidc-link.test.ts`) | solo `ignores the destinations of the body` (1 de 23) |

## `pnpm harness --full`

Con `nice -n 19 taskset -c 0-3`, una pasada:

```
[OK]    108 features: 100 done, 7 pending, 0 spec_ready, 0 blocked
[OK]    Feature activa: #100 oidc-link-app-api (in_progress)
[OK]    Rama actual: feat/oidc-link-app-api
[OK]    pnpm lint
[OK]    pnpm typecheck
e2e test:            Test Files  2 passed (2)      Tests  6 passed (6)
packages/shared test: Test Files  43 passed (43)   Tests  328 passed (328)
packages/db test:    Test Files  1 passed (1)      Tests  3 passed (3)
apps/api test:       Test Files  56 passed (56)    Tests  851 passed (851)   Duration 61.19s
apps/web test:       Test Files  119 passed (119)  Tests  881 passed (881)   Duration 87.48s
[OK]    pnpm test
[OK]    Arnés en verde.
```

CPU: cada test se ha ejecutado las veces normales; sin carga artificial, sin tandas en paralelo ni pasadas repetidas (decisión 13). Las suites completas, siempre con `nice -n 19 taskset -c 0-3`. No se ha lanzado ningún proceso de fondo.

## Desviaciones y decisiones de detalle

Ninguna desviación del diseño. Detalles que el spec dejaba abiertos:

1. **Cuerpo de `exchange`:** `code` de 1–256 caracteres y `codeVerifier` de 43–128. Un verifier fuera de ese rango es un cuerpo mal formado (400 `VALIDATION_ERROR`, el código no se gasta); uno de 43–128 que no corresponde da `INVALID_CODE` y lo gasta (R12). Lo cubre `keeps the code usable after a malformed exchange`.
2. **403 de `exchange` por origen:** `{ code: 'INVALID_ORIGIN' }`, el mismo código que usa BA cuando hay cookie.
3. **Cuerpo de `link`:** `z.object({}).optional()`. Las claves desconocidas se descartan. Un `callbackURL` confiable (p. ej. `${BASE_URL}/evil`) da 200 y se ignora: el `state` guarda `complete?done=…` y el flujo termina en `/settings?oidc=linked`. Solo uno no confiable lo rechaza el middleware de origen de BA (403 `INVALID_CALLBACK_URL`). Un cuerpo que no es JSON da 415. Lo fija `ignores the destinations of the body` (Gate 2, aviso 1).
4. **Nombres de tests:** el 503 de T10 va en su propio test (`answers 503 to a link while the provider is not available`), porque necesita un discovery que falle desde el arranque. T33 se llama `takes the turn only in the callback`, dentro de `describe('the queue')`. T13 (app) son tres tests `returns errors in the fragment: …`. T15 separa `rejects a user deleted before the exchange`. Añadidos `signs the browser out of the session it had` (R10 con una sesión previa: solo se borra la del flujo, riesgo «cierre de sesión forzado») y `accepts an exchange without an origin and without cookies` (R21: `Origin` ausente se admite).
5. **T18:** las peticiones POST llevan cookie de sesión, origen y un cuerpo válido, para que el 404 no salga de otra comprobación.
6. **T11 (`stores no provider tokens`):** se buscan en todas las tablas (`sqlite_master`) los `access_token`, `refresh_token` e `id_token` que emitió el IdP en los dos flujos.
7. **T25:** el log se comprueba con `LOG_LEVEL=trace` (`app.log.level`), logger y consola. Fastify no emite líneas de nivel `trace` en estos flujos. Los secretos que se buscan: el código, el verifier, el challenge, `done`, el token de la sesión del navegador (borrada al final) y el `set-auth-token`, también codificados en URL.

Para el reviewer: con el choque en `link`, BA no captura el error de `createAccount` y el router responde 500. El puente lo convierte en `complete?error=provider_error` (decisión 11), y `onAuthError` escribe en el log `Unexpected error` sin valores, como en #108.

## Cambios tras Gate 2 («merge con propuestas»)

- Aviso 1: nuevo `oidc-link.test.ts` › `explicit link ignores the destinations of the body`. Comprueba que `callbackURL`, `errorCallbackURL` y `newUserCallbackURL` confiables en el cuerpo dan 200 y no cambian el `state` (`complete?done=…` y `complete`), y que el flujo termina en `/settings?oidc=linked`. Un `callbackURL` no confiable da 403 `INVALID_CALLBACK_URL` y `text/plain` da 415, los dos sin cookie ni fila en `verification`. La mutación (el esquema acepta `callbackURL` y `startFlow` lo pasa a `generateState`), en una copia nueva de `mktemp -d`, con una pasada y solo ese fichero: falla solo ese test.
- Aviso 3: recuentos corregidos (T32: 14 casos; mutaciones: las de la tabla) y la frase sobre el `callbackURL`. No he tocado el código ni el spec.
- `pnpm harness --full` otra vez, con `nice -n 19 taskset -c 0-3` y una pasada: en verde. api 852 tests (uno nuevo), web 881, shared 328, db 3 y e2e 6.
