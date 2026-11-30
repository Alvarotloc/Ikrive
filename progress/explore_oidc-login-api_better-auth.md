# Exploración oidc-login-api: OIDC en Better Auth 1.7.7

> Informe de un `Explore` (solo lectura, condensado por el leader). Leído del código instalado; no probado contra un IdP real. `BA` = `apps/api/node_modules/better-auth/dist`; `GO` = `BA/plugins/generic-oauth/index.mjs`; `LA` = `BA/oauth2/link-account.mjs`; `CB` = `BA/api/routes/callback.mjs`.

## Lo que más condiciona

1. Discovery solo al arrancar, sin reintento ni timeout. IdP caído = proveedor omitido hasta reiniciar; **IdP colgado = bloquea todo Better Auth**, incluido `getSession` (`GO:25-28,80-123`).
2. `requireLocalEmailVerified` (default `true`) impide vincular a los usuarios locales actuales (`emailVerified=false`): `account_not_linked`. Está **@deprecated**: se eliminará en la próxima minor y el chequeo será incondicional. No basar el spec en ponerlo a `false` sin fijar versión.
3. Un email no verificado del proveedor **sí** puede vincular si el proveedor está en `trustedProviders`, o si el valor es truthy sin serlo (`"false"`, claim `emailVerified`).
4. Los `APIError` de los hooks (`auth.ts:46,64`) no llevan `code`: 403 JSON en vez de redirección.
5. Sin `id_token` en la respuesta de token se elude verificación y nonce (cae a userinfo), incluso con `requireIdTokenVerification`.
6. `POST /sign-in/social` con `idToken` queda abierto con nonce opcional.
7. `set-auth-token` viaja en el 302: una app nativa no lo lee. No hay plugin expo.

## 1. Opciones (`BA/plugins/generic-oauth/types.d.mts:20-266`)

- `genericOAuth` está en `better-auth/plugins` y se registra como proveedor social; no hay `genericOAuthClient`.
- `scopes` def. `[]` (solo añade `openid`): pedir `email` y `profile`. `pkce` def. true (S256). `clientSecret` opcional. `authentication` post (def.) | basic.
- `requireIdTokenVerification`, `disableIdTokenNonceBinding`, `requireEmailVerification`, `overrideUserInfo`: def. false. También `getUserInfo`, `mapProfileToUser`, `disableSignUp`, `disableImplicitSignUp`, `discoveryUrl`, `disableProviderLogout`.
- No hay opción `issuer`: sale del discovery y no se compara con `discoveryUrl`; el `iss` del callback solo si llega (`CB:95`).
- «Es OIDC» = discovery con `id_token_signing_alg_values_supported` (`GO:102`); si faltara, `accountSubject` pasa de `sub` a `id`: fijar `accountSubject: ({ profile }) => profile.sub`.

## 2. Endpoints

- Inicio: `POST /api/auth/sign-in/social` `{ provider, callbackURL?, errorCallbackURL?, newUserCallbackURL?, disableRedirect?, requestSignUp?, scopes?, idToken?, … }` → 200 `{ url, redirect }`. Proveedor desconocido u omitido: 404 `PROVIDER_NOT_FOUND`. Los `scopes` del cliente se suman a los configurados. Rate limit 3 por 10 s.
- Callback: `GET|POST /api/auth/callback/:id`. Usar `response_mode=query` (`form_post` probablemente falle con el puente Fastify).
- Expuestos por core: `/link-social`, `/unlink-account`, `/list-accounts`, `/get-access-token`, `/refresh-token`, `/account-info`; se cierran con `disabledPaths`. Logout en el IdP: evitar con `disableProviderLogout: true`.
- Discovery: si falla, log y `continue`. Con endpoints manuales y discovery caído, queda registrado sin JWKS salvo `requireIdTokenVerification`. `requireIdTokenVerification` sin `discoveryUrl`, o combinación secret/método inválida: throw y todo auth falla. JWKS es perezoso. Registro efectivo en `(await auth.$context).socialProviders`.

## 3. ID token

- Con `jwks_uri` e `issuer`: firma, issuer, audience = clientId, algoritmos, exp y nonce. No se comprueba `azp`. Sin ellos: solo `decodeJwt`. Fallo → `unable_to_get_user_info`.
- Hueco sin `id_token`, y `sub` de userinfo no comparado con el del token. Mitigación: `getUserInfo` propio que devuelva `null` si `!tokens.idToken` y compare `sub` (BA verifica antes de llamarlo).
- `emailVerified`: de `email_verified` sin coerción; un claim `emailVerified` lo pisa. Normalizar en `mapProfileToUser` (se aplica al final): `emailVerified: profile.email_verified === true`. Sin email → `email_not_found`.
- Login por `idToken`: no hay opción para apagarlo; `disableIdTokenSignIn` rompería el callback. Cerrarlo con `hooks.before` que rechace `body.idToken` en `/sign-in/social` y `/link-social`.

