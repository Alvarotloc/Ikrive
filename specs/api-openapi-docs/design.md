# Design — api-openapi-docs

Basado en `progress/explore_api-openapi-docs_routes.md` y `progress/explore_api-openapi-docs_serving.md`. No hay cambios de base de datos ni de `packages/shared`.

## Archivos por capa

| Capa | Archivo | Cambio |
|---|---|---|
| Dependencias | `apps/api/package.json` | `@fastify/swagger` (^9.9, ya en el lock como peer del provider) y `swagger-ui-dist` (^5) en `dependencies`; `@seriousme/openapi-schema-validator` en `devDependencies`. |
| Lib | `apps/api/src/lib/openapi.ts` (nuevo) | Transform, exclusiones, `NO_CONTENT`, tipo `OpenApiRouteDoc` y aumento de `FastifyContextConfig`. |
| Lib | `apps/api/src/lib/docs-assets.ts` (nuevo) | Resolución de `swagger-ui-bundle.js` y `swagger-ui.css` (copia junto al bundle o paquete), mismo patrón que `modules/reports/pdf/fonts.ts`. |
| Módulo | `apps/api/src/modules/openapi/routes.ts` (nuevo) | `GET /openapi.json`, `GET /docs`, `GET /docs/swagger-ui-bundle.js`, `GET /docs/swagger-ui.css`, `GET /docs/init.js`. |
| App | `apps/api/src/app.ts` | Registrar `@fastify/swagger` después de `multipart` y **antes** de `authPlugin` y del bloque `/api` (su `onRoute` tiene que ver todas las rutas); registrar `openapiRoutes` dentro de `/api`. |
| Rutas | `modules/*/routes.ts` | Respuestas `204: NO_CONTENT` en todos los `DELETE`/acciones que responden 204 (vehicles, maintenance, fuel-logs, expenses, documents, schedules, attachments, report-shares, notifications `read-all`, notification-channels, `DELETE /settings/calendar-feed`); `config.openapi` en las rutas binarias y multipart; `summary` corto en las que no lo tengan si el implementer lo ve útil (no exigido). |
| Build | `apps/api/tsup.config.ts` | `writeRuntimeFiles()` copia los dos ficheros de `swagger-ui-dist` a `dist/docs/`. |
| Docker | `docker/smoke.mjs` | Dos checks: `/api/openapi.json` (200, `openapi` empieza por `3.1`) y `/api/docs` (200 `text/html`). |
| Docs | `docs/api.md` (nuevo, español), `README.md`, `README.es.md`, `CHANGELOG.md` (`[Unreleased]` › `Added`) | Guía de la API y Home Assistant, enlaces y entrada. |

## Generación de la especificación

```ts
// apps/api/src/lib/openapi.ts
export const NO_CONTENT = z.null().describe('Sin contenido');
export interface OpenApiRouteDoc {
  /** Respuesta de fichero: código (200 por defecto), tipos MIME y descripción. */
  file?: { status?: number; contentTypes: string[]; description: string };
  /** Cuerpo multipart con un campo `file`. */
  multipart?: { description: string };
}
declare module 'fastify' { interface FastifyContextConfig { openapi?: OpenApiRouteDoc } }
export function isExcludedFromOpenApi(url: string): boolean;
export const PUBLIC_OPERATIONS: ReadonlySet<string>; // 'GET /api/health', …
export const openApiTransform: SwaggerTransform;     // envuelve jsonSchemaTransform
export const swaggerOptions: (version: string) => FastifyDynamicSwaggerOptions;
```

