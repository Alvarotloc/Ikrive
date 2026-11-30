# Exploración oidc-login-api: autenticación actual

> Informe de un `Explore` (solo lectura, condensado por el leader). Nada se ha ejecutado. «BA» = better-auth 1.7.7 instalado (`dist/`).

## Lo más importante para el spec

1. `DISABLE_SIGNUP` está en un database hook: un alta OAuth no lo evita. Pero su `APIError` no lleva `code`, y el callback de BA solo redirige errores con `body.code`: hoy saldría un 403 JSON en el navegador. Igual con «This account is disabled».
2. `requireLocalEmailVerified` es `true` por defecto y en Ikrive no hay verificación de email (`emailVerified` queda `false`): con los defaults una cuenta local nunca se vincula (`account_not_linked`). Ponerlo a `false` abre la pre-apropiación de cuentas (alguien registra antes el email de la víctima). **Decisión de spec.**
3. `genericOAuth` hace el discovery en el `init` y, si falla, omite el proveedor con solo un log: no hay reintento en ese proceso, y «OIDC disponible» según el entorno puede no coincidir con la realidad.
4. Las tablas ya sirven para OAuth: sin migración.
5. No hay servidor HTTP falso en los tests, y el `fetch` inyectable de `buildApp` no llega a BA.

## 1. Better Auth y Fastify

- `apps/api/src/auth.ts:12-70`: `baseURL: BASE_URL`, `basePath: '/api/auth'`, `trustedOrigins` (BASE_URL, Vite en development, `TRUSTED_ORIGINS`), `plugins: [bearer()]`, drizzle sqlite sin `transaction` (alta usuario+account no atómica), `emailAndPassword { enabled, minPasswordLength: 8 }`, `role` con `input: false`, `rateLimit` solo en production (`/sign-in*`: 3 por 10 s; `/callback` sin regla propia), `disableOriginCheck: false`. Hooks `user.create.before/after` y `session.create.before` (39-68).
- Sin configurar: session, cookies, account/accountLinking, socialProviders, onAPIError, trustedProviders, deleteUser, email/reset.
- Montaje: `apps/api/src/plugins/auth.ts:40-62`, `GET|POST /api/auth/*`. Reenvía status, `location` y varias `set-cookie`. Reserializa el body a JSON y no hay formbody: `response_mode=form_post` no está soportado. Los errores salen en formato BA, no problem+json.
- Rate limit global 300/min en `/api/*` (`app.ts:107-111`). CORS (`plugins/cors.ts:12-31`): solo orígenes de `TRUSTED_ORIGINS`, `credentials: false`, expone `set-auth-token`.
- Origin/CSRF: solo el de BA (salta GET; valida `callbackURL`, `errorCallbackURL` y `newUserCallbackURL` contra `trustedOrigins`).
- CSP (`app.ts:97-102`): `form-action 'self'` de helmet; un `<form>` que redirija al IdP podría chocar, una navegación no. No probado.
- **Logs**: `lib/logging.ts:41-46` solo redacta la URL del calendario y tiradas de 32+ hex: el callback se registraría con `code` y `state`.
- Públicas hoy: `/api/auth/*`, `/api/health`, `/api/calendar/:file`, `/api/public/reports/:token`, SPA. No hay auth global; cada plugin usa `app.authenticate`/`requireAdmin`.
- `genericOAuth` 1.7.7: `better-auth/plugins`, sin dependencia nueva. Usa `POST /sign-in/social` y `GET /callback/:id`; redirect URI `${BASE_URL}/api/auth/callback/<providerId>`. PKCE por defecto. `requireIdTokenVerification` exige issuer+jwks. `emailVerified` = `email_verified` sin normalizar (la cadena `"false"` sería truthy): usar `mapProfileToUser` con `=== true`. `trustedProviders` saltaría la exigencia de email verificado: no usarlo. Ya vinculado: entra por providerId+accountId.
- `/link-social`, `/unlink-account` y `/list-accounts` pasan a ser útiles en cuanto haya proveedor.

## 2. Entorno

