# Design — verify-password-disabled

Better Auth (BA) 1.7.7, better-call 1.4.0, rou3 0.9.2. Todo lo marcado como «medido» sale de una copia del repo en el scratchpad con el cambio aplicado: puente Fastify real, socket real y un contador en `crypto.scrypt`.

## Cambio

| Capa | Archivo | Cambio |
|---|---|---|
| api | `src/auth.ts` | `disabledPaths` siempre definido; se quita `OIDC_OPTIONS` y su comentario, que deja de ser cierto |
| api (tests) | `test/wrong-password.test.ts` | Los 4 tests de `/verify-password` se sustituyen |
| api (tests) | `test/helpers.ts` | `body` opcional en `send` de `listenRaw` |
| api (tests) | `test/disabled-paths.test.ts` (nuevo) | Grafías, conjunto de rutas cerradas, login y cambio con y sin OIDC |

```ts
/** Closed always: the app does not use it and it would allow far more password attempts than sign-in. */
const DISABLED_PATHS = ['/verify-password'];
// in betterAuth({ … })
disabledPaths: [...DISABLED_PATHS, ...(oidc ? DISABLED_SOCIAL_PATHS : [])],
```

Sin cambios en `packages/`, BD, web ni i18n.

## Contrato HTTP

`POST /api/auth/verify-password` → `404`, `text/plain;charset=UTF-8`, cuerpo `Not Found` (igual que las rutas ya cerradas con OIDC). No es `problem+json`: lo emite BA. Medido igual con y sin sesión y sin `Origin` (antes 401 y 403). Las 300/min globales siguen contando.

`disabledPaths` se comprueba en `onRequest` (`better-auth/dist/api/index.mjs:166`), lo primero que hace el router: antes del rate limit de BA, de leer el cuerpo, del control de origen, de la sesión y del endpoint. Medido: 0 llamadas a `scrypt`.

## Grafías

BA compara `normalizePathname(req.url)`: `new URL().pathname`, sin el `basePath` ni las barras finales, y con `includes` exacto. better-call enruta con el mismo `new URL().pathname`, también sin descodificar `%` y distinguiendo mayúsculas. Lo que llega al endpoint tiene por tanto el mismo texto que compara BA: **ninguna grafía esquiva el cierre** y no hace falta código propio. R3 lo fija con tests, por si cambia en otra versión.

Medido por socket con sesión y la contraseña correcta, igual con OIDC y sin él. «Antes» = si verificaba la contraseña sin el cambio. Con el cambio, ninguna la verifica.

| Grafía | Antes | Después |
|---|---|---|
| Exacta; `?a=1`; `?`; `#x` | Sí | 404 `Not Found` |
| `x/../`, `./`, `x/%2e%2e/`, `x/.%2E/`, `x\..\` y `/api/auth/../auth/` delante | Sí | 404 `Not Found` |
| Forma absoluta, con el host propio o ajeno | Sí | 404 `Not Found` |
| Barra final (`/`, `//`), `/.` y `/x/..` detrás | No | 404 `Not Found` |
| Barra doble tras `/api/auth`; `/api/auth/\verify-password`; basePath repetido | No | 404 del router de BA |
| Mayúsculas en la ruta; `%76erify-password`, `verify%2Dpassword`; `%2F` delante o detrás; `%20`, `%00`, `%3F`, `;a=1` o `.` detrás | No | 404 del router de BA |
| `/%61pi/auth/…`, `/api/%61uth/…` (Fastify las enruta, BA no) | No | 404 del router de BA |
| `/API/…`, `//api/…`, `/api//auth/…`, `/api/auth%2F…`, `/api/auth\…`, `/x/../api/auth/…` y sin `/api/auth` | No | 404 `problem+json` de Fastify |
| Tabulador o byte no ASCII en la ruta; `post` en minúsculas | No | 400 del parser HTTP |
| `GET`, `HEAD` | No | 404 `Not Found` |
| `PUT`, `PATCH`, `DELETE`, `OPTIONS`, `QUERY` | No | 404 `problem+json` de Fastify |
| `X-Forwarded-Host` con ruta (`a.b/x`), `X-Forwarded-Proto: javascript` | Sí | 404 `Not Found` |
| `X-Original-URL`, `X-Rewrite-URL`, `X-HTTP-Method-Override` en otra ruta | No | Sin efecto |

