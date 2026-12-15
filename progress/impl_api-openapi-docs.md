# Implementación — api-openapi-docs (#118)

Rama `feat/api-openapi-docs`. Tasks T1–T13 hechas y marcadas en `specs/api-openapi-docs/tasks.md`. Sin commits.

## T1: suposiciones del design comprobadas

Se comprobaron con `app.swagger()` sobre la app de test antes de tocar las rutas:

| Suposición | Resultado |
|---|---|
| `{ schema: { hide: true } }` desde el transform deja la ruta fuera | **Cierta.** No aparece ninguna ruta `/api/auth/*`, `/api/admin/…` ni de tokens. |
| `route.config` llega al transform | **Cierta.** `config.openapi.file` en `GET …/photo` sale como `200` con `image/webp` y `{type: string, format: binary}`. |
| `204: NO_CONTENT` (`z.null()`) sale sin `content` y el handler sigue funcionando | **Cierta en runtime.** `@fastify/swagger` omite `content` (`type: 'null'`) y los tests de 204 siguen en verde. **En tipos no:** con `z.null()`, el type provider exige `reply.status(204).send(null)`. Adaptación mínima: `NO_CONTENT` se tipa como `z.ZodType<undefined>` (es `z.null().describe('Sin contenido')`), así que los handlers no cambian (`send()` sin payload, y Fastify no ejecuta el serializer). |

## Desviaciones del spec

1. **`pnpm-workspace.yaml` › `allowBuilds`**: T1 decía «sin tocar `allowBuilds`». pnpm 11.21 **falla el install** (`ERR_PNPM_IGNORED_BUILDS`, exit 1, también con `--frozen-lockfile`, así que fallaría CI y el `docker build`) si el postinstall de `@scarf/scarf` (dependencia de `swagger-ui-dist`) no está decidido. Se añade `'@scarf/scarf': false`, que **lo deniega**: el script de telemetría no se ejecuta, como pretendía el design.
2. **`apps/api/tsup.config.ts` › `OPTIONAL_UNBUNDLED`**: se añade `supports-color`. Lo pide `debug` (`@fastify/swagger` → `json-schema-resolver` → `debug`) con un `require` dentro de un `try`; no está instalado, esbuild lo deja sin resolver y `build.test.ts › bundles every dependency except the runtime externals` fallaba. Mismo caso que `@opentelemetry/api`. Comprobado en el contenedor: el servidor arranca y el smoke pasa.
3. **`isExcludedFromOpenApi`** también excluye todo lo que no empieza por `/api/`. Sin esto, con `WEB_DIST_DIR` (imagen) las rutas que `@fastify/static` registra por fichero de la SPA entrarían en el documento. Encaja con la definición de «rutas documentadas» de requirements.
4. **Revisión visual**: se hizo contra el contenedor (build de producción, misma CSP de helmet) y no con `pnpm dev`, porque el puerto 5173 lo ocupa un proceso que no es mío. La ruta de desarrollo (recursos desde `swagger-ui-dist`, R18) la cubren `docs-assets.test.ts` y `openapi.test.ts`, que corren desde `src/`. Las capturas van fuera del repo, como piden las reglas del implementer (T10 decía `progress/`).
5. **Etiqueta de la imagen**: `ikrive:api-openapi-docs` en vez de `ikrive:dev`, para no pisar la `ikrive:dev` que ya había. La imagen se queda por si el reviewer la quiere usar; se borra con `docker rmi ikrive:api-openapi-docs`.

## Cambios por archivo

### Dependencias
- `apps/api/package.json`: `@fastify/swagger ^9.9.2` y `swagger-ui-dist ^5.36.0` en `dependencies`; `@seriousme/openapi-schema-validator ^2.12.0` en `devDependencies`. `pnpm-lock.yaml` actualizado.
- `pnpm-workspace.yaml`: `'@scarf/scarf': false` (desviación 1).

