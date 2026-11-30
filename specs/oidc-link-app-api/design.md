# Design — oidc-link-app-api

Amplía el plugin de Better Auth (BA) de `specs/oidc-login-api/` (#91): mismo proveedor, discovery, cookie `oidc_flow`, `complete`, traducción de errores y rate limit. El prototipo de #91 (fuera del repo, sin IdP real) ya confirmó la vinculación explícita, los tokens no guardados y el canje con `set-auth-token`. **Requiere #91 en `main`.**

## Decisiones a validar en Gate 1

1. **Vinculación explícita para los usuarios existentes:** ninguno entra por OIDC hasta iniciar sesión con su contraseña y vincularse una vez. La UI es de #92 (botón en Ajustes y mensaje de `account_not_linked`, ya en su acceptance).
2. **Para vincular, el email debe coincidir y estar verificado por el proveedor**, aunque el alta admita uno sin verificar. La cuenta local puede no estarlo: la sesión ya prueba que es suya.
3. **App:** tras entrar, el navegador queda sin sesión web (si ya tenía una, se sale). `/app-login` (#92) pide un toque antes de abrir la app.
4. **Vincular solo en la web:** `link` rechaza Bearer (la cookie `state` debe quedar en el navegador que recibe el callback). La app puede mostrar si está vinculada.
5. **`link` también lleva el límite de 20/min por IP.** #91 desactiva el de BA en `/oidc/*`, así que sin él solo tendría el global de 300/min, y cada llamada escribe en `verification`. Las peticiones sin sesión (401) cuentan.
6. **Vincular otra vez es válido** (200 y `linked`): tras cambiar de issuer, la cuenta antigua sigue apareciendo en `list-accounts`, por lo que #92 no debe impedir repetirlo.
7. **`client=app` deja de ser 400:** modifica el test de #91 que lo rechazaba.

### Riesgos

- **App maliciosa con el mismo esquema:** PKCE impide canjear un código ajeno, pero no que ella inicie su propio flujo con una sesión viva del IdP. Solo lo evitan los App Links (imposibles con dominios de cada usuario); el toque de `/app-login`, con el aviso «si no lo has iniciado tú, cierra», lo mitiga.
- **`X-Forwarded-For` falsificado:** como en #91 (design › Rate limit). En `exchange` permite esquivar el límite, pero no adivinar: el código tiene 256 bits, es de un uso, dura 2 minutos y necesita su verifier. En `link` hace falta además una sesión.
- **API de plugins de BA:** `internalAdapter` puede cambiar en una minor; la versión exacta de #91 y los tests de flujo completo lo cubren.
- El email que se compara es el del inicio del flujo: va en el `state`.

## Archivos

| Capa | Archivo | Cambio |
|---|---|---|
| shared | `packages/shared/src/schemas/auth.ts` | `OIDC_ERROR_CODES` + `email_not_verified`, `email_mismatch`, `already_linked` |
| api | `src/oidc/plugin.ts` | `link`, rama `app` de `login` y `complete`, `exchange` |
| api | `src/oidc/errors.ts` | Códigos y destinos de `link` y `app` |
| api | `src/auth.ts` | Paso `email_not_verified` de `validateUserInfo` |
| api | `src/app.ts` | Los dos endpoints en `oidcPaths` (límite del puente, #91) |
| docs | `docs/self-hosting.md` | Rutas nuevas en «Exposición a internet» |

Sin migración: `account` y `verification` sirven. Sin UI. Con #91, `disabledPaths` sigue cerrando `link-social` y el resto.

## Vinculación y desactivados

`link` es propio en lugar de `link-social`: este acepta scopes, `callbackURL` e `idToken` del cliente. `user.validateUserInfo` (#91), antes de escribir la cuenta: `account_disabled` y, nuevo, `link-account` con `emailVerified !== true` → `email_not_verified`. El resto lo comprueba BA: email distinto (`email_does_not_match`; `allowDifferentEmails` sin tocar) e identidad ajena (`account_already_linked_to_different_user`). `accountLinking` se queda por defecto.

Alternativas descartadas:
- **`requireLocalEmailVerified: false`** (vincular por email sin sesión): quien registre antes el email de la víctima conserva la contraseña y accede a sus datos; además está deprecado.
- **Vincular borrando la contraseña y las sesiones previas**: cierra lo anterior, pero deja a usuarios y admin sin entrada si cae el IdP, y conserva canales de notificación o enlaces creados por el atacante.

## Endpoints

```ts
type OidcFlow =
  | { client: 'web'; startedAt: number }                     // #91
  | { client: 'link'; startedAt: number }
  | { client: 'app'; startedAt: number; challenge: string };
```

- **link:** rechaza `Authorization` (400); exige sesión; espera el discovery; genera el `state` como `login`, con `link: { userId, email }`, y la cookie `oidc_flow` con `client: 'link'`.
- **login:** `client=app` exige `code_challenge` `^[A-Za-z0-9_-]{43}$` y lo guarda en la cookie. El método es siempre S256.
- **complete:** la sesión se exige en los tres flujos; `session.createdAt >= startedAt`, en `web` y `app` (en `link` la sesión es previa). `app`: código de 32 bytes base64url; fila en `verification` (`oidc-app:<sha256>`, valor `{ userId, challenge }`, 2 min), borra sesión y cookie, y redirige. La cookie ata el resultado al navegador que empezó: nadie puede pedir un código para una sesión ajena con un enlace a `complete`.
- **exchange:** `consumeVerificationValue` (atómico, un uso), compara SHA-256 del verifier (43–128 caracteres) con `timingSafeEqual`, `createSession` (aplica el hook de desactivados, 403) y `setSessionCookie`, que hace emitir `set-auth-token` a `bearer`. Cuerpo mal formado → 400 de BA.
- **Rate limit:** mecanismo de #91 (`createRateLimit` por endpoint en el puente, con `request.ip`), un contador para cada uno. Descartados, por lo mismo que allí, el `rateLimit` del plugin de BA (cubo compartido sin proxy) y las rutas propias de Fastify. Contar solo los canjes fallidos no hace falta: un uso normal es uno por login.

Alternativas descartadas: **`one-time-token`** de BA (sin PKCE, en claro por defecto, comparte la sesión del navegador); **iniciar en el WebView** (`credentials: 'omit'` pierde la cookie `state` y muchos IdP lo bloquean); **token en la URL de retorno** (queda en historial y lo captura otra app); **302 directo al esquema** (Chrome puede bloquearlo sin gesto y elimina la confirmación); **saltar la cookie `state`** (login CSRF).

## Contrato HTTP completo para #92

| Método y ruta | Entrada | Respuesta |
|---|---|---|
| `GET /api/public/auth-config` | — | 200 `{ oidc: { name } \| null }`; 404 en un servidor anterior → sin OIDC (#91) |
| `GET /api/auth/oidc/login` | `client=web` (defecto) o `client=app&code_challenge=…` | 302 al IdP o al destino de error; 400; 429 |
| `POST /api/auth/oidc/link` | cookie; sin cuerpo o `{}` | 200 `{ url }`; 400 `COOKIE_SESSION_REQUIRED`; 401; 403; 429; 503 `PROVIDER_UNAVAILABLE` |
| `POST /api/auth/oidc/exchange` | `{ code, codeVerifier }` | 200 `{ user: { id } }` + `set-auth-token`; 400 `INVALID_CODE`; 403 desactivado; 429 |
| `GET /api/auth/list-accounts` | sesión (cookie o Bearer) | sin cambios; algún `providerId: 'oidc'` → vinculada |

Errores `{ code, message }` de BA, salvo el 429: `application/problem+json` `{ type, title, status }` con `retry-after`; `$fetch` lo entrega con `status: 429`.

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
| `flow_expired` | todos | Caducó o es de otro navegador: repetir |
| `provider_unavailable` | web, app (en `link`, el 503) | Proveedor no disponible |
| `provider_error` | todos | Cualquier otro fallo |

**Ajustes (#92, solo web):** si `auth-config` trae `oidc`, `list-accounts` da el estado «vinculada» y el botón Vincular hace `POST link` con `fetch` y después `location.assign(url)`; al volver lee `?oidc` u `?oidc_error`. En la app no hay botón.

**`/app-login` (#92):** página pública de la SPA. Lee el fragmento, lo quita del historial, pide **un toque** («Abrir la app») para ir al esquema propio con el código y avisa: «si no has iniciado tú este login, cierra esta página». Con `#error`, muestra su mensaje. Sin fragmento, no abre nada. La API no conoce el esquema.

**App (#92):** genera el verifier (43–128 caracteres base64url) y lo guarda de forma que sobreviva al cierre del proceso; abre `${servidor}/api/auth/oidc/login?client=app&code_challenge=…` en el navegador del sistema; canjea con `authClient.$fetch('/oidc/exchange')` (`onSuccess` ya guarda el token).

## Tests

Reutilizan `createFakeIdp` y `CookieJar` de #91. Caducidades con una fila de `verification` modificada en la BD, sin timers reales. El origen de la app es `https://localhost` (`TRUSTED_ORIGINS`).

## Fuera de alcance

UI, esquema de la app y `/app-login` (#92); vincular desde la app; desvincular; varias identidades por usuario como función (nada lo impide); logout en el IdP; App Links; `trustProxy`.
