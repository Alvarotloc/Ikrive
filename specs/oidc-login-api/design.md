# Design — oidc-login-api

Better Auth (BA) 1.7.7. Un prototipo fuera del repo (proveedor propio, puente Fastify real y SQLite) ha confirmado: 302 del callback por el puente, alta, `signup_disabled` y `account_disabled` como redirección, rechazo de vinculación implícita, vinculación explícita, tokens no guardados, canje con `set-auth-token` y `disabledPaths`. No se ha probado con un IdP real.

Primera de dos partes: la vinculación explícita y el canje de la app están en `specs/oidc-link-app-api/` (#100). Lo entregado aquí es completo por sí solo: `client=app` es 400, `link` y `exchange` no existen (404) y los endpoints sociales de BA quedan cerrados.

## Decisiones a validar en Gate 1

1. **Usuarios existentes.** La vinculación implícita por email exige email verificado por el proveedor **y** cuenta local verificada: en la práctica, la creada o ya usada con OIDC. Con solo #91 ningún usuario actual entra por OIDC; se vincula de forma explícita en #100, con el botón de #92.
2. **Alta con email no verificado: permitida** si el registro está abierto (la cuenta queda sin verificar y no se vincula a nadie). Authentik, según versión y mapping, declara `email_verified: false`; prohibirla lo dejaría fuera. Para vincular sí hace falta `true`.
3. **El primer usuario por OIDC es admin**, como con contraseña. En una instancia vacía y expuesta lo será el primero que entre del IdP.
4. **Discovery no bloqueante.** IdP caído no impide arrancar; el botón aparece al recuperarse, sin reiniciar.
5. **Un fallo de configuración OIDC también impide los jobs manuales** (comparten `loadConfig`). Los jobs no hacen discovery.
6. **Cuenta identificada por `iss|sub`**: cambiar de IdP o la URL del issuer exige volver a vincular (implícito si ambos emails están verificados). A cambio, un IdP nuevo con `sub` repetidos no toma cuentas ajenas.
7. **Rate limit por la IP de Fastify**, 20/min por IP y endpoint (login, complete y callback), en cualquier `NODE_ENV`, como los demás límites de Fastify. El de BA se desactiva solo en esas rutas. El 429 es `problem+json`, como el límite global que ya se aplica a `/api/auth/*`; en el navegador se ve ese JSON (no hay redirección ni código nuevo).
8. **`jose` pasa a dependencia directa** de `apps/api` (la versión ya instalada por BA; se empaqueta con tsup). **`better-auth` queda en `1.7.7` exacta en `apps/api` y `apps/web`**, para que cliente y servidor no se separen. Nada nuevo en el lockfile salvo las entradas.

### Riesgos

- **IdP caído tras el discovery:** el botón sigue visible y el fallo aparece en el propio IdP o como `provider_error`. Los metadatos no caducan hasta reiniciar; JWKS sí rota (jose).
- **Login de más de 5 minutos** en el IdP: `flow_expired` (cookie `state` de BA). No se relaja `skipStateCookieCheck`.
- **Alta no atómica** (el adaptador no usa transacción): si falla entre usuario y cuenta, el siguiente intento vincula (verificado) o da `account_not_linked`; lo arregla un admin borrando al usuario.
- **API de plugins de BA:** proveedor y endpoints usan exports públicos (`better-auth/api`, `/cookies`, `/oauth2`), pero `context.socialProviders` e `internalAdapter` pueden cambiar en una minor. Los tests de flujo completo lo detectan; por eso la versión es exacta.
- **Clientes tras la misma IP** (NAT, o Docker con userland-proxy y sin proxy inverso, que muestra la del gateway) comparten las 20/min, igual que hoy el límite global.
- **Logins concurrentes** (aceptado en Gate 2): solo forzándolo, dos vinculaciones por email simultáneas dejan dos filas en `account` y esa identidad da `provider_error` hasta borrar una; en una instancia vacía, dos altas simultáneas pueden crear más de un admin (hook anterior). Bloqueo, no acceso indebido; #100 añade el índice único.
- Alguien que registre antes el email de otra persona le impide entrar por OIDC (denegación, no toma de cuenta): lo arregla el admin.
- `http` permitido en el issuer (homelab): el tráfico va en claro. Se avisa en la guía.

## Archivos

| Capa | Archivo | Cambio |
|---|---|---|
| shared | `packages/shared/src/schemas/auth.ts` (nuevo) + índice | `authConfigSchema`, `OIDC_ERROR_CODES`, `OidcErrorCode` |
| api | `src/config.ts` | Grupo `OIDC_*` → `config.OIDC: OidcConfig \| null` |
| api | `src/oidc/discovery.ts` (nuevo) | Discovery con caché, timeout, single-flight y reintento |
| api | `src/oidc/provider.ts` (nuevo) | `OAuthProvider` propio: URL de autorización, token, id_token, userinfo |
| api | `src/oidc/plugin.ts` (nuevo) | Plugin de BA: registra el proveedor y los endpoints `/oidc/*` |
| api | `src/oidc/errors.ts` (nuevo) | Mapa de errores de BA/IdP → `OidcErrorCode` y destinos |
| api | `src/auth.ts` | Con OIDC: plugin, `disabledPaths`, `onAPIError.errorURL`, `user.validateUserInfo`, `rateLimit.customRules`. Siempre: `logger` y `onAPIError.onError` (R36) |
| api | `src/plugins/auth.ts` | R35 y rate limit en el puente (solo con OIDC) |
| api | `src/lib/logging.ts` | Redacción de la query (R36) |
| api | `src/modules/auth-config/routes.ts` (nuevo), `src/app.ts` | Endpoint público y conexión; el `fetch` de `AppDeps` llega a OIDC |
| api, web | `apps/api/package.json`, `apps/web/package.json`, lockfile | `jose`; `better-auth` exacta en los dos |
| docs | `docs/self-hosting.md`, `.env.example` | Variables y rutas sin sesión (la guía con ejemplo es de #92) |

Sin migración: `account` y `verification` sirven. Sin UI en esta feature.

## Configuración

`OIDC_ISSUER_URL`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET` (obligatorias juntas) y `OIDC_PROVIDER_NAME` (opcional, `SSO`; sola también es configuración incompleta). `trim` y vacía → `undefined`, en el `z.object` (para `ENV_VARIABLES`); el chequeo cruzado, en el `.transform` existente, con un issue por variable que falta.

```ts
interface OidcConfig { issuerUrl: string; clientId: string; clientSecret: string; providerName: string }
```

Alternativa descartada: ignorar OIDC en los jobs; dejaría que una configuración inválida funcionara a medias y divide `loadConfig`.

## Discovery (cuestión 2)

```ts
type OidcDiscovery = {
  current(): OidcMetadata | null;       // nunca espera
  refresh(): Promise<OidcMetadata | null>; // single-flight; no reintenta antes de 30 s del fallo anterior
};
createOidcDiscovery({ issuerUrl, fetch, log, now?, timeoutMs? }): OidcDiscovery
```

`buildApp` llama a `refresh()` sin `await`. `auth-config` responde con `current()` y lanza `refresh()` en segundo plano si es `null`; `login` sí espera (máximo 5 s, o nada dentro de los 30 s). URL: issuer sin barra final + `/.well-known/openid-configuration`. Sin timers periódicos.

**Descartado: `genericOAuth` de BA.** Hace el discovery en `init` sin timeout ni reintento (un IdP colgado bloquea `getSession`), omite el proveedor hasta reiniciar, acepta respuestas sin `id_token`, no compara `sub` y abre el login por `idToken`. Arreglarlo por fuera exige reconstruir `auth` en caliente. **Descartado también:** fallar el arranque si el IdP no responde (tumba los vehículos por un servicio ajeno).

## Proveedor e id_token (cuestiones 4 y 7)

- `id: 'oidc'`, `requiresIdTokenNonce: true`, `idToken` **sin definir**: sin él BA no admite login por `idToken`; `disabledPaths` lo cierra además en HTTP. `accountSubject` = `${iss}|${sub}`. `provider.issuer` se asigna al resolver el discovery (comprueba el `iss` del callback).
- Ignora `scopes` y parámetros del cliente. Sin `response_mode` (por defecto `query`; el puente no acepta `form_post`).
- `validateAuthorizationCode`: POST propio con el `fetch` inyectado, `redirect: 'error'`. Autenticación `client_secret_basic` si el discovery lo anuncia o no dice nada; si no, `client_secret_post`. **Devuelve solo `{ raw }`**, sin `accessToken`/`idToken`/`refreshToken`: BA no tiene nada que guardar (R32). Descartado `encryptOAuthTokens`: no cifra el `idToken` y no usamos esos tokens.
- `getUserInfo`: `jwtVerify` (jose) con `createRemoteJWKSet` (`customFetch`, 5 s), `clockTolerance` 60 s, `requiredClaims: ['sub','exp','iat']`, algoritmos del discovery ∩ {RS,PS,ES}{256,384,512} ∪ EdDSA (por defecto RS256; nunca `none` ni HS*), `nonce` y `azp`. Cualquier fallo → `null`. Los errores que llegan al logger de BA no incluyen code, tokens ni secreto.
- Perfil según R16 y R21–R23; `image` no se guarda. Sin `createEndSessionURL`: cerrar sesión en Ikrive no la cierra en el IdP.

## Alta, vinculación y desactivados (cuestiones 1 y 3)

`user.validateUserInfo`, solo si `source.method === 'oauth'` (altas con contraseña intactas). Corre **antes** de escribir la cuenta:

1. usuario destino con `disabledAt` → `account_disabled`;
2. `create-user`, hay usuarios y `DISABLE_SIGNUP` → `signup_disabled`.

(La vinculación implícita con email no verificado la rechaza BA antes, con `account_not_linked`; la comprobación de `email_not_verified` es de la explícita, #100.)

Los hooks actuales siguen como segunda barrera, sin cambiar sus cuerpos JSON. `accountLinking` se queda en los valores por defecto (`trustedProviders` vacío, `requireLocalEmailVerified` sin tocar, `overrideUserInfo` false). Cuando entra una identidad ya vinculada con el mismo email verificado, BA marca la cuenta local verificada: es correcto, queda probado.

Alternativas descartadas:
- **`requireLocalEmailVerified: false`**: quien registre antes el email de la víctima conserva la contraseña y accede a sus datos; además está deprecado.
- **Vincular borrando la contraseña y las sesiones previas**: cierra lo anterior, pero deja a usuarios y admin sin entrada si cae el IdP, y conserva canales de notificación o enlaces creados por el atacante.
- **`disableSignUp` del proveedor**: rompe la excepción del primer usuario. **Código en los hooks**: cambia el cuerpo del alta por email.

## Contrato HTTP

#100 lo amplía; el resumen completo para #92 está en su design.

| Método y ruta | Entrada | Respuesta |
|---|---|---|
| `GET /api/public/auth-config` | — | 200 `{ oidc: { name: string } \| null }`. En un servidor anterior, 404 → sin OIDC |
| `GET /api/auth/oidc/login` | `client=web` (defecto) | 302 al IdP o al destino de error; 400 con otro `client`; 429 |
| `GET /api/auth/callback/oidc` | del IdP | 302 (núcleo de BA); 429 |
| `GET /api/auth/oidc/complete` | interno | 302 al destino final; 429 |
| `GET /api/auth/list-accounts` | sesión (cookie o Bearer) | sin cambios; `providerId: 'oidc'` indica vinculado |

Todo `/api/auth/*` usa el formato de error de BA (`{ code, message }`), como el resto, **salvo el 429 de los endpoints OIDC**, que es de Fastify: `application/problem+json` `{ type, title, status: 429 }` con `retry-after` y sin `code`. Se abren con navegación (`location.assign`), no con `fetch` ni `<form>` (CSP `form-action`). El `redirect_uri` a registrar en el IdP es `${BASE_URL}/api/auth/callback/oidc`. Redirecciones finales, siempre fijadas por el servidor (no hay `callbackURL` del cliente, luego no hay open redirect): éxito `/`; error (también sin cookie de flujo) `/login?oidc_error=<code>`. En #92, `/login?oidc_error` lleva el mensaje de su código.

En desarrollo con Vite, `BASE_URL` debe ser la URL de Vite (hace de proxy de `/api`).

`OIDC_ERROR_CODES` (#100 añade `email_not_verified`, `email_mismatch` y `already_linked`):

| Código | Origen |
|---|---|
| `access_denied` | `access_denied` del IdP |
| `signup_disabled`, `account_disabled`, `account_not_linked` | mismo nombre en BA |
| `email_missing` | `email_not_found` |
| `flow_expired` | `state_*`, sin cookie de flujo, sin sesión o sesión anterior |
| `provider_unavailable` | discovery no disponible al iniciar |
| `provider_error` | cualquier otro |

`access_denied` y demás errores del IdP no pueden hacerse pasar por códigos internos con daño: solo cambian el mensaje.

## Endpoints `/oidc/*` (cuestiones 3 y 5)

- **login:** valida la entrada (`client` solo `web`), espera el discovery, genera `state` con `generateState` de BA (fijando `callbackURL` y `errorCallbackURL` a `${baseURL}/oidc/complete`) y guarda la cookie firmada `oidc_flow` (HttpOnly, Lax, 10 min) con `{ client: 'web', startedAt }`. Si no está disponible, redirige al error.
- **complete:** lee y borra la cookie. Sin cookie válida, `flow_expired`. Con `error`, lo traduce. Sin error exige sesión con `session.createdAt >= startedAt` (ambos en ms). La cookie ata el resultado al navegador que empezó: un enlace a `complete` no da por bueno un flujo ajeno ni una sesión previa.

Alternativas descartadas: **sin `complete`** (los errores de BA irían directos a `/login` sin traducir y no habría dónde comprobar el flujo); **saltar la cookie `state`** (login CSRF).

## Rate limit

**Problema.** `plugins/auth.ts` crea un `Request` sin la IP del socket; sin cabecera de proxy, `getIP` no la resuelve y BA usa un cubo `no-trusted-ip` por ruta para todos (`api/rate-limiter/index.mjs:236-248`): una persona agota el de los demás.

**Mecanismo.** `@fastify/rate-limit`, el mismo plugin del enlace público de informes, llamado dentro del puente: `app.createRateLimit({ max: 20, timeWindow: '1 minute' })`, uno por endpoint, elegido por el `pathname` de la misma `URL` que se pasa a BA, antes de `auth.handler`. La clave es la de los demás límites (`request.ip`, IPv6 por /64). Si `isExceeded`, cabecera `retry-after` y error 429 por el `errorsPlugin` (lleva CORS, como todos). El límite global de 300/min sigue contando. En BA, `rateLimit.customRules: { '/oidc/*': false, '/callback/oidc': false }`, solo con OIDC: sin ello su cubo compartido (100 por 10 s) seguiría actuando en esas rutas. El resto de `/api/auth/*` no cambia.

```ts
authPlugin: { auth: Auth; oidcPaths?: readonly string[] } // sin OIDC, undefined: el puente queda como hoy
```

Comprobado con un prototipo: sin cabeceras, la IP A llega a 429 y la B no; sin `customRules`, 120 peticiones de 6 IP acaban en 429; `/x/../oidc/login` y `%2e%2e` no lo evaden; las variantes con otra capitalización, barras dobles o letras codificadas no llegan al endpoint (404).

**`X-Forwarded-For` falsificado.** Con `trustProxy: true`, `request.ip` es el primer valor de la cabecera. Tras un proxy que la **sobrescribe** (lo que pide `docs/self-hosting.md`; Caddy y Traefik por defecto) no se puede falsificar. Con el puerto expuesto o un proxy que **añade**, un cliente puede cambiarla para esquivar su límite, o poner la de otra persona para agotar el suyo si la conoce. Es igual en los demás límites de Fastify. No compromete el flujo: `state`, nonce, PKCE y cookies no dependen de la IP; el límite solo frena carga. Quien no envía la cabecera cuenta con la IP del socket.

Alternativas descartadas:
- **`rateLimit` del plugin de BA** (la versión anterior de este spec): usa el cubo compartido; solo en production.
- **Pasar la IP a BA** con una cabecera propia y `ipAddressHeaders`: cambia el límite de todas las rutas de auth y el `ipAddress` de las sesiones (R1, R46).
- **Rutas de Fastify propias con `config.rateLimit`** (como el informe público): `/api/auth/x/../oidc/login` entra por `/api/auth/*`, BA la resuelve a `/oidc/login` y esquiva el límite; además duplica el puente.
- **Acotar `trustProxy`**: cambia la IP de toda la API y exige configuración nueva. Fuera de alcance.

## Logs (cuestión 7)

`redactUrl` quita la query si la ruta normalizada (helper existente) empieza por `/api/auth/callback/` o `/api/auth/oidc/`, y la sustituye por `?***`. La página de inicio de sesión no recibe `code` ni `state` del IdP. Un proxy inverso con access log sí los registra: se nota en la guía. BA no escribe por el logger de Fastify, sino en consola. En estas rutas, con y sin OIDC, `logger.log` y `onAPIError.onError` (en un `AsyncLocalStorage` por petición) solo dejan pasar los textos fijos de una lista y, de los errores, tipo, código y pila sin mensaje. En las demás rutas el registro de BA no cambia. La lista corresponde a BA 1.7.7 (versión exacta): al actualizar, un texto nuevo sale como `(message not shown)`, y hay que revisar si hay `console` directos nuevos.

## Tests (cuestión 8)

`apps/api/test/oidc-provider.ts`: `createFakeIdp()` en memoria, **sin puerto**, como el `fetch` inyectable de `createTestApp`. Sirve discovery, JWKS, token (valida `code`, PKCE, `redirect_uri` y autenticación) y userinfo; firma con `jose`. Permite fijar claims, omitir `id_token`, cambiar clave/algoritmo, devolver error y **colgarse** (respeta `signal`). `authorize(url)` devuelve la URL de callback. `CookieJar` sigue las redirecciones por `app.inject` y puede fijar `remoteAddress`; una app de test admite 20 inicios por IP y minuto. Cualquier URL no declarada lanza. El discovery en segundo plano se espera con `vi.waitFor` sobre `auth-config`; los 30 s y timeouts se prueban en `discovery.test` con `now`/`timeoutMs` inyectados.

Descartado: `http.createServer` (puertos y timers reales) y stub del `fetch` global (afecta a tests vecinos; además ya existe la inyección).

## Fuera de alcance

Vinculación explícita y app (#100); UI y guía con ejemplo de IdP (#92); rate limit de las demás rutas de auth y `trustProxy`; varios proveedores; grupos/roles del IdP; desvincular; logout en el IdP; desactivar el login por contraseña; scopes y claims configurables; `form_post`; sincronizar el perfil.