### API
- `apps/api/src/lib/openapi.ts` (nuevo): `NO_CONTENT`, `OpenApiRouteDoc` y el aumento de `FastifyContextConfig.openapi`, `isExcludedFromOpenApi`, `PUBLIC_OPERATIONS`, `openApiTransform` (oculta las excluidas; envuelve `jsonSchemaTransform` y añade respuesta binaria, cuerpo multipart, `security: []` y un tag) y `swaggerOptions(version)` (OpenAPI 3.1.0, `info`, `securitySchemes.apiToken` http/bearer, `security` global, `transformObject: jsonSchemaTransformObject`).
- `apps/api/src/lib/docs-assets.ts` (nuevo): `DOCS_ASSET_FILES`, `resolveDocsAsset` (copia en `./docs/` junto al módulo o `swagger-ui-dist`) y `createDocsAssets` (lee cada fichero una vez y lo guarda en memoria).
- `apps/api/src/modules/openapi/routes.ts` (nuevo): `GET /openapi.json`, `/docs` (HTML sin scripts en línea), `/docs/init.js`, `/docs/swagger-ui-bundle.js` y `/docs/swagger-ui.css` (`cache-control: public, max-age=3600`).
- `apps/api/src/app.ts`: registra `@fastify/swagger` después de `multipart` y antes de `authPlugin`, y `openapiRoutes` al final del bloque `/api`.
- Rutas (`modules/*/routes.ts`):
  - `response: { 204: NO_CONTENT }` en los DELETE de vehículos, lecturas, mantenimientos, repostajes, gastos, documentos, planes, adjuntos, enlaces del informe y canales, en `POST /notifications/read-all` y en `DELETE /settings/calendar-feed`.
  - `config.openapi.file` en la foto (`image/webp`), el archivo del adjunto (los cuatro tipos de `ATTACHMENT_MIME_TYPES`), su miniatura (`image/webp`), `report.pdf` y el informe público (`application/pdf`), `/calendar/:file` (`text/calendar`) y `GET /me/export` (`application/zip`).
  - `config.openapi.multipart` en `PUT …/photo`, `POST` de adjuntos, `csv-import` y `POST /me/import`.
  - `.describe('…')` en todas las respuestas 2xx con esquema zod (descripciones en español). Ninguna operación queda como `Default Response`.
- `apps/api/tsup.config.ts`: `writeRuntimeFiles()` copia `DOCS_ASSET_FILES` a `dist/docs/`; `supports-color` en `OPTIONAL_UNBUNDLED` (desviación 2).

### Docker
- `docker/smoke.mjs`: checks `openapi` (200 y `openapi` empieza por `3.1`) y `api docs` (200 `text/html`), los dos **antes** del sign-up, así que también comprueban que son públicos.

### Docs
- `docs/api.md` (nuevo): crear un token, cabecera `Authorization: Bearer ikv_…`, qué no permite un token (403) y el 401, límite de la API, `/api/docs` y `/api/openapi.json`, ejemplo `curl` (listar vehículos y `POST …/odometer`, con sus errores 400/409) y Home Assistant (`secrets.yaml`, `rest_command` con `date` = `now().strftime('%Y-%m-%d')` y `value` desde un sensor, y una automatización diaria).
- `README.md` y `README.es.md`: enlace a `docs/api.md` en la lista de guías.
- `CHANGELOG.md`: entrada en `[Unreleased]` › `Added`.

### Tests
- `apps/api/test/openapi.test.ts` (nuevo): 13 tests. Las rutas se capturan con el `vi.mock('fastify')` + `onRoute` de `route-limits.test.ts`, y la lista de exclusiones está escrita a mano en el test.
- `apps/api/test/docs-assets.test.ts` (nuevo): 3 tests.
- `apps/api/test/build.test.ts`: `copies the Swagger UI assets`.
- `apps/api/test/config-docs.test.ts`: `docs/api.md › documents the API and Home Assistant`.

## Trazabilidad

