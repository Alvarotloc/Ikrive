# Review — #100 oidc-link-app-api

**Veredicto:** APPROVED

Revisado: `git diff main...HEAD` (spec, `feature_list.json`, `progress/current.md`), `git diff` y los nuevos `apps/api/test/oidc-link.test.ts`, `apps/api/test/oidc-app.test.ts` y `progress/impl_oidc-link-app-api.md`, todos leídos enteros. «Medido» quiere decir que lo he ejecutado yo; «leído», que lo he comprobado en el código (del repo o de Better Auth 1.7.7 en `node_modules`).

## Trazabilidad requirements ↔ tests

- R1: [x] `oidc-link.test.ts` › `starts the link flow from a cookie session`: comprueba 200 `{ url }` con todos los parámetros de #91 R12, la cookie `oidc_flow` (HttpOnly, Lax, 600 s), la cookie `state` y `link: { userId, email }` en la fila de `verification`. También con el cuerpo `{}`.
- R2: [x] `links explicitly from a session: %s`: los tres casos (local no verificada, `DISABLE_SIGNUP` y ya vinculada) terminan en `LINKED_URL`, con una sola fila `oidc` del usuario, la fila `credential` y las sesiones iguales que antes, y `/api/me` en 200.
- R3: [x] El mismo test: después hay un login OIDC en otro navegador que entra en el mismo `id`, la contraseña da 200 y no se crea ningún usuario.
- R4: [x] `rejects an explicit link: %s` (5 casos) y `…: an identity of another user`: cada uno con su código en `/settings` y `authRows` sin cambios.
- R5: [x] `guards the link endpoint` (401 sin sesión y sin origen, 400 `COOKIE_SESSION_REQUIRED` con Bearer y con Bearer más cookie, 403 con otro origen, con `null` o sin origen; sin `set-cookie` ni filas en `verification`) y `answers 503 to a link while the provider is not available`.
- R6: [x] `does not link a user disabled during the flow`: termina en `account_disabled`, sin cambios en BD (también en sesiones) y sin cuenta `oidc`.
- R7: [x] `stores no provider tokens when linking`: busca en todas las tablas los ≥6 tokens que emitió el IdP en `link` y en `app` con su canje, y los tres campos de token de la cuenta están a `null`.
- R8: [x] `hands a one-time code to the app and exchanges it`: el fragmento tiene la forma `#code=<43>`, el código solo aparece en la página final y ningún token de sesión pasa por una URL. Que sea de un solo uso lo prueba R12.
- R9: [x] `rejects an invalid start: %s` (10 casos: 400, sin cookie, sin `location` y sin filas) y `oidc-flow.test.ts` › `rejects an unsupported client`.
- R10: [x] `hands a one-time code…` (cero sesiones en BD y sin cookie `session_token`) y `signs the browser out of the session it had`.
- R11: [x] El mismo test: 200 `{ user: { id } }`, `set-auth-token` con su sesión en BD, `access-control-allow-origin` y `expose-headers` para `https://localhost`, Bearer válido en `/api/me` y `sign-out` lo invalida.
- R12: [x] `rejects an unknown, used, expired or foreign code` (código desconocido, usado, caducado, otro verifier y después el correcto, el challenge usado como verifier, dos canjes en paralelo dan `[200, 400]`), `rejects a user deleted before the exchange` y `keeps the code usable after a malformed exchange`.
- R13: [x] `stores only the hash of the code`: el identificador es `oidc-app:<sha256>`, el valor `{ userId, challenge }` y caduca en ≤2 min. Ni el código ni el verifier están en `verification`.
- R14: [x] `rejects a user disabled before the exchange`: 403, sin `set-auth-token`, sin `set-cookie` y sin sesiones.
- R15: [x] `issues no code outside its flow`, `issues no code for a session of another login`, `expires a link flow without its cookie or session` y `does not change the flows of the other clients`. Cubren: sin cookie, cookie falsificada, `done` ausente, repetido, ajeno, inventado o vacío, sin sesión, sesión anterior al inicio y el segundo `complete`. Mutación medida: sin comprobar `done`, fallan esos 3 tests.
- R16: [x] `returns errors in the fragment: …` (4 tests) y `returns link errors to settings: %s %j`: destino y código exactos, y `evil` no aparece en la página.
- R17: [x] `rate-limit.test.ts`: los 5 endpoints, cada uno con su método y su estado, en `limits … without a proxy header`, `does not share a bucket between IPs in production`, `does not bypass the limit with dot segments` y `does not bypass the limit of %s with %s`. Nuevos: `counts every method together` y `adds CORS to a rate-limited exchange`.
- R18: [x] `oidc-flow.test.ts` › `does not change login without OIDC`: `link` y `exchange` por POST, con cookie, origen y cuerpo válidos, dan 404.
- R19: [x] `pnpm harness --full` en verde (medido, abajo).
- R20: [x] `does not link after the session ends or changes: %s` (sesión borrada, otro usuario en el navegador, usuario borrado): `flow_expired` en `/settings` y BD sin cambios. Mutación medida: sin la comprobación de sesión en `validateUserInfo` fallan 4 tests (los 3 de este test y `link with the session of another user` de la sonda).
- R21: [x] `rejects an exchange from an untrusted origin: %s` (4 casos, con cookie y sin ella: 403, sin token, sin cookie, sin sesión; después el código vale) y `accepts an exchange without an origin and without cookies`.
- R22: [x] `never logs the code, the verifier or the token`: `LOG_LEVEL=trace`, el logger y los 6 métodos de `console`. Busca el código, el verifier, el challenge, `done`, el token de sesión del navegador (firmado y sin firmar) y `set-auth-token`, en claro y codificados en URL, con cuerpos mal formados, la query, un `Host` no válido, la forma absoluta, `/%61pi/` y el choque con el índice. Primero comprueba que el log no está vacío (`/api/auth/oidc/exchange` y `Unable to create OAuth user`).
- R28: [x] `oidc-concurrency.test.ts` › `links once: %s` (con `finishTogether`: el mismo usuario da `[linked, linked]`, otro usuario `linked` y `already_linked`; una fila, la del ganador). `oidc-turn-waits.test.ts`: 14 casos `link*` y `app*`, `an HMAC still under way` y `the queue › takes the turn only in the callback`.
- R30: [x] `survives the unique index: link` y `…: app`: `provider_error` en el destino de cada flujo, BD (con `user_settings`) sin cambios, la sesión previa de `link` sigue viva, `app` no deja cookie y el reintento funciona. También `link that clashes with the unique index` (sonda) y el choque de `app` en `never logs…`.

