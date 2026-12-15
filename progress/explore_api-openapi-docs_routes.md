# Exploración: rutas de la API y generación OpenAPI

> Informe de un agente Explore (solo lectura) para #118 api-openapi-docs.

## 1. Factoría y rutas
- La factoría es `buildApp({config, db, fetch?, logStream?})` (`apps/api/src/app.ts:95`), con `Fastify().withTypeProvider<ZodTypeProvider>()` (:96-99).
- Plugins, en orden: errors, helmet, cors, rate-limit (300/min, solo rutas API, :116-120), multipart y `authPlugin` (:147).
- Los servicios se cablean a mano (:154-274). Todos los módulos se registran dentro de un wrapper `{ prefix: '/api' }` (:276-312). Después van la SPA estática (:315) y el not-found (:317).
- Módulo tipo: `src/modules/<name>/routes.ts`, tipado `FastifyPluginAsyncZod<{service}>`. La autenticación va con `addHook('preHandler', app.authenticate)` o con un `preHandler` por ruta.
- Los decoradores `authenticate`, `requireSession` y `requireAdmin` están en `src/plugins/auth.ts:18-29`.

| Clase | Rutas (todas bajo `/api`) | Guarda |
|---|---|---|
| Datos (token OK) | CRUD de vehicles; `/vehicles/:id/photo` GET/PUT/DELETE; `/vehicles/:id/odometer` GET/POST; `/vehicles/:id/odometer/:readingId` DELETE (`vehicles/routes.ts:24-105`) | authenticate |
| Datos (token OK) | `/vehicles/:id/{maintenance,fuel-logs,expenses,documents,schedules}[/:subId]`, `/maintenance/spending`, `/vehicles/:id/stats` | authenticate |
| Datos (token OK) | `/vehicles/:id/report.pdf` (más un HEAD 405 explícito) | authenticate |
| Datos (token OK) | Adjuntos en `/vehicles/:id/maintenance/:recordId/attachments[...]` y `/vehicles/:id/documents/:documentId/attachments[...]` (`attachments/routes.ts:22,27`; registrado dos veces en `app.ts:304-305`) | authenticate |
| Datos (token OK) | `/vehicles/:id/csv-import` (multipart) y `/vehicles/:id/report-shares[/:shareId]` | authenticate |
| Usuario (token OK) | `/me`, `/settings` GET/PATCH, `/settings/calendar-feed` GET/POST/DELETE, `/notifications[...]`, `/notification-channels[...]` (con `/:id/test`), `/config` | authenticate |
| Exportar/importar (token OK) | `GET /me/export` (zip), `POST /me/import` (multipart) | authenticate |
| Gestión de tokens (solo sesión) | `/me/api-tokens` POST/GET y `/me/api-tokens/:id` DELETE (`api-tokens/routes.ts:14`) | `preValidation: requireSession` |
| Admin | `POST /admin/jobs/:name/run` (`admin/routes.ts:60`), `/admin/users[...]` (`admin-users/routes.ts:14`) | requireAdmin |
| Better Auth | `GET,POST /api/auth/*`: puente catch-all en `plugins/auth.ts:98-134`, fuera del wrapper. Incluye OIDC (`src/oidc/plugin.ts`). | 403 con cualquier token `ikv_` |
| Públicas | `/health`, `/public/auth-config`, `/public/reports/:token` (PDF, con límite), `/calendar/:file` (.ics con token en la URL) | ninguna |

Los jobs no tienen ruta HTTP aparte de la de admin; la CLI es `src/job.ts`.

## 2. fastify-type-provider-zod y zod
- Versiones: `fastify-type-provider-zod ^7.0.0` y `zod ^4.6.7` (`apps/api/package.json`); la web y `packages/shared` usan zod ^4.6.7.
- Peers del provider: `@fastify/swagger >=9.5.1`, `fastify ^5.5.0` y `zod >=4.1.5`.
- La v7 solo admite zod v4 y usa `z.toJSONSchema` en `jsonSchemaTransform` / `createJsonSchemaTransform`.
- Conviene comprobar:
  - que `z.iso.date()` y `z.iso.datetime()` se traducen a `format: date` / `date-time`;
  - la diferencia entre los esquemas de entrada y de salida con transforms y defaults.