| R | Test |
|---|---|
| R1 | `apps/api/test/openapi.test.ts` › `OpenAPI document › serves a valid OpenAPI 3.1 document` |
| R2 | `openapi.test.ts` › `declares the API token security scheme` |
| R3 | `openapi.test.ts` › `declares the API token security scheme` (`security: []` exactamente en las tres operaciones) |
| R4 | `openapi.test.ts` › `documents every data route` |
| R5 | `openapi.test.ts` › `leaves out admin, auth, token management and its own routes`; `documents every data route` (igualdad de conjuntos) |
| R6 | `openapi.test.ts` › `documents an explicit success response for every operation` |
| R7 | `openapi.test.ts` › `documents no-content responses without content` |
| R8 | `openapi.test.ts` › `documents file responses as binary` |
| R9 | `openapi.test.ts` › `documents multipart uploads` |
| R10 | `openapi.test.ts` › `describes the odometer reading body` |
| R11 | `openapi.test.ts` › `API reference page › serves the spec and the docs page without authentication`; `docker/smoke.mjs` (`openapi`, `api docs` antes del sign-up) |
| R12 | `openapi.test.ts` › `serves the reference page without inline scripts or external resources` |
| R13 | `openapi.test.ts` › `serves the Swagger UI assets` |
| R14 | `openapi.test.ts` › `serves the Swagger UI assets` (`url: '/api/openapi.json'`, `validatorUrl: null`) |
| R15 | `openapi.test.ts` › `serves the reference page without inline scripts or external resources` (cabecera CSP); revisión visual sin violaciones de CSP |
| R16 | `openapi.test.ts` › `answers 404 for unknown docs assets` |
| R17 | `apps/api/test/build.test.ts` › `copies the Swagger UI assets`; `dist/docs` en la imagen |
| R18 | `apps/api/test/docs-assets.test.ts` › `uses the bundled assets when they exist next to the module`, `falls back to swagger-ui-dist when there are no bundled assets` |
| R19 | `apps/api/test/config-docs.test.ts` › `docs/api.md › documents the API and Home Assistant` |
| R20 | `apps/api/test/config-docs.test.ts` › `docs/api.md › documents the API and Home Assistant` (los dos README) |

## Verificación

### `pnpm harness --full`

```
[OK]    131 features: 117 done, 13 pending, 0 spec_ready, 0 blocked
[OK]    Feature activa: #118 api-openapi-docs (in_progress)
[OK]    Rama actual: feat/api-openapi-docs
[OK]    pnpm lint
[OK]    pnpm typecheck
[OK]    pnpm test        (api 61 ficheros / 930 tests, web 138 / 1078, shared 46 / 372, db 3, mobile 45)
[OK]    Arnés en verde.
```

### Docker (nivel 6)

- `docker build -f docker/Dockerfile -t ikrive:api-openapi-docs .`: solo la arquitectura local (amd64), un build.
- `node docker/image-size.mjs ikrive:api-openapi-docs` → **238,8 MB** (límite 250). Como referencia, la `ikrive:dev` local de hace 5 días mide 236,3 MB: unos +2,5 MB, como estimaba el design. `docs/PLAN.md` aún dice 233,4 MB.
- `node docker/smoke.mjs http://127.0.0.1:3187`: todos los checks en verde (`health`, `openapi`, `api docs`, `sign-up`, `create vehicle`, `spa index`, `upload photo`, `serve photo`, `report pdf`). En el contenedor, `dist/docs` contiene solo `swagger-ui-bundle.js` y `swagger-ui.css`. El contenedor se paró por su id.

### Revisión visual (`/api/docs`, Chrome con playwright, contra el contenedor)

- Consola sin errores ni avisos, sin violaciones de CSP y sin peticiones a otros orígenes.
- «Try it out» de `GET /api/health` → 200 (`connect-src 'self'`).
- Capturas:
  - `/tmp/claude-1000/s/376506556598/scratchpad/shots-sIE6HO/api-docs-desktop-light.png`
  - `/tmp/claude-1000/s/376506556598/scratchpad/shots-sIE6HO/api-docs-desktop-dark.png` (Swagger UI no tiene modo oscuro: se ve igual que la clara)
  - `/tmp/claude-1000/s/376506556598/scratchpad/shots-sIE6HO/api-docs-mobile.png`
  - `/tmp/claude-1000/s/376506556598/scratchpad/shots-sIE6HO/api-docs-try-it-out.png`

## Notas para el reviewer

- Las etiquetas (`tags`) salen del segmento de la URL (`odometer`, `photo`, `report`…). Sirven para navegar la página y no son un requirement.
- La versión que muestra la página es `APP_VERSION` (`0.0.0-dev` fuera de la imagen; en la imagen, `IKRIVE_VERSION`, que es `0.0.0` en un build local sin `--build-arg VERSION`).