- `@fastify/swagger` en modo dinámico con `openapi: { openapi: '3.1.0', info: { title: 'Ikrive API', version: APP_VERSION }, components.securitySchemes.apiToken, security: [{ apiToken: [] }] }`, `transform: openApiTransform` y `transformObject: jsonSchemaTransformObject`. Con 3.1, el provider usa el target `draft-2020-12` de `z.toJSONSchema`, así que `z.iso.date()` sale como `format: date` y los `nullable` como `type: [..., 'null']` (R10).
- `openApiTransform({ schema, url, route })`:
  1. Si `isExcludedFromOpenApi(url)` → `{ schema: { hide: true }, url }` (R5).
  2. Si no, `jsonSchemaTransform(...)` y después:
     - `route.config.openapi.file` → añade `response[status] = { description, content: { [mime]: { schema: { type: 'string', format: 'binary' } } } }` (R8). Va en `config` y no en `schema.response` porque el `serializerCompiler` de zod compilaría ese esquema y `resolveSchema` lanza con uno que no es zod.
     - `route.config.openapi.multipart` → `consumes: ['multipart/form-data']` y `body: { type: 'object', required: ['file'], properties: { file: { type: 'string', format: 'binary' } } }` (R9). Va en `config` porque un `schema.body` activaría el `validatorCompiler` sobre un cuerpo que `@fastify/multipart` no rellena.
     - `PUBLIC_OPERATIONS` → `security: []` (R3).
     - `tags`: el segmento tras `/api/vehicles/{id}/` o, si no, el primero tras `/api/` (navegación en la UI; no es un requirement).
- **204 (R7):** `response: { 204: NO_CONTENT }` en la ruta. `@fastify/swagger` omite `content` cuando el esquema es `type: 'null'`, y Fastify no serializa una respuesta 204 sin cuerpo, así que el `serializerCompiler` no llega a ejecutarse. El implementer lo confirma con los tests de 204 que ya existen en cada dominio.
- Los `HEAD` (automáticos y el explícito de `report.pdf`) los omite `@fastify/swagger` por defecto (`exposeHeadRoutes`).
- `app.swagger()` se calcula una vez y queda en caché dentro de `@fastify/swagger`.

### Qué se excluye y por qué

| Ruta | Motivo |
|---|---|
| `/api/auth/*` | Puente catch-all de Better Auth, sin esquemas; responde 403 a cualquier token `ikv_`. |
| `/api/admin/…` | `requireAdmin` responde 403 a un token aunque el dueño sea admin. |
| `/api/me/api-tokens…` | `requireSession`: 403 con token. Gestionarlos se hace desde Ajustes. |
| `/api/public/auth-config` | Uso interno de la pantalla de login. |
| `/api/openapi.json`, `/api/docs…` | La propia documentación. |

Se mantienen las rutas sin autenticación que sirven datos (`/health`, informe público, `.ics`) con `security: []`, y las de usuario que aceptan token (`/me`, `/settings`, `/config`, notificaciones, canales, exportar/importar).

## Contrato HTTP

| Método y ruta | Auth | Respuesta |
|---|---|---|
| `GET /api/openapi.json` | ninguna | 200 `application/json`, el documento. |
| `GET /api/docs` | ninguna | 200 `text/html; charset=utf-8`. |
| `GET /api/docs/swagger-ui-bundle.js` | ninguna | 200 `text/javascript`, `cache-control: public, max-age=3600`. |
| `GET /api/docs/swagger-ui.css` | ninguna | 200 `text/css`, ídem. |
| `GET /api/docs/init.js` | ninguna | 200 `text/javascript`. |
| `GET /api/docs/<otro>` | — | 404 `application/problem+json` (not-found global: es `/api/`, sin fallback a la SPA) (R16). |

Las cinco rutas llevan `schema.hide` implícito por `isExcludedFromOpenApi` y cuentan en el límite global de 300/min (son rutas `/api/`).

## Página de referencia

### UI elegida: Swagger UI (`swagger-ui-dist`)