- `apps/api/src/config.ts:12-66`. No existe ningún grupo opcional; el único chequeo cruzado es `AUTH_SECRET` en production (`.transform` + `ctx.addIssue`). Una cadena vacía **no** se normaliza a undefined. Las variables nuevas van en el `z.object` (`ENV_VARIABLES` sale del `.shape`).
- Fallo: `throw new Error('Invalid configuration:\n…')`, en `server.ts:6` sin try/catch. `jobs/cli.ts:34` también usa `loadConfig`: una OIDC incompleta rompe además los jobs manuales.
- `test/config-docs.test.ts` exige una fila por variable en `docs/self-hosting.md:56-73` (obliga ya en #91). También `.env.example`. La sección «Exposición a internet» lista las rutas sin sesión: revisar. README no debe llevar la tabla.

## 3. DISABLE_SIGNUP, roles y efectos del alta

- `apps/api/src/auth.ts:43-52`: rechaza si hay usuarios y `DISABLE_SIGNUP`; el primero es `admin` (**también por OIDC**). `after` crea `user_settings`.
- Vincular una cuenta existente no pasa por `user.create`: `DISABLE_SIGNUP` no lo bloquea.
- Opciones para el error: añadir `code` en el hook (cambia el cuerpo JSON del alta por email), o `disableSignUp: true` en el proveedor (`error=signup_disabled`, pero rompe la excepción del primer usuario).
- Sin `errorCallbackURL` los errores van a `/api/auth/error` (en production redirige a `/?error=…`).
- `session.create.before` rechaza `disabledAt`, pero la vinculación se escribe **antes** de crear la sesión: un usuario desactivado podría quedar vinculado sin entrar.
- Sin `name` del IdP, BA guarda `''`. `meSchema` exige `z.email()`.

## 4. App móvil

- `bearer` añade `set-auth-token` a cualquier respuesta con cookie de sesión; en el 302 del callback la app no puede leerlo (no verificado que el after-hook corra ahí).
- `apps/web/src/lib/auth-client.ts:12-20`, `lib/server.ts` (`credentials: 'omit'` + Bearer). Origen `https://localhost` (Android).
- La cookie `state` debe coincidir en el callback: iniciar desde la app con `credentials: 'omit'` daría `state_mismatch`; el flujo debe empezar en el navegador que recibe el callback.
- Sin `@capacitor/browser` ni deep links (eso es #92), pero la API debe ofrecer un canje. BA trae `one-time-token` (3 min, `storeToken: 'hashed'` opcional, `POST /one-time-token/verify` pone cookie y por tanto `set-auth-token`; apunta a la **misma sesión** del navegador) y `oauth-popup` (no leído).
- Suponen email/contraseña: `routes/login.tsx`, `routes/register.tsx`, `features/auth/sign-in-error.ts`.

## 5. Tablas (`packages/db/src/schema/auth.ts`)

- `user.email` unique; `account` sin unique (providerId, accountId), `password` nullable; `verification` guarda el state. Coinciden con BA core. Tokens del IdP en claro (no está `account.encryptOAuthTokens`) y entran en la copia de `/data`.
- Sin UI de contraseña ni reset. Admin borra por cascade: un usuario OIDC borrado puede volver a crearse si `DISABLE_SIGNUP=false`; desactivarlo sí bloquea. Export/import no incluye cuenta ni sesiones.

## 6. Endpoints públicos

- `GET /api/health` (`modules/health/routes.ts:6`), consultado por `checkServer` con `healthSchema`: cambiarlo afecta a la compatibilidad entre app y servidor. `GET /api/config` exige sesión. Los tests usan `toEqual` exacto.
- Patrón: plugin `modules/<x>/routes.ts` (`FastifyPluginAsyncZod`) registrado en `app.ts:237-268` sin `preHandler`; no colgarlo de `/api/auth/…`. Esquemas en `packages/shared/src/schemas/common.ts`; `z.object` descarta claves no declaradas.

## 7. Tests

- `apps/api/test/helpers.ts`: `createTestApp(env, { fetch, logStream })`, `signUp`, `TEST_BASE_URL`; no abre puerto ni expone `auth`. En `mobile-auth.test.ts` hay helpers locales de bearer y CORS.
- BA usa `betterFetch` (fetch global) y `jose.createRemoteJWKSet`. Para el proveedor simulado: `http.createServer` en puerto 0 o stub del fetch global. `jose` no es dependencia directa de `apps/api` (se puede firmar con `node:crypto`). No hay msw/nock.

## No verificado

- El 302 del callback por el puente Fastify, `set-auth-token` en el 302, la CSP con redirecciones, la IP del rate limit de BA, y si BA bloquea discovery en http o IP privada.