`basePath`: BA lo toma de `BASE_URL` si esta trae ruta. Medido con `BASE_URL` sin barra, con `/`, `//`, `/api/auth`, `/api/auth/` y `/api/auth/?x=1` (login funciona, la ruta se verificaba y queda cerrada) y con `/sub` y `/api` (toda la auth da 404, antes y después). Casos extremos (medidos por el reviewer): con `BASE_URL` en `/%61pi/auth`, `/api/%61uth/`, `/api/auth/sub`, `/api/auth/verify-password` o `/api/auth/%20`, la ruta bajo ese prefijo llegaba al endpoint y, con una sesión iniciada bajo él, verificaba la contraseña. Todas quedan cerradas.

Tipo de contenido y cuerpo: `text/plain` o sin cuerpo → 404. JSON mal formado o vacío (400) y tipos que Fastify no conoce (415) los rechaza Fastify antes que BA, sin verificar nada (ver «Decisiones a validar»).

## Quién lo usa

- **Servidor:** `disabledPaths` no afecta a `auth.api.verifyPassword` (medido: sigue respondiendo `{ status: true }`). Nadie lo llama: `apps/api/src` solo usa `auth.api.getSession`.
- **Web y APK:** `authClient` solo se usa para `signIn.email`, `signUp.email` y `signOut`. Comprobado en `main` y en los tags `v0.1.0`, `v0.2.0` y `v0.3.0`: los APK publicados no llaman a la ruta. El modo local no usa Better Auth.
- **Docs y OpenAPI:** nada la menciona fuera de `progress/` y `docs/PLAN.md` (que ya describe esta feature). `docs/self-hosting.md` habla de `/api/auth/*` en general y sigue siendo cierto. La OpenAPI de better-call está desactivada y el plugin `openAPI` no está configurado. No hay cambios.

## Tests

- **No se verifica la contraseña (R2, R3):** `vi.spyOn(crypto, 'scrypt')` + `syncBuiltinESMExports()` sobre el sustituto de `test/setup.ts`, como hace ese fichero; se restaura y se vuelve a sincronizar al terminar. Cada test necesita un control positivo en la misma app (un login llama a `scrypt`), porque un espía que no intercepta también daría 0.
- **Rutas cerradas (R4, R5):** recorre los 30 endpoints con ruta del core en `createAuth(db, config).api` (sin OIDC) y compara como conjunto los que responden 404 con cuerpo `Not Found`. Medido: 1 sin OIDC, 7 con OIDC. Así detecta tanto quitar como añadir una ruta. Los 404 del router de BA tienen cuerpo `null` y no se confunden.
- **Grafías (R3):** por socket y con cuerpo. `inject` normaliza la ruta y `listenRaw` no envía cuerpo; se le añade un `body` opcional en `test/helpers.ts` en lugar de otra función. Sin `body` no cambia para quien ya lo usa.
- `oidc-flow.test.ts` (rutas cerradas y «not closed, just without providers») pasa sin cambios.

Con el cambio aplicado en la copia, de toda la suite de la API solo fallan los 4 tests que se sustituyen (y dos que leen `docs/`, que no estaba en la copia).

## Alternativas descartadas

- **`rateLimit.customRules` para la ruta:** la deja abierta, solo rige en producción y no cumple el 404.
- **Comprobarlo en el puente (`plugins/auth.ts`):** duplicaría la normalización de rutas que BA ya hace bien.
- **`hooks.before` que lance 404:** corre después del rate limit, del cuerpo y del control de origen; respondería 403 o 400 según el caso.
- **Comparar `auth.options.disabledPaths` en los tests:** comprueba la configuración y no el comportamiento.

## Decisiones a validar

1. El 404 es el `text/plain` de BA, igual que las rutas cerradas con OIDC, en lugar de `problem+json`.
2. El «responde 404» del acceptance se aplica a peticiones con cuerpo JSON válido. Con uno mal formado o vacío se conserva el 400 o 415 de Fastify, común a todas las rutas.

## Riesgos

- Un cliente de terceros que llamara a la ruta deja de funcionar. No es una API documentada.
- Una actualización de BA podría cambiar la comparación o añadir otra ruta que verifique la contraseña: lo primero lo cubre R3; lo segundo no.

## Fuera de alcance

- Otros endpoints de BA que la app no usa (p. ej. `/change-password`, que sí tiene límite estricto). No se ha visto otro accesible con el mismo problema: los únicos tres que verifican la contraseña están en la tabla de #104.
- Un proxy que no sobrescriba `X-Forwarded-For` anula los límites de login y de cambio de contraseña; ya lo advierte `docs/self-hosting.md`.
