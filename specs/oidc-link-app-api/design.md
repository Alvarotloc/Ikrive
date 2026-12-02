# Design — oidc-link-app-api

Amplía el plugin de Better Auth (BA) de `specs/oidc-login-api/` (#91): mismo proveedor, discovery, cookie `oidc_flow`, `complete`, traducción de errores y rate limit. Contrastado con `main` (#91, #101, #102, #104, #107 y #108 integradas; #108 en 862d005) y con BA 1.7.7: un prototipo completo en una copia de la API (sin IdP real) confirma lo que aquí se afirma; lo que no se ha probado lo dice. Se apoya en #108 (`specs/oidc-account-unique/`: índice único y cola de callbacks, `src/oidc/turn.ts`).

## Decisiones a validar en Gate 1

1. **Vinculación explícita para los usuarios existentes:** ninguno entra por OIDC hasta iniciar sesión con su contraseña y vincularse una vez. La UI es de #92 (botón en Ajustes y mensaje de `account_not_linked`, ya en su acceptance).
2. **Para vincular, el email debe coincidir y estar verificado por el proveedor**, aunque el alta admita uno sin verificar. La cuenta local puede no estarlo: la sesión ya prueba que es suya.
3. **App:** tras entrar, el navegador queda sin sesión web (si ya tenía una, se sale). `/app-login` (#92) pide un toque antes de abrir la app.
4. **Vincular solo en la web:** `link` rechaza Bearer (la cookie `state` debe quedar en el navegador que recibe el callback). La app puede mostrar si está vinculada.
5. **`link` también lleva el límite de 20/min por IP.** #91 desactiva el de BA en `/oidc/*`, así que sin él solo tendría el global de 300/min, y cada llamada escribe en `verification`. Las peticiones sin sesión (401) cuentan.
6. **Vincular otra vez es válido** (200 y `linked`): tras cambiar de issuer, la cuenta antigua sigue apareciendo en `list-accounts`, por lo que #92 no debe impedir repetirlo.
7. **`client=app` deja de ser 400:** modifica el test de #91 que lo rechazaba.
8. (retirada) Pasa a #108.
9. (retirada) Pasa a #108.
10. (retirada) Pasa a #108.
11. **Choque con el índice de #108:** `link` y `app` terminan en `provider_error` en su destino. En `link`, BA no captura el error de `createAccount` (500) y lo redirige el puente.
12. (hecha) La feature se ha partido: #108.
13. **CPU:** los tests de este spec se ejecutan una vez, como el resto de la suite: `oidc-turn-waits.test.ts` tarda unos 2 s. No se piden pasadas con carga como las de T12 de #108, que llegaron a colgar el equipo. Si se quieren, propuesta: 5 pasadas de `oidc-turn-waits` y `oidc-concurrency` con 4 procesos ocupando la CPU, parados por PID; menos de 1 minuto en total. Se avisa antes de lanzarlas.
14. **T33 no tiene requirement propio:** comprueba que la cola solo envuelve el callback (cuenta las llamadas a `run`) y se asigna a R28, que depende de esa cola. Ningún test de #108 detecta envolver todas las rutas (medido: la mutación pasa todos los de `oidc-turn-waits`, `oidc-concurrency`, `oidc-turn` y `oidc-flow`).
15. **Renovar la sesión durante el callback de `link`:** si tiene más de un día, `getSessionFromCtx` la renueva (BD y nueva cookie `session_token` en la redirección a `/settings`). Es el comportamiento de BA en cualquier petición con sesión; no se desactiva.

### Qué ha cambiado respecto a la versión anterior

- Índice único, migración y cola: a `specs/oidc-account-unique/` (#108). Aquí quedan R28 y R30 para `link` y `app`.
- **Tras integrar #108:** contrastado con `turn.ts`, `provider.ts`, `plugins/auth.ts`, `app.ts`, `auth.ts` y sus tests. Corregidos los pasos de `getSessionFromCtx` con el turno (de una a cuatro operaciones HMAC, no una), los nombres de los helpers de test y los casos de T32. Nuevos: el caso `hmacLeft` de la sonda (T32) y T33.
- **Fallo del diseño anterior (R15):** `complete` daba por buena cualquier sesión posterior al inicio. Reproducido: un enlace inicia `client=app` con el challenge del atacante, la víctima entra con contraseña y otro enlace a `complete` emitía un código para esa sesión. En `link` decía `linked` sin vincular. Ahora exige la prueba del callback.
- **R20:** el callback de `link` no miraba la sesión: vinculaba tras cerrarla o cambiar de usuario.
- **R21:** BA solo comprueba `Origin` si hay cookies: `exchange` aceptaba cualquier origen y devolvía `Set-Cookie`.
- **R12:** canjear tras borrar al usuario daba 500 (clave foránea).
- **R17 y R22:** grafías, métodos, cuerpos mal formados y logs tras #101. `trace` incluido.
- `accountLinking`, `validateUserInfo`, códigos de BA y nombres de tests, contrastados con el código. T18: el test existente pide `link` y `exchange` con GET, que daría 404 también con OIDC; pasa a POST.

### Riesgos

- **Cierre de sesión forzado:** un enlace a `login?client=app` con sesión viva en el IdP deja al navegador sin sesión web (efecto de R10). La sesión web anterior no se borra de la BD: queda sin cookie hasta caducar, como en cualquier login.
- **Challenge ajeno:** quien vea el `code_challenge` de una app (historial, log de un proxy) puede hacer su propio login con él y pasarle ese código: la app entraría en la cuenta del atacante. Nuestro log no lo escribe. Lo mitiga #92 (en su acceptance: solo canjea con un verifier pendiente propio y lo borra tras usarlo, también si falla).
- **App maliciosa con el mismo esquema:** PKCE impide canjear un código ajeno, pero no que ella inicie su propio flujo con una sesión viva del IdP. Solo lo evitan los App Links (imposibles con dominios de cada usuario); el toque de `/app-login`, con el aviso «si no lo has iniciado tú, cierra», lo mitiga.
- **`X-Forwarded-For` falsificado:** como en #91 (design › Rate limit). En `exchange` permite esquivar el límite, pero no adivinar: el código tiene 256 bits, es de un uso, dura 2 minutos y necesita su verifier. En `link` hace falta además una sesión. Cuentan también GET y HEAD, aunque respondan 404 (una página ajena puede gastar las 20 de su visitante, como en #91).
- **API de plugins de BA:** `internalAdapter` puede cambiar en una minor; la versión exacta de #91 y los tests de flujo completo lo cubren.
- El email que se compara es el del inicio del flujo: va en el `state`.

## Archivos

| Capa | Archivo | Cambio |
|---|---|---|
| shared | `packages/shared/src/schemas/auth.ts` | `OIDC_ERROR_CODES` + `email_not_verified`, `email_mismatch`, `already_linked` |
| api | `src/oidc/plugin.ts` | `link`, rama `app` de `login` y `complete`, `exchange`, dos rutas más en `OIDC_PATHS` |
| api | `src/oidc/errors.ts` | Códigos y destinos de `link` y `app` |
| api | `src/auth.ts` | Pasos de `link` en `validateUserInfo` |
| docs | `docs/self-hosting.md` | Rutas nuevas en «Exposición a internet» |

`verification` sirve tal cual. Sin UI. `disabledPaths` no cambia: siempre `/verify-password`, y con OIDC además `link-social` y el resto. `disabled-paths.test.ts` crea `auth` sin el plugin, así que no ve `link` ni `exchange`: los cubren T10, T12 y T18. No hay conflicto con #103: su límite es de rutas con `config.rateLimit`; aquí GET, HEAD y POST ya comparten el contador del puente. Solo coinciden en `rate-limit.test.ts` (bloques distintos); si #103 desactiva `exposeHeadRoutes`, aquí HEAD pasa a 404 sin contar.

`link` y `app` pasan por la cola de #108 sin cambiarla. Comparten el callback: `runTurn` (`plugins/auth.ts`) solo envuelve `OIDC_CALLBACK_PATH`, y el turno se toma en `getUserInfo` (`oidc/provider.ts`, `takeTurn`). Con el turno, `link` añade dos pasos, sin nada externo:

- `getSessionFromCtx` dentro de `validateUserInfo`. Llama a `get-session` y verifica `session_token`. Si `dont_remember` llega con forma de firmada, también la verifica; si es válida, termina. Si no, y la sesión tiene más de `updateAge` (1 día), la actualiza en BD (`updateSession`) y pasa por `setSessionCookie`: otra verificación de `dont_remember` si tiene esa forma, y una firma. En total, de una a cuatro operaciones HMAC (medido, abajo).
- `linkOAuthAccount` (BD; `updateUserInfoOnLink` desactivado). No llama a `setSessionCookie`: `link` no crea sesión.

`app` firma como `web` (de una a tres operaciones, #108). Si el usuario está desactivado, `validateUserInfo` sale antes de leer la sesión: cero. `exchange`, `complete` y el inicio de `link` no toman el turno (T33).

Operaciones HMAC de `get-session`, medidas en Node 24.19 (una pasada en una copia de `main`):

| `dont_remember` | Sesión al día | Hay que renovarla |
|---|---|---|
| ausente | 1 | 2 (y escribe en BD) |
| válida | 2 | 2 (no renueva) |
| falsificada, con forma de firma | 2 | 4 (y escribe en BD) |
| sesión borrada de la BD | 1 | — |

## Vinculación y desactivados

`link` es propio en lugar de `link-social`: este acepta scopes, `callbackURL` e `idToken` del cliente. `user.validateUserInfo` (#91) pasa a async y recibe el `ctx`. Antes de escribir la cuenta: `account_disabled`; y, nuevo, si `getOAuthState()` trae `link` (la vinculación por email también llega como `link-account`): sesión ausente o de otro usuario → `state_session_mismatch` (que `toOidcErrorCode` da como `flow_expired`), y `emailVerified !== true` → `email_not_verified`. El resto lo comprueba BA, en este orden: email distinto (`email_does_not_match`; `allowDifferentEmails` sin tocar) e identidad ajena (`account_already_linked_to_different_user`). `accountLinking` se queda por defecto.

Alternativas descartadas:
- **`requireLocalEmailVerified: false`** (vincular por email sin sesión): quien registre antes el email de la víctima conserva la contraseña y accede a sus datos; además está deprecado.
- **Vincular borrando la contraseña y las sesiones previas**: cierra lo anterior, pero deja a usuarios y admin sin entrada si cae el IdP, y conserva canales de notificación o enlaces creados por el atacante.

## Endpoints

```ts
type OidcFlow =
  | { client: 'web'; startedAt: number }                     // #91
  | { client: 'link'; startedAt: number; proof: string }
  | { client: 'app'; startedAt: number; proof: string; challenge: string };
```

- **Prueba del callback (R15):** en `link` y `app`, el `callbackURL` del `state` es `complete?done=<32 bytes aleatorios>` y la cookie guarda su SHA-256 (`proof`). `done` está en la BD y solo sale en la redirección de un callback correcto; `errorCallbackURL` no lo lleva. `web` no cambia (abrir `/` con una sesión propia no da nada).
- **link:** rechaza `Authorization` (400); exige sesión; espera el discovery; genera el `state` como `login`, con `link: { userId, email }`, y la cookie `oidc_flow` con `client: 'link'`. Origen: lo comprueba BA (petición con cookie y `Origin` ausente, `null` o no confiable → 403, antes que la sesión).
- **login:** `client=app` exige `code_challenge` `^[A-Za-z0-9_-]{43}$` y lo guarda en la cookie. El método es siempre S256.
- **complete:** la sesión se exige en los tres flujos; `session.createdAt >= startedAt`, en `web` y `app` (en `link` la sesión es previa). `app`: código de 32 bytes base64url; fila en `verification` (`oidc-app:<sha256>`, valor `{ userId, challenge }`, 2 min), borra sesión y cookie, y redirige. La cookie ata el resultado al navegador que empezó y `done`, al callback de ese flujo: nadie puede pedir un código para una sesión creada por otra vía con un enlace a `complete`.
- **exchange:** rechaza un `Origin` no confiable (`isTrustedOrigin`; ausente se admite: un navegador siempre lo manda en un POST); `consumeVerificationValue` (atómico, un uso), compara SHA-256 del verifier (43–128 caracteres) con `timingSafeEqual`, comprueba que el usuario existe, `createSession` (aplica el hook de desactivados, 403) y `setSessionCookie`, que hace emitir `set-auth-token` a `bearer`. Cuerpo mal formado → 400 (`VALIDATION_ERROR` de BA o `problem+json` de Fastify) sin gastar el código; otro `content-type`, 415.
- **Rate limit:** mecanismo de #91 (`createRateLimit` por endpoint en el puente, con `request.ip`), un contador para cada uno, elegido por el `pathname` que recibe BA: la ruta codificada, con `..`, con `\` o en forma absoluta cuenta igual, y las demás grafías (barra final o doble, mayúsculas, letra codificada tras `/api/auth/`) dan 404 (comprobado por socket). Descartados, por lo mismo que allí, el `rateLimit` del plugin de BA (cubo compartido sin proxy) y las rutas propias de Fastify. Contar solo los canjes fallidos no hace falta: un uso normal es uno por login.

Alternativas descartadas: **`one-time-token`** de BA (sin PKCE, en claro por defecto, comparte la sesión del navegador); **iniciar en el WebView** (`credentials: 'omit'` pierde la cookie `state` y muchos IdP lo bloquean); **token en la URL de retorno** (queda en historial y lo captura otra app); **302 directo al esquema** (Chrome puede bloquearlo sin gesto y elimina la confirmación); **saltar la cookie `state`** (login CSRF).

## Contrato HTTP completo para #92

| Método y ruta | Entrada | Respuesta |
|---|---|---|
| `GET /api/public/auth-config` | — | 200 `{ oidc: { name } \| null }`; 404 en un servidor anterior → sin OIDC (#91) |
| `GET /api/auth/oidc/login` | `client=web` (defecto) o `client=app&code_challenge=…` | 302 al IdP o al destino de error; 400; 429 |
| `POST /api/auth/oidc/link` | cookie; sin cuerpo (y sin `content-type`) o `{}`; otras claves se descartan y un `callbackURL` confiable se ignora (el destino no cambia) | 200 `{ url }`; 400 `COOKIE_SESSION_REQUIRED`; 401; 403 (también `INVALID_CALLBACK_URL` con un `callbackURL` no confiable); 415 con un cuerpo que no es JSON; 429; 503 `PROVIDER_UNAVAILABLE` |
| `POST /api/auth/oidc/exchange` | `{ code, codeVerifier }` | 200 `{ user: { id } }` + `set-auth-token`; 400 `INVALID_CODE` o cuerpo mal formado; 403 desactivado u origen no confiable; 415; 429 |
| `GET /api/auth/list-accounts` | sesión (cookie o Bearer) | sin cambios; algún `providerId: 'oidc'` → vinculada |

Errores `{ code?, message }` de BA (el 403 de desactivado y el 401 no llevan `code`), salvo el 400 de JSON no válido y el 429: `application/problem+json` `{ type, title, status }` con `retry-after`; `$fetch` lo entrega con `status: 429`.

| Flujo | Éxito | Error |
|---|---|---|
| `web` (#91) | `/` | `/login?oidc_error=<code>` |
| `link` | `/settings?oidc=linked` | `/settings?oidc_error=<code>` |
| `app` | `/app-login#code=<code>` | `/app-login#error=<code>` |
| sin cookie de flujo | — | `/login?oidc_error=flow_expired` |

`OIDC_ERROR_CODES` final (cada uno con su mensaje es/en en #92):

| Código | Flujos | Mensaje para el usuario |
|---|---|---|
| `access_denied` | todos | Se canceló o el proveedor lo denegó |
| `signup_disabled` | web, app | Registro cerrado y sin cuenta |
| `account_disabled` | todos | Cuenta desactivada |
| `account_not_linked` | web, app | Ya hay una cuenta con ese email: entrar con contraseña y **vincularla en Ajustes, en la web** |
| `email_missing` | web, app (en `link`, sin email no hay email verificado: `email_not_verified`) | El proveedor no envía un email válido |
| `email_not_verified` | link | El proveedor no declara verificado el email |
| `email_mismatch` (`email_does_not_match`) | link | El email del proveedor no es el de la cuenta |
| `already_linked` (`account_already_linked_to_different_user`) | link | Esa identidad es de otro usuario |
| `flow_expired` | todos | Caducó, es de otro navegador o ha cambiado la sesión: repetir |
| `provider_unavailable` | web, app (en `link`, el 503) | Proveedor no disponible |
| `provider_error` | todos | Cualquier otro fallo |

**Ajustes (#92, solo web):** si `auth-config` trae `oidc`, `list-accounts` da el estado «vinculada» y el botón Vincular hace `POST link` con `fetch` y después `location.assign(url)`; al volver lee `?oidc` u `?oidc_error`. En la app no hay botón.

**`/app-login` (#92):** página pública de la SPA. Lee el fragmento, lo quita del historial, pide **un toque** («Abrir la app») para ir al esquema propio con el código y avisa: «si no has iniciado tú este login, cierra esta página». Con `#error`, muestra su mensaje. Sin fragmento, no abre nada. La API no conoce el esquema.

**App (#92):** genera el verifier (43–128 caracteres base64url) y lo guarda de forma que sobreviva al cierre del proceso; abre `${servidor}/api/auth/oidc/login?client=app&code_challenge=…` en el navegador del sistema; canjea con `authClient.$fetch('/oidc/exchange')` (`onSuccess` ya guarda el token).

## Tests

Reutilizan `createFakeIdp`, `createOidcApp` y `CookieJar` de `test/oidc-provider.ts`. Caducidades con una fila de `verification` modificada en la BD, sin timers reales; la renovación de la sesión, igual, con su `expiresAt`. El origen de la app es `https://localhost` (`TRUSTED_ORIGINS`). `CookieJar` gana un `post` (hoy solo tiene `get`, `land`, `start` y `login`).

Simultaneidad y choque con el índice: en `oidc-concurrency.test.ts` (#108), `createConcurrentApp` con su barrera `finishTogether` y el trigger `clash`. Hoy su `start` solo inicia `web` (`jar.start`): gana la forma de iniciar `link` (con sesión) y `app`.

Sonda de esperas: en `oidc-turn-waits.test.ts` (#108), donde se reutiliza la sonda. Cada `Case` fija su número de operaciones HMAC (`hmac`), que prueba la rama recorrida. Hoy cada caso hace `jar.login`, así que gana un inicio propio para `link` y `app`. En `detects an external wait` falta un caso positivo de `hmacLeft`: lo añade T32.

## Fuera de alcance

UI, esquema de la app y `/app-login` (#92); vincular desde la app; desvincular; varias identidades por usuario como función (nada lo impide); logout en el IdP; App Links; `trustProxy`.