## 4. Vinculación (`LA:72-341`, condición en `LA:137-145`)

- (a) Por `(providerId, accountId)`: entra aunque cambie el email. (b) Si no, por email en minúsculas. (c) Si existe usuario sin esa cuenta, vincula si y solo si: (proveedor en `trustedProviders` **o** email del proveedor verificado) **y** (local verificado **o** `requireLocalEmailVerified: false`) **y** `enabled !== false` **y** no `disableImplicitLinking`.

| trusted | email prov. verificado | local verificado | por defecto | `requireLocalEmailVerified: false` |
|---|---|---|---|---|
| no | no | cualquiera | no | no |
| no | sí | sí | sí | sí |
| no | sí | no | no | sí |
| sí | no | sí | sí | sí |
| sí | no | no | no | sí (toma de cuenta) |

- Con `trustedProviders` vacío y normalización estricta, un email no verificado nunca vincula.
- `/link-social` explícito (con sesión): exige proveedor trusted o email verificado y mismo email; **no** mira la verificación local ni `disableImplicitLinking`.
- Pre-registro: con `false`, quien registrara antes el email de la víctima conserva su contraseña tras la vinculación (no se ve que se borre).
- `overrideUserInfo: true` sobrescribe también el email: mantener false. Un claim `role` no escala (`input: false`).
- Usuario desactivado: la vinculación se escribe (`LA:159`) antes de que el hook de sesión lo rechace (`LA:322`).
- Access/refresh en claro salvo `account.encryptOAuthTokens`; el `idToken` no se cifra nunca.

## 5. Bloqueo de alta y errores

- `disableSignUp` bloquea siempre (`signup_disabled`). `disableImplicitSignUp` lo salta el cliente con `requestSignUp: true` (no es seguridad). `emailAndPassword.disableSignUp` no aplica. `user.create.before` **sí** aplica.
- Alternativa: `user.validateUserInfo` devuelve `{ error, errorDescription }`, con `code`; recibe `source.action` (`create-user|link-account|sign-in`) y el proveedor; también corre en altas con contraseña.
- `CB:191-198`: con `code` → `?error=<code>&error_description=<message>`; sin `code` → se relanza (ejecutado: `APIError` no autogenera `code`).
- Destino: `errorCallbackURL` del state → `onAPIError.errorURL` → `${baseURL}/error` (en production, 302 a `/?error=…`). Si el state no se recupera, siempre el destino por defecto: fijar `onAPIError.errorURL` a una ruta de la SPA.
- Códigos: `account_not_linked`, `signup_disabled`, `unable_to_create_user`, `unable_to_link_account`, `unable_to_create_session`, `state_not_found`, `state_mismatch`, `state_invalid`, `no_code`, `oauth_provider_not_found`, `issuer_mismatch`, `invalid_code`, `nonce_binding_missing`, `unable_to_get_user_info`, `email_not_found`, `email_not_verified`… Los del IdP pasan tal cual; `error_description` es texto externo.
- Alta no atómica: el adaptador drizzle no activa `transaction`.

## 6. State, cookies y apps nativas

- State en BD (`verification`, 10 min) más cookie firmada `state` de 5 min (un login más lento falla). `skipStateCookieCheck` permite login CSRF: no usar. Cookies Lax, HttpOnly.
- App: el WebView no guarda la cookie (inferido) y el navegador del sistema tiene otras cookies: el flujo debe iniciarse en ese navegador (página propia, o ruta GET de servidor que llame a `auth.api.signInSocial` y reenvíe Set-Cookie).
- `bearer`: `set-auth-token` firmado, también en el 302.
- `one-time-token`: `GET generate` (con sesión), `POST verify` → cookie y `set-auth-token`. 3 min, un uso; `storeToken` def. `plain` (usar `hashed`); `disableClientRequest` impide generar por HTTP. No añade el token a la URL de callback: hace falta ruta propia. Sin PKCE: otra app que capture el esquema podría canjearlo. Comparte la misma sesión que el navegador.
- `device-authorization` (requiere tabla), `oauth-popup` (necesita `window.opener`), `oauth-proxy`: incluidos pero no encajan. `@better-auth/expo` no está instalado.
- URLs: `originCheck` valida `callbackURL`, etc. en POST, **no** en GET ni en `auth.api.*` sin request: una ruta GET propia debe validar. Esquemas propios: ejecutado, `ikrive://auth/cb` casa con `ikrive://auth`; `ikrive://x` casa con `ikrive://`. `TRUSTED_ORIGINS` alimenta también CORS: mejor una entrada interna aparte.

## 7. Esquema

- `genericOAuth`, `bearer`, `one-time-token`: ningún cambio. `device-authorization` y `jwt`: sí.

## No comprobado

- Flujo contra IdP real, `form_post` con Fastify y cookies en el WebView.