- Se sirven solo `swagger-ui-bundle.js` (≈1,8 MB) y `swagger-ui.css` (≈0,2 MB), sin el preset standalone (layout `BaseLayout`), sin source maps ni favicons.
- HTML y `init.js` son nuestros, constantes en `modules/openapi/routes.ts`:
  ```html
  <link rel="stylesheet" href="/api/docs/swagger-ui.css">
  <div id="swagger-ui"></div>
  <script src="/api/docs/swagger-ui-bundle.js"></script>
  <script src="/api/docs/init.js"></script>
  ```
  ```js
  window.ui = SwaggerUIBundle({ url: '/api/openapi.json', dom_id: '#swagger-ui', validatorUrl: null, deepLinking: true, persistAuthorization: false });
  ```
- **CSP sin cambios (R15):** sin nonces, `script-src 'self'` bloquea cualquier script en línea; por eso la inicialización va en `init.js` servido desde el mismo origen. Swagger UI usa estilos en línea e imágenes `data:`, que la CSP global ya permite (`style-src 'unsafe-inline'`, `img-src data:`). «Try it out» hace `fetch` al mismo origen (`connect-src 'self'`). `validatorUrl: null` evita la llamada a `validator.swagger.io`. Sin fuentes externas: el CSS no referencia ninguna.
- **Sin CDN:** los recursos vienen de la propia instancia; el test de R12 comprueba que el HTML no contiene `http://` ni `https://`.

### Empaquetado

- `tsup` no los incluye en `server.js` (no se importan). `writeRuntimeFiles()` los copia a `dist/docs/` igual que las fuentes del informe (R17); la imagen copia `dist/` entero, así que no cambia el `Dockerfile`.
- `docs-assets.ts` lee `new URL('./docs/<file>', import.meta.url)` si existe y, si no, `createRequire(import.meta.url).resolve('swagger-ui-dist/<file>')` (R18). Los lee una vez y los guarda en memoria.
- `swagger-ui-dist` depende de `@scarf/scarf` (telemetría en `postinstall`): pnpm 11 no ejecuta scripts de paquetes fuera de `allowBuilds` (`pnpm-workspace.yaml`), así que no se añade ahí. La imagen no lleva ninguno de los dos paquetes.

### Impacto en el tamaño de la imagen

- `dist/docs/`: ≈2,0 MB. `@fastify/swagger` y sus dependencias (`json-schema-resolver`, `yaml`, `rfdc`) empaquetados en `server.js`: ≈0,3–0,5 MB.
- Total ≈2,5 MB sobre 233,4 MB (amd64): ≈236 MB, con unos 14 MB de margen hasta el límite de 250 MB de `docker/image-size.mjs`. Se verifica con `docker build` + `node docker/image-size.mjs` (nivel 6 de `docs/verification.md`) y se anota la cifra en `progress/impl_api-openapi-docs.md`.

## Impacto en UI de la app

Ninguno. La tarjeta «Tokens de API» no cambia (ver «Decisiones a validar»).

## Tests

- `apps/api/test/openapi.test.ts` (nuevo). Reutiliza el `vi.mock('fastify', …)` con hook `onRoute` de `route-limits.test.ts` para obtener las rutas registradas. La lista de rutas excluidas del test está escrita **a mano en el test**, no importada de `lib/openapi.ts`: si alguien amplía la exclusión o añade una ruta oculta, el test falla. El conjunto esperado es `{(método, url con :p → {p})}` de las rutas `/api/` no `HEAD` y no excluidas, y se compara por igualdad con las operaciones de `paths`.
- Validación del documento con `Validator` de `@seriousme/openapi-schema-validator` (`validate(doc)` → `valid: true`, con `errors` en el mensaje si falla).
- `apps/api/test/build.test.ts` amplía la comprobación de ficheros copiados; `apps/api/test/docs-assets.test.ts` replica `report-fonts.test.ts` para la resolución.
- `apps/api/test/config-docs.test.ts` añade la comprobación de `docs/api.md` y de los README.

## Alternativas descartadas