## Tasks

- T1–T19, T23–T26 y T31–T33: [x]. Las retiradas (T20–T22, T27–T30) no tienen checkbox. He comparado el `tasks.md` con el de HEAD: solo cambian las casillas (medido con `diff` tras normalizar `[x]`).

## Checkpoints

- C1: [x] `pnpm harness` en código 0; solo #100 activa; rama `feat/oidc-link-app-api`.
- C2: [x] Los tres ficheros del spec. EARS con un `DEBE` por requirement y la tabla de acceptance completa. Tasks en `[x]`. Cada R tiene su test, abierto y leído.
- C3: [x] El diff solo toca los ficheros de `design.md` › Archivos y los tests de `design.md` › Tests y de las tasks. No incluye cambios de otras features ni refactors: la extracción de `store` en `CookieJar` es necesaria para `post`.
- C4: [x] Sigue la estructura de #91 (`src/oidc/`, endpoints de Better Auth con `APIError`, sin módulo de dominio): es lo que fija el design. Sin cambios de BD (se reutiliza `verification`). Sin UI. Los tres códigos nuevos están en `@ikrive/shared`.
- C5: [x] Sin `any`, `@ts-ignore`, `console.log` ni TODOs (grep del diff y de los dos tests nuevos). No hay fechas ni ficheros.
- C6: [x] `pnpm harness --full` en verde. Tests sobre SQLite en memoria, sin mocks de BD, que afirman estado, cuerpo, filas y cabeceras. Sin UI, así que no hacen falta capturas.
- C7: [x] `impl_<name>.md` tiene archivos, mapa y salida. `current.md` está al día. `docs/PLAN.md` no cambia (la fase OIDC sigue abierta hasta #92).

## Verificación medida

- `nice -n 19 taskset -c 0-3 pnpm harness --full`, una pasada: exit 0. Lint, typecheck y tests en OK: api 56 ficheros y 851 tests, web 119/881, shared 43/328, db 1/3, e2e 2/6. Mismos recuentos que el informe.
- Copia en `mktemp -d` del scratchpad (`node_modules` enlazados entrada a entrada), una pasada por mutación, solo con los ficheros afectados y `--maxWorkers=2`. La copia ya está borrada.
  - Sin mutar, `oidc-turn-waits`, `oidc-link`, `oidc-app` y `oidc-concurrency`: 100 de 100.
  - **T33**: `runTurn` en todas las rutas de `plugins/auth.ts`. Falla solo `the queue › takes the turn only in the callback` (1 de 189 en `oidc-turn-waits`, `oidc-link`, `oidc-app`, `oidc-concurrency`, `oidc-turn` y `oidc-flow`), como dice el informe.
  - **R20**: sin la comprobación de sesión en `validateUserInfo`. Fallan 4 tests (arriba).
  - **R15**: sin comprobar `done`. Fallan 3 tests (arriba).
  - Una sonda del cuerpo de `link`, temporal y solo en la copia (resultados en el punto 2).
- Leído en Better Auth 1.7.7: `consumeVerificationValue` borra la fila en una transacción y devuelve `null` si ha caducado, así que el código caducado queda gastado. `linkOAuthAccount` llama a `validateUserInfo` con `action: 'link-account'`, el `userInfo` del proveedor y `id: link.userId`, y después compara el email y busca al dueño de la identidad: el `emailVerified` que mira `auth.ts` es el del proveedor, como pide R2/R4. El proveedor de #91 solo devuelve `raw`, así que no se guardan tokens (R7).

## Puntos pedidos por el leader

1. **Seguridad.** No encuentro ningún fallo.
   - Vinculación: `validateUserInfo` comprueba que la sesión del callback es la del usuario del `state` (R20) y que `emailVerified === true` antes de que Better Auth compare el email y la identidad ajena.
   - `complete` exige la prueba `done`: su SHA-256 está en la cookie firmada y la comparación es de tiempo constante. La cookie caduca en el mismo `complete`, así que no se reutiliza.
   - PKCE: el challenge se valida con `^[A-Za-z0-9_-]{43}$` en el login, en la cookie y en la fila. El verifier se compara con `timingSafeEqual` y el código se consume antes de compararlo, así que es de un solo uso aunque el verifier sea erróneo.
   - Origen en `exchange` antes de gastar nada.
   - Usuario desactivado: 0 HMAC en el callback y 403 en el canje por el hook. Usuario borrado: 400 `INVALID_CODE`.
   - El token no pasa por ninguna URL ni por el log (R8 y R22).
2. **Los cuatro detalles abiertos.**
   - Verifier fuera de 43–128 → 400 sin gastar el código. Coherente: R12 limita `INVALID_CODE` a un verifier de 43–128, el design trata el cuerpo mal formado como 400 sin gastar, y la app de #92 siempre genera 43–128.
   - `exchange` desde un origen no confiable → 403 `INVALID_ORIGIN`. Coherente con R21 y con el contrato (403 «origen no confiable»). Es el mismo código que da BA cuando hay cookie, y #92 lo distingue del 403 de desactivado, que no lleva `code`.
   - Cuerpo de `link`. Medido: sin cuerpo y con `{}`, 200. Una clave desconocida (`{foo:1}`) se descarta: 200. Un `callbackURL` no confiable da 403 `INVALID_CALLBACK_URL` (middleware de BA). Uno confiable (`${BASE_URL}/evil`) da **200 y se ignora**: el `state` guardado sigue llevando `…/oidc/complete?done=…`. El destino no cambia nunca, pero la frase del informe («un `callbackURL` … lo rechaza … (403)») solo vale para los no confiables. Un cuerpo que no es JSON da 415. Coherente con el spec; ver Avisos.
   - Reparto de tests: el 503 va aparte porque necesita un discovery que falle desde el arranque. Los tests añadidos (`signs the browser out of the session it had`, `accepts an exchange without an origin and without cookies` y `rejects a user deleted before the exchange`, que se separa de T15) refuerzan R10, R21 y R12 sin contradecir nada.
3. **Cola de #108.** `src/oidc/turn.ts`, `provider.ts` y `plugins/auth.ts` no están en el diff. T32 tiene los 14 casos de la task con los HMAC del design (1, 2, 2, 2, 4; 1, 1, 1, 1, 1, 0, 1; 1, 3), y `an HMAC still under way` espera `{ hmacLeft: 1 }` con una firma lanzada sin `await`. T33 y su mutación los he medido (arriba).
4. **Tests de #91.**
   - `oidc-flow.test.ts`: solo sale el caso `client=app&code_challenge=<43>` (T14) y `link`/`exchange` pasan a POST (T18).
   - `rate-limit.test.ts`: `ENDPOINTS` gana método y estado. Los tres endpoints de #91 conservan sus 302 y todas sus aserciones, también las grafías 404 y `callback/%6fidc` dentro del caso `login`. Los tests nuevos son los de T17.
   - `oidc-provider.ts`: `get` hace lo mismo, ahora con `store`. El resto son helpers nuevos.
5. **Contrato para #92 y `docs/self-hosting.md`.**
   - Rutas, entradas, estados y códigos (`COOKIE_SESSION_REQUIRED`, `PROVIDER_UNAVAILABLE`, `INVALID_CODE`, 403, 415 y 429 con CORS) coinciden con el design.
   - Destinos de los tres flujos: `/settings?oidc=linked`, `/settings?oidc_error=`, `/app-login#code=` y `#error=`. Sin cookie de flujo, `/login?oidc_error=flow_expired`.
   - `OIDC_ERROR_CODES` final igual que la tabla.
   - `self-hosting.md` lista las rutas nuevas y el límite de 20/min por IP: es correcto, porque `OIDC_PATHS` incluye las cinco.

## Hallazgos

Ninguno bloqueante.

## Avisos para el humano (no bloquean)

1. **Cuerpo de `link` con un `callbackURL` confiable** (medido): responde 200 y lo ignora; solo uno no confiable da 403. El destino es fijo, así que no hay riesgo, pero el punto 3 de «Desviaciones» del informe lo describe mal, y ningún test fija este comportamiento. El contrato del design para `link` tampoco menciona el 415 de un cuerpo que no es JSON (medido).
2. **`code_challenge_method` se ignora** (leído: el objeto zod de `loginQuery` no es estricto). `client=app&code_challenge=<43>&code_challenge_method=plain` se acepta y se trata como S256. No es un riesgo (S256 es lo más estricto), pero una app que usara `plain` fallaría en el canje con `INVALID_CODE`. #92 siempre usa S256, como dice el design.
3. **Recuentos inexactos en el rastro:** `impl_*.md` y `current.md` dicen «16 casos nuevos» en T32, pero `cases` tiene 14; con `an HMAC still under way` y T33 salen 16 tests nuevos en el fichero. `current.md` habla de «19 mutaciones» y la tabla del informe tiene 17 filas (18 variantes). No afecta a la cobertura.
4. Con el choque en `link`, BA no captura el error de `createAccount` y el log recibe `Unexpected error` sin valores (decisión 11, como en #108). Es lo previsto.
5. **CPU:** no he lanzado pasadas con carga (decisión 13). Si se quieren, la propuesta del design es esta: 5 pasadas de `oidc-turn-waits` y `oidc-concurrency` con 4 procesos ocupando la CPU, parados por PID, menos de 1 minuto en total. Hay que avisar antes.

## Cambios requeridos

Ninguno.

## Tras Gate 2 («merge con propuestas», avisos 1 y 3)

**Veredicto:** APPROVED, se mantiene.

- **Test nuevo** `oidc-link.test.ts` › `explicit link ignores the destinations of the body`. Leído: afirma lo que dice el informe. Con `callbackURL`, `errorCallbackURL` y `newUserCallbackURL` confiables (`${BASE_URL}/evil`) y una clave desconocida, el resultado es:
  - 200;
  - el `state` guardado tiene `callbackURL` = `…/oidc/complete?done=<43>` y `errorURL` = `…/oidc/complete`, sin `evil` en ningún sitio;
  - el flujo termina en `/settings?oidc=linked` con una fila `oidc`.

  Con un `callbackURL` no confiable da 403 `INVALID_CALLBACK_URL`, y con `text/plain` da 415. En los dos casos, sin `set-cookie` ni filas en `verification`. Coincide con lo que medí en la primera revisión (200 ignorado, 403 y 415).
- **Mutación** (medida en una copia nueva de `mktemp -d`, ya borrada, con una pasada y solo `oidc-link.test.ts`): el esquema del cuerpo acepta `callbackURL` y `startFlow` lo pasa a `generateState`. Falla solo `ignores the destinations of the body`, 1 de 23, porque el `callbackURL` guardado pasa a ser `http://localhost:3000/evil`.
- **Alcance:** el `--stat` de los ficheros con seguimiento es idéntico al de la primera revisión, salvo `design.md` (una fila) y `progress/current.md`. `oidc-link.test.ts` pasa de 345 a 381 líneas, que son las del test nuevo, y `oidc-app.test.ts` sigue en 505. El código no ha cambiado.
- **Contrato** (`design.md`, fila de `POST /api/auth/oidc/link`): las claves desconocidas se descartan, un `callbackURL` confiable se ignora, 403 `INVALID_CALLBACK_URL` con uno no confiable y 415 con un cuerpo que no es JSON. Coincide con lo medido.
- **Recuentos corregidos:**
  - `impl_*.md` dice «14 casos nuevos en `cases`… con T33, 16 tests nuevos», y `current.md` lo mismo. Es correcto.
  - Mutaciones: «19 mutaciones en 18 filas». La tabla tiene 18 filas y una de ellas con dos variantes, así que también es correcto.
  - La frase del `callbackURL` (punto 3 de «Desviaciones») ya distingue el confiable del no confiable.
- **`nice -n 19 taskset -c 0-3 pnpm harness --full`**, una pasada: exit 0. Lint y typecheck en OK. api 56 ficheros y 852 tests (uno más), web 119/881, shared 43/328, db 1/3, e2e 2/6.

Siguen abiertos, sin bloquear, los avisos 2 (`code_challenge_method` se ignora), 4 (log `Unexpected error` con el choque en `link`) y 5 (pasadas con carga no ejecutadas).
