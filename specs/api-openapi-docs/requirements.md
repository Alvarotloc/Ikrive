# Requirements — api-openapi-docs

> Feature 118 (fase 10). Especificación OpenAPI generada desde los esquemas zod, página de referencia servida por la instancia y guía con un ejemplo de Home Assistant. Va después de #116 (tokens) y #117 (su tarjeta en Ajustes).
> «Documento» = la respuesta de `GET /api/openapi.json`. «Rutas excluidas» = `/api/auth/*` (puente de Better Auth), todo `/api/admin/…`, todo `/api/me/api-tokens…` (solo con sesión: un token recibe 403), `/api/public/auth-config` (pantalla de login), `/api/openapi.json` y todo `/api/docs…`. «Rutas documentadas» = el resto de rutas registradas bajo `/api/`, sin contar los `HEAD`.

## Especificación

## R1
CUANDO se pide `GET /api/openapi.json`, el sistema DEBE responder 200 `application/json` con un documento OpenAPI 3.1 que el validador `@seriousme/openapi-schema-validator` da por válido.

## R2
El documento DEBE declarar en `components.securitySchemes.apiToken` el esquema `{ type: 'http', scheme: 'bearer' }` y aplicarlo como `security` global.

## R3
El documento DEBE declarar `security: []` en las operaciones que no exigen autenticación: `GET /api/health`, `GET /api/public/reports/{token}` y `GET /api/calendar/{file}`.

## R4
El documento DEBE contener una operación por cada par (método, ruta) de las rutas documentadas, con los parámetros de ruta en formato `{param}`.

## R5
El documento NO DEBE contener ninguna operación de las rutas excluidas.

## R6
El documento DEBE describir en cada operación al menos una respuesta 2xx con una descripción distinta de la genérica `Default Response`.

## R7
CUANDO una ruta documentada responde 204, el documento DEBE describir su respuesta `204` sin `content`.

## R8
CUANDO una ruta documentada devuelve un fichero (foto, archivo y miniatura de adjunto, `report.pdf`, informe público, `.ics` del calendario, `GET /api/me/export`), el documento DEBE describir su respuesta 2xx con su tipo MIME y un esquema `{ type: 'string', format: 'binary' }`.

## R9
CUANDO una ruta documentada recibe un fichero multipart (`PUT …/photo`, `POST …/attachments`, `POST …/csv-import`, `POST /api/me/import`), el documento DEBE describir su `requestBody` como `multipart/form-data` con el campo `file` requerido y `format: binary`.

## R10
El documento DEBE describir el cuerpo de `POST /api/vehicles/{id}/odometer` con `date` requerido (`type: string`, `format: date`) y `value` requerido (`type: integer`, `minimum: 0`, `maximum: 9999999`).

## Acceso

## R11
CUANDO se pide `GET /api/openapi.json` o `GET /api/docs` sin sesión ni token, el sistema DEBE responder 200.

## Página de referencia

## R12
CUANDO se pide `GET /api/docs`, el sistema DEBE responder 200 `text/html` con una página de Swagger UI cuyos `<script>` y `<link>` apuntan solo a rutas bajo `/api/docs/`, sin scripts en línea ni URLs `http(s)://`.

## R13
El sistema DEBE servir `GET /api/docs/swagger-ui-bundle.js` y `GET /api/docs/init.js` con `content-type` JavaScript y `GET /api/docs/swagger-ui.css` con `content-type` `text/css`.

## R14
El sistema DEBE configurar Swagger UI en `/api/docs/init.js` con `url: '/api/openapi.json'` y `validatorUrl: null`.

## R15
MIENTRAS se sirve `/api/docs` o sus recursos, el sistema DEBE mantener la CSP global, con `script-src 'self'` y sin `'unsafe-inline'` en `script-src`.

## R16
SI se pide un recurso bajo `/api/docs/` distinto de los de R13 ENTONCES el sistema DEBE responder 404 `application/problem+json`.

## Build

## R17
El build de la API DEBE copiar `swagger-ui-bundle.js` y `swagger-ui.css` de `swagger-ui-dist` a `dist/docs/`, sin sus source maps.

## R18
CUANDO los recursos de Swagger UI no existen junto al módulo (desarrollo con `tsx`, tests), el sistema DEBE servirlos desde el paquete `swagger-ui-dist`.

## Documentación

## R19
El sistema DEBE documentar en `docs/api.md` cómo crear un token en Ajustes, la cabecera `Authorization: Bearer ikv_…`, la página `/api/docs` y un `rest_command` de Home Assistant que hace `POST /api/vehicles/<id>/odometer` con `date` y `value`.

## R20
El sistema DEBE enlazar `docs/api.md` desde `README.md` y `README.es.md`.

## Acceptance → requirements

| Criterio de `feature_list.json` | Requirements |
|---|---|
| GET /api/openapi.json devuelve una especificación OpenAPI 3 válida (test que la valida) con las rutas públicas de datos y el esquema de autenticación por token | R1, R2, R3, R4, R6, R7, R8, R9, R10, R11 |
| Las rutas de admin y las internas de Better Auth no aparecen en la especificación | R5 |
| Hay una página de referencia navegable servida por la propia instancia, sin recursos de CDN externos | R12, R13, R14, R15, R16, R17, R18 |
| docs/ documenta cómo crear un token y un ejemplo de Home Assistant que registra una lectura de odómetro | R19, R20 |
| Un test falla si una ruta nueva de datos queda fuera de la especificación | R4, R6 |
| pnpm harness --full pasa en verde | T última de `tasks.md` |