- **Scalar (`@scalar/api-reference`):** UI más moderna, pero el bundle standalone pesa ≈3,5 MB, carga fuentes de `fonts.scalar.com` por defecto y su configuración habitual (`data-configuration` en línea) choca con la CSP; además el paquete completo ocupa 55 MB en `node_modules`. Swagger UI es más pequeña y estable.
- **Redoc:** solo lectura (sin «Try it out», que es lo útil para probar un token) y necesita `worker-src blob:`, lo que obliga a relajar la CSP.
- **`@fastify/swagger-ui`:** sirve `swagger-ui-dist` desde `node_modules` con `@fastify/static`; en la imagen el paquete no existe (tsup lo empaqueta todo salvo los nativos) y habría que añadirlo a `RUNTIME_EXTERNALS` (≈13 MB con todo `swagger-ui-dist`), casi todo el margen de la imagen.
- **Servir la UI desde el build de la web:** quedaría fuera de `/api`, el service worker la precachearía (2 MB más en cada instalación de la PWA) y no existiría en la app nativa.
- **Escribir la especificación a mano:** se desincroniza con los esquemas zod; generarla es el objetivo de la feature.
- **Exigir sesión o token para `/api/docs` y `/api/openapi.json`:** ver la decisión 1.

## Riesgos

- **Esquemas zod que `z.toJSONSchema` no sabe representar** (`transform`, `refine`, `z.date()` de entrada): el provider lanza al generar el documento. Se detecta en el primer test; la salida es usar `z.iso.*` o `.meta()`/`override`, sin cambiar la validación.
- **Esquemas de entrada con `default`/`transform`:** el provider separa registros de entrada y de salida; los nombres en `components.schemas` pueden duplicarse con sufijo `Input`/`Output`. Aceptado.
- **Swagger UI y la CSP:** si alguna versión necesitara `unsafe-eval` o un recurso externo, se vería en la revisión visual (consola sin violaciones de CSP), que el implementer hace con `pnpm dev` y playwright-core.
- **Peso de `/api/docs/swagger-ui-bundle.js` contra el límite de 300/min:** una carga de la página son 5 peticiones; no es un problema.
- No se pudo prototipar la generación en esta fase (el entorno bloqueó ejecutar un script con `@fastify/swagger`); lo dicho sobre 204, `hide`, `route.config` en `transform` y `type: 'null'` se basa en la lectura del código de `@fastify/swagger@9.9.2` (`lib/spec/openapi/{index,utils}.js`) y `fastify-type-provider-zod@7` (`core.js`). T1 lo confirma antes de tocar las rutas.

## Fuera de alcance

- Scopes o tokens de solo lectura (fuera de #116).
- Documentar las rutas de admin, de Better Auth y la gestión de tokens.
- Ejemplos por operación, `operationId` estables o un cliente generado.
- Enlace a `/api/docs` desde la app (tarjeta de tokens) y su caso en la app nativa (Capacitor).
- Versionado de la API (`/api/v1`).

## Decisiones a validar

1. **`/api/docs` y `/api/openapi.json` son públicos (R11).** El código es abierto, así que la especificación no revela nada que no esté en el repositorio; `/api/health` ya publica la versión. Así se puede consultar antes de iniciar sesión y desde Home Assistant o `curl` sin token. Alternativa: exigir `app.authenticate`; la página seguiría funcionando con la cookie de la sesión, pero no desde la app nativa ni para quien aún no tiene cuenta.
2. **Ruta `/api/docs`** (y no `/docs`): bajo `/api/` queda fuera del fallback de la SPA y del service worker, y el proxy de Vite la reenvía en desarrollo.
3. **Swagger UI** frente a Scalar (ver alternativas).
4. **Exclusión de `/api/me/api-tokens…` y `/api/public/auth-config`**, además de admin y Better Auth que pide el acceptance.
5. **Sin enlace desde la tarjeta «Tokens de API».** El acceptance no lo pide; si se quiere, es un cambio pequeño en `apps/web` (enlace `target="_blank"`, con la URL del servidor en la app nativa) que se puede añadir aquí como R21 o en una feature aparte.
6. **OpenAPI 3.1** (no 3.0): coincide con el JSON Schema 2020-12 que genera zod v4 y evita traducir `nullable`.
