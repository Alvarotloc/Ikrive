# Review — #118 api-openapi-docs

**Veredicto:** APPROVED

## Trazabilidad requirements ↔ tests

Todos en `apps/api/test/openapi.test.ts` salvo que se indique otro fichero. Abiertos y leídos.

- R1: [x] `serves a valid OpenAPI 3.1 document`: 200, `content-type` `application/json`, `openapi` `3.1.x` y `new Validator().validate(...)` → `valid: true` (los errores van en el mensaje).
- R2: [x] `declares the API token security scheme`: `components.securitySchemes.apiToken` `{type: 'http', scheme: 'bearer'}` y `security` global `[{ apiToken: [] }]` con `toEqual`.
- R3: [x] El mismo test: el conjunto de operaciones con `security: []` es **exactamente** `{GET /api/health, GET /api/public/reports/{token}, GET /api/calendar/{file}}`.
- R4: [x] `documents every data route`: las rutas reales salen de un hook `onRoute` (con `vi.mock('fastify')`), sin `HEAD`, solo `/api/` y con la lista de exclusiones escrita a mano. Se compara por igualdad con las operaciones de `paths` (`:p` → `{p}`). Tiene guardas contra un resultado vacío (>50 rutas y contiene `POST /api/vehicles/{id}/odometer`). Si se añade una ruta sin documentar o se oculta una de otra forma, el test falla.
- R5: [x] `leaves out admin, auth, token management and its own routes`: ninguna clave de `paths` empieza por un prefijo excluido, y se comprueba que esas rutas sí están registradas (`/api/auth/*`, `/api/admin/users`, `/api/me/api-tokens`, `/api/docs`). Lo refuerza la igualdad de conjuntos de R4.
- R6: [x] `documents an explicit success response for every operation`: cada operación tiene una respuesta 2xx con `description !== 'Default Response'`.
- R7: [x] `documents no-content responses without content`: `DELETE /api/vehicles/{id}` y `DELETE …/odometer/{readingId}` → `204` con descripción propia y sin `content`. Las demás rutas 204 quedan cubiertas de forma indirecta: sin `NO_CONTENT` saldrían con un `200 Default Response` y fallaría R6.
- R8: [x] `documents file responses as binary`: foto, `report.pdf`, informe público, `.ics`, `me/export`, archivo del adjunto y su miniatura. Cada una con su tipo MIME y `toEqual({type:'string', format:'binary'})`.
- R9: [x] `documents multipart uploads`: foto PUT, adjuntos (los dos padres), `csv-import` y `me/import`. El contenido es **solo** `multipart/form-data`, con `required: ['file']` y `file` binario.
- R10: [x] `describes the odometer reading body`: `date` `{type:'string', format:'date'}`, `value` `{type:'integer', minimum:0, maximum:9999999}` y los dos requeridos.
- R11: [x] `serves the spec and the docs page without authentication`: la app de test sin cookie ni token responde 200 a las dos. `docker/smoke.mjs` lo comprueba también antes del sign-up.
- R12: [x] `serves the reference page without inline scripts or external resources`: `text/html`, todos los `src`/`href` bajo `/api/docs/` (y están los tres), ningún `<script>` sin `src` y ningún `http(s)://`.
- R13: [x] `serves the Swagger UI assets`: los tres responden 200 con `text/javascript`/`text/css` y el bundle contiene `SwaggerUIBundle`.
- R14: [x] El mismo test: `init.js` contiene `url: '/api/openapi.json'` y `validatorUrl: null`.
- R15: [x] `serves the reference page …`: la directiva `script-src` de la cabecera CSP contiene `'self'` y no contiene `'unsafe-inline'`. Además, la revisión visual no encontró violaciones de CSP.
- R16: [x] `answers 404 for unknown docs assets`: `/api/docs/index.css` y `/api/docs/../package.json` → 404 `application/problem+json`.
- R17: [x] `apps/api/test/build.test.ts` › `copies the Swagger UI assets`: `dist/docs` contiene **exactamente** los dos ficheros (así que no hay `.map`) y sus bytes son idénticos a los de `swagger-ui-dist`.
- R18: [x] `apps/api/test/docs-assets.test.ts` › `uses the bundled assets when they exist next to the module` y `falls back to swagger-ui-dist when there are no bundled assets` (ruta dentro de `swagger-ui-dist` y el fichero existe). Además, `openapi.test.ts` sirve los recursos desde `src/` (fallback real).
- R19: [x] `apps/api/test/config-docs.test.ts` › `documents the API and Home Assistant`: `/api/docs`, `Authorization: Bearer`, `rest_command`, `/odometer` y `Tokens de API`. He leído `docs/api.md` entero: cubre todo lo que pide R19 y lo que dice es correcto según el código (las lecturas repetidas se aceptan, la regresión → 409 según `findOdometerConflict`, y fecha futura → 400).
- R20: [x] El mismo test: `README.md` y `README.es.md` contienen `docs/api.md`.

