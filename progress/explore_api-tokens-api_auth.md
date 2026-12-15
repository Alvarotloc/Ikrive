# Exploración: api-tokens-api — Better Auth y sesión

> Informe de un agente Explore (solo lectura). Las opciones de `@better-auth/api-key` vienen de memoria, no del código instalado.

## Resumen
better-auth 1.7.7 (fijada) **no** incluye el plugin apiKey; las versiones nuevas lo publican aparte como `@better-auth/api-key`, que no está instalado. Hay que añadir ese paquete (compatible con 1.7.x) o hacerlo a mano. El repo ya tiene un helper de tokens selector/verifier (`apps/api/src/lib/tokens.ts`) que encaja con una versión propia.

## 1. Configuración de Better Auth
- `"better-auth": "1.7.7"` fijada en `apps/api/package.json`; los `@better-auth/*` también 1.7.7.
- Instancia: `createAuth(db, config, oidc)` en `apps/api/src/auth.ts:56-153`; se crea en `apps/api/src/app.ts:142` y se registra en la 143 con `authPlugin`. Tipos `Auth` y `SessionUser` en `auth.ts:14-16`.
- Plugins (`auth.ts:100`): `bearer()` + `oidcPlugin` opcional. No hay plugin mobile-auth aparte: móvil = `bearer` + endpoints del plugin OIDC.
- Plugin OIDC propio: `apps/api/src/oidc/plugin.ts:106`, id `'ikrive-oidc'` (162), endpoints con `createAuthEndpoint` (`oidcLogin`, `oidcLink`, `oidcComplete`, `oidcExchange`, líneas 165-257). Sirve de plantilla para endpoints propios.
- Otras opciones: `drizzleAdapter` sqlite (101); `emailAndPassword`; `user.additionalFields.role` con `input:false` (105); `disabledPaths` (`/verify-password` siempre, social/token con OIDC; 22-32, 109); `rateLimit` solo en producción, rutas OIDC excluidas (115-122); `advanced.disableOriginCheck:false` (125); `databaseHooks`: primer usuario admin y `DISABLE_SIGNUP`, `userSettings` tras crear, `session.create.before` rechaza usuarios desactivados (126-152).
- Tablas de Better Auth escritas a mano en `packages/db/src/schema/auth.ts` (`user` con `role` y `disabledAt`, `session`, `account`, `verification`); `apps/api/src/db/schema.ts` reexporta `@ikrive/db/schema`.
- Migraciones: `packages/db/drizzle.config.ts` (sqlite, snake_case, `./migrations`); generar con `pnpm --filter @ikrive/db db:generate` (drizzle-kit 0.31). Última `0016_account_unique` → la siguiente es 0017. Se aplican con `src/db/migrate.ts` → `runMigrations` (`src/db/client.ts`); carpeta `MIGRATIONS_FOLDER` (`packages/db/src/index.ts`). Ejemplo pequeño: `0011_user_disabled_at.sql`.

## 2. Usuario actual en Fastify (`apps/api/src/plugins/auth.ts`)
- `decorateRequest('user', null)` (54), augmentation 10-20.
- `app.authenticate` (56-60): `auth.api.getSession({ headers })`; sin sesión → `UnauthorizedError`; si no, `request.user = session.user`. Acepta cookie y `Authorization: Bearer` (plugin bearer).
- `app.requireAdmin` (62-65): authenticate + `ForbiddenError` si `role !== 'admin'`.
- `currentUser(request)` (23-26).
- Puente `/api/auth/*` (70-102): convierte a Fetch `Request`, llama `auth.handler`, aplica rate limit OIDC por IP y quita cabeceras `access-control-*`.
- Uso: la mayoría de módulos `app.addHook('preHandler', app.authenticate)` (vehicles, expenses, fuel-logs, maintenance, schedules, stats, reports, settings, notifications, notification-channels, attachments, documents, calendar, csv-import, report-shares). Por ruta: `me/routes.ts:8`, `client-config/routes.ts:11`, `data-import/routes.ts:20`, `data-export/routes.ts:11`. Admin: `admin/routes.ts:20` (`preHandler: requireAdmin`), `admin-users/routes.ts:14` (`preValidation: requireAdmin`).
- Usuarios desactivados: `authenticate` no mira `disabledAt`; `admin-users/repository.ts:54-58` pone `disabledAt` y borra las sesiones en una transacción; `session.create.before` (`auth.ts:143-151`) rechaza nuevas sesiones; OIDC devuelve `account_disabled` (`auth.ts:78`). El acceso por token (iCal, report shares) y los jobs filtran con `activeUserFilter = isNull(user.disabledAt)` (`apps/api/src/db/filters.ts:8`).
- **Consecuencia:** un token no pasa por el borrado de sesiones; hay que comprobar `disabledAt` explícitamente al verificarlo (o desactivar/borrar tokens al desactivar).
- Errores: `apps/api/src/lib/errors.ts` (`AppError`, `UnauthorizedError` 401, `ForbiddenError` 403, `NotFoundError` 404, más 400/405/409/413/415); `apps/api/src/plugins/errors.ts` → RFC 7807. Recurso ajeno → 404 (`fuel-logs/service.ts:31`).

## 3. Plugin apiKey
- No existe en better-auth 1.7.7 (`dist/plugins/` sin api-key) y `@better-auth/api-key` no es dependencia.
- Opciones de `@better-auth/api-key` (de memoria, verificar): hash SHA-256 por defecto, `defaultPrefix`, `startingCharactersConfig`; cabecera `x-api-key` o `customAPIKeyGetter`; `keyExpiration`; `lastRequest`; rate limit por clave; `enableSessionForAPIKeys` (getSession devuelve una sesión simulada → valdría en rutas que deben rechazar tokens y no mira `disabledAt`); `permissions`, `metadata`; endpoints `/api-key/create|get|update|delete|list|verify`; tabla `apikey` con muchos campos.
- Opción propia: `apps/api/src/lib/tokens.ts` (`generateFeedToken`, `parseFeedToken`, `hashVerifier` SHA-256, `verifierMatches` en tiempo constante), usado en `modules/calendar/service.ts:35-54` y `modules/report-shares/service.ts:55-87`, junto a `activeUserFilter`.
- Backlog: `feature_list.json` (api-tokens-api y api-tokens-web); `docs/PLAN.md:287`. La web necesitará nombre, fecha de creación, último uso y caducidad.