- Los compiladores se configuran en la raíz (`app.ts:101-102`).
- Ningún package.json depende de `@fastify/swagger`, `@fastify/swagger-ui`, scalar u openapi.
  - `pnpm-lock.yaml` incluye `@fastify/swagger@9.9.2` y `openapi-types@12.1.3`, pero solo como peers autoinstalados y sin enlazar en `apps/api/node_modules`.
  - Hay que añadirlo como dependencia directa.
- **Huecos de esquema:**
  - Rutas binarias o de stream con solo `params` y sin respuesta: photo GET, archivo y miniatura de adjuntos, `report.pdf`, informes públicos, `calendar/:file`.
  - `GET /me/export` no tiene ningún esquema (`data-export/routes.ts:11`).
  - Rutas multipart sin body: photo PUT, POST de adjuntos, csv-import y `/me/import`. Necesitan documentar `consumes` y el multipart a mano.
  - Los DELETE que devuelven 204 no tienen esquema 204 (p. ej. `vehicles/routes.ts:48`).
  - El DELETE de `/settings/calendar-feed` y `notifications/read-all` no tienen esquema.
  - El puente `/api/auth/*` no tiene esquema; hay que ocultarlo con `schema.hide` o con un filtro en el transform.

## 3. Tokens personales (#116)
- **Formato:** `Authorization: Bearer ikv_<80 hex>`. Solo el esquema es insensible a mayúsculas (`lib/tokens.ts:44-57`).
- **Verificación** (`plugins/auth.ts:70-83`):
  - el prefijo `ikv_` se comprueba antes que Better Auth;
  - la fila se busca por selector y el verificador SHA-256 se compara en tiempo constante;
  - se rechazan los tokens caducados y los usuarios deshabilitados, y se actualiza `last_used_at`;
  - si falla, responde 401 «Invalid API token».
- **Sin scopes ni modo de solo lectura:** fuera de alcance según `specs/api-tokens-api/design.md:130`.
- **403:**
  - con `requireSession` (gestión de tokens, :85-88);
  - con `requireAdmin`, aunque el dueño sea admin (:90-93);
  - en `/api/auth/*`, con cualquier token `ikv_` (:103-105).
- Los tokens cuentan para el límite de 300/min (R20).
- `specs/api-tokens-api/design.md` deja preparado lo siguiente para #118:
  - el esquema de seguridad OpenAPI `http/bearer` (:24);
  - que #118 enumere las rutas (:123).

## 4. Lectura de odómetro (ejemplo para Home Assistant)
- `POST /api/vehicles/{id}/odometer` (`vehicles/routes.ts:84-95`), con `Content-Type: application/json`.
- Body (`createOdometerReadingSchema`, `packages/shared/src/schemas/vehicles.ts:53-56`):
  - `date`: `YYYY-MM-DD` (`z.iso.date()`);
  - `value`: entero entre 0 y 9.999.999.
- Respuesta 201: `{id, vehicleId, date, value, source, createdAt}`.

```
curl -X POST -H "Authorization: Bearer ikv_…" -H 'Content-Type: application/json' \
  -d '{"date":"2026-12-15","value":123456}' https://host/api/vehicles/<id>/odometer
```

## 5. Tests y enumeración de rutas
- `apps/api/test/helpers.ts:18-35` define `createTestApp(env)`: `DATA_DIR` temporal, SQLite en memoria, `buildApp` y `ready()`.
  - `signUp()` (:43) devuelve la cookie de sesión.
  - Los tests usan `app.inject`, p. ej. `test/api-tokens.test.ts:41-54`.
- **Plantilla existente:** `apps/api/test/route-limits.test.ts:15-34` mockea la factoría `fastify` con `vi.mock` y añade un hook `onRoute` raíz que captura cada ruta con su prefijo `/api`, su `config` y `exposeHeadRoute`.
  - Sirve de base para el test «toda ruta de datos está en la spec»: recoger las rutas, quitar las excluidas (`/api/auth/*`, `/admin/*`, HEAD y las propias rutas de openapi/docs) y comparar con `paths` de `app.swagger()`.
- `@fastify/swagger` debe registrarse antes de las rutas, es decir, antes de `app.ts:276`.