## Tasks
- T1..T13: [x]. Las desviaciones de T1 (`allowBuilds`) y T10 (capturas fuera de `progress/` y etiqueta de la imagen) están justificadas en `impl_api-openapi-docs.md`.

## Evaluación de las 5 desviaciones declaradas

1. **`'@scarf/scarf': false` en `allowBuilds`.** Aceptada. La task decía «sin tocar `allowBuilds`» porque el design daba por hecho que pnpm 11 ignoraba el script en silencio. Según el implementer, en realidad el install falla si no se decide. `false` lo **deniega**, que es justo la intención del design (no ejecutar la telemetría), y el comentario en `pnpm-workspace.yaml` lo explica.
2. **`supports-color` en `OPTIONAL_UNBUNDLED`.** Aceptada. Es el mismo caso que `@opentelemetry/api`: `debug` hace un `require` opcional dentro de un `try`. Los tests del build siguen en verde y el smoke en el contenedor pasó. El comentario de `tsup.config.ts` se amplía para explicarlo.
3. **`isExcludedFromOpenApi` excluye todo lo que no empiece por `/api/`.** Aceptada. Coincide con la definición de «rutas documentadas» de `requirements.md` y evita que las rutas por fichero de `@fastify/static` (SPA) entren en el documento de la imagen. El test de R4 usa el mismo criterio.
4. **Revisión visual contra el contenedor y capturas en el scratchpad.** Aceptada. Es la misma CSP (helmet) sobre el build de producción, y el camino de desarrollo (R18) lo cubren los tests. Las capturas existen y están referenciadas. He comprobado la móvil: la página se ve bien, con versión, OAS 3.1, Authorize y etiquetas.
5. **Etiqueta `ikrive:api-openapi-docs`.** Aceptada. No pisa la `ikrive:dev` de otro trabajo y no cambia lo que se verifica.

## Checkpoints
- C1: [x] `pnpm harness` en verde, una sola feature activa (#118 `in_progress`), rama `feat/api-openapi-docs`.
- C2: [x] Los tres ficheros del spec, EARS con la tabla de acceptance completa, tasks `[x]` y cada R con un test real (ver arriba).
- C3: [x] El diff se ciñe a lo que dice el design: dependencias, `lib/openapi.ts`, `lib/docs-assets.ts`, `modules/openapi/routes.ts`, `app.ts`, `config.openapi`/`NO_CONTENT`/`.describe` en las rutas, `tsup.config.ts`, `smoke.mjs`, docs, README y CHANGELOG. Además van `pnpm-workspace.yaml` y `OPTIONAL_UNBUNDLED`, que son desviaciones justificadas. No hay cambios de otras features.
- C4: [x] Módulo nuevo en `modules/openapi/routes.ts`, cableado en `app.ts`. No tiene servicio ni repositorio porque no hay datos de dominio. No hay recursos con propietario nuevos. Los 404 de recursos desconocidos son RFC 7807 por el not-found global. No hay cambios de BD ni de web.
- C5: [x] Sin `any` ni `@ts-ignore`. `NO_CONTENT` usa un doble cast tipado (`as z.ZodType as z.ZodType<undefined>`), documentado y no `any`. Sin `console.log` ni TODOs.
- C6: [x] He ejecutado `pnpm harness --full` y está en verde (api 61 ficheros / 930 tests, web 138 / 1078, lint y typecheck OK). Los tests usan la app real con SQLite en memoria. La feature no tiene UI de la app; aun así, hay capturas de `/api/docs` referenciadas.
- C7: [x] `impl_api-openapi-docs.md` incluye archivos, mapa R → test, harness, Docker (238,8 MB, smoke en verde) y la revisión visual. `progress/current.md` está al día. Ver el aviso sobre `docs/PLAN.md`.

## Hallazgos
Ninguno bloqueante.

## Avisos para el humano (no bloquean)
- `docs/PLAN.md` (línea 71) aún indica 233,4 MB de imagen amd64. Con esta feature, la medición local da 238,8 MB (unos 11 MB de margen hasta 250). Conviene que el leader actualice la cifra al cerrar.
- Las exclusiones se comparan por prefijo sin barra final (`'/api/docs'`, `'/api/me/api-tokens'`, `'/api/openapi.json'`). Una ruta futura como `/api/docs-foo` o `/api/me/api-tokens-x` quedaría oculta, y el test de R4 no lo vería porque su lista escrita a mano usa los mismos prefijos. Hoy no hay ninguna ruta así.
- Los tests de R7 comprueban explícitamente solo dos rutas 204; el resto queda cubierto de forma indirecta por el test de R6 (ver la trazabilidad).
- El test de R19 no comprueba que `docs/api.md` mencione `date`/`value` ni el método `POST`. Se ha verificado leyendo el documento.
- La imagen `ikrive:api-openapi-docs` sigue en local: `docker rmi ikrive:api-openapi-docs` cuando ya no haga falta.

## Cambios requeridos
Ninguno.
