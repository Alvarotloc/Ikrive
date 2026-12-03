# Design — rate-limit-head-get

## Decisiones a validar en Gate 1

1. **HEAD deja de estar disponible en las dos rutas de PDF** (la segunda opción del acceptance), en lugar de compartir contador. Ver «Alternativas».
2. **HEAD responde 405 con `Allow: GET`**, no el 404 que daría Fastify al quitar el HEAD automático. Un 404 dice «este enlace no existe» y un previsualizador o un comprobador de enlaces que haga HEAD daría el enlace por roto; un 405 dice «usa GET» (RFC 9110 §15.5.6), y quien hace HEAD por cortesía vuelve con GET. Además el 405 es de la ruta, así que el informe público lo manda con su `cache-control: private, no-store` (hook `onSend` del plugin) y el 404 del not-found handler no.
3. **El HEAD cuenta en el límite global (300/min), no en el de 10/min.** Es una respuesta sin trabajo (no toca la BD en el informe público; en el de venta, solo la sesión), igual de barata que un 404. Ponerle el límite de 10 exigiría el mismo contador que el GET, que es justo lo que el plugin no permite (ver abajo).
4. **En el informe de venta, la sesión se comprueba antes del 405**: el `preHandler` `authenticate` del plugin aplica también a la ruta HEAD, así que sin sesión responde 401 como el GET. No se adelanta el 405 para no cambiar el orden de comprobaciones del plugin.

## Estado actual (comprobado en el código y ejecutando)

- **Límite global**: `apps/api/src/app.ts` registra `@fastify/rate-limit` 11.2.1 con `max: 300, timeWindow: '1 minute'` y `allowList: (request) => !isApiRoute(request)`. El plugin añade en `onRoute` un hook a cada ruta; las que no tienen `config.rateLimit` usan **un único `LocalStore`** con la IP como clave, así que GET y HEAD de `/api/health` comparten contador (lo comprueba `counts every spelling that reaches an endpoint`, que incluye un HEAD).
- **Límites propios**: `config: { rateLimit: { max: 10, timeWindow: '1 minute' } }` en `GET /public/reports/:token` (`modules/report-shares/routes.ts`, `publicReportRoutes`) y en `GET /vehicles/:id/report.pdf` (`modules/reports/routes.ts`). Para cada ruta con `config.rateLimit` objeto, el `onRoute` del plugin crea `pluginComponent.store.child(...)`: **un `LocalStore` nuevo por ruta registrada**.
- **OIDC**: no usa el plugin. `plugins/auth.ts` limita los endpoints OIDC por IP en el puente (`oidcLimits`, 20/min) tras resolver el endpoint, sea cual sea el método; Better Auth tiene su `rateLimit` en producción (`auth.ts`) con las rutas OIDC excluidas. Este cambio no toca ninguno de los dos.
- **HEAD automático**: Fastify 5.12.7 tiene `exposeHeadRoutes: true` por defecto. En `lib/route.js`, tras registrar un GET sin HEAD propio, llama a `prepareRoute({ method: 'HEAD', … })` con una copia de las opciones: es **otra ruta**, dispara otra vez `onRoute` y el plugin le crea **otro `LocalStore`**. De ahí los 10 GET + 10 HEAD por minuto.
- **El HEAD ejecuta el handler entero**: usa el mismo handler y solo añade `headRouteOnSendHandler` (`lib/head-route.js`), que calcula `content-length` del payload y lo descarta. O sea, `service.render` / `service.generate` y el PDF completo.

Experimento en el scratchpad con el Fastify y el plugin del repo (límite 2, alternando GET/HEAD con `inject`):

| Variante | Llamadas al handler | Resultado |
|---|---|---|
| Actual (HEAD automático) | 4 | GET 200, HEAD 200, GET 200, HEAD 200, luego 429 → el doble |
| `groupId: 'g'` en el `config.rateLimit` | 4 | igual que el actual: `groupId` solo cambia la clave, cada ruta sigue con su store |
| `method: ['GET', 'HEAD']` en una ruta | 2 | contador compartido, pero el HEAD sigue generando el PDF |
| `exposeHeadRoute: false` | 2 | HEAD 404 (not-found handler, sin cabeceras de límite) |
| `exposeHeadRoute: false` + `app.head` que responde 405 | 2 | HEAD 405 con `x-ratelimit-limit` global; GET 429 al tercero |

Y por socket: un `reply.header('allow', 'GET')` seguido de `throw` se conserva en la respuesta 405 al HEAD (el mismo patrón que el `retry-after` del puente OIDC).

## Clientes que podrían hacer HEAD

- **Web**: el informe de venta se descarga con `api.download` (`lib/data-source/http.ts` → `fetch` GET con cookie o bearer). No hace HEAD.
- **App Android (WebView/APK)**: con servidor, el mismo `fetch` GET con bearer; en modo local el PDF se genera en el dispositivo (`lib/data-source/local/sale-report.ts`) y no llama a la API.
- **Navegadores con el enlace público**: navegar y el visor de PDF piden GET (a veces con `Range`). El gestor de descargas de Android hace GET.
- **Previsualizadores y comprobadores de enlaces** (mensajería, correo, `curl -I`): algunos hacen HEAD para ver el tipo antes del GET. Con 405 + `Allow: GET` ya no consumen un PDF por HEAD; si después hacen GET, cuentan en los 10/min como cualquier visita. Es el único cliente que nota el cambio: pierde el `content-type`/`content-length` previo del PDF, que el enlace ya marca `noindex` y no pretende previsualizar.

## Archivos

- `apps/api/src/lib/errors.ts`: `MethodNotAllowedError extends AppError` (405, `'Method Not Allowed'`), junto a las demás.
- `apps/api/src/lib/http.ts`: handler compartido de las dos rutas.
  ```ts
  /** HEAD of a GET that renders a PDF: Fastify's automatic HEAD would render it too, under a counter of its own. */
  export function headNotAllowed(_request: FastifyRequest, reply: FastifyReply): never {
    reply.header('allow', 'GET');
    throw new MethodNotAllowedError('Use GET to download the report');
  }
  ```
- `apps/api/src/modules/report-shares/routes.ts`: en `publicReportRoutes`, `exposeHeadRoute: false` en el GET y `app.head('/public/reports/:token', headNotAllowed)` sin `config.rateLimit` (límite global). El hook `onSend` del plugin le pone `cache-control: private, no-store`.
- `apps/api/src/modules/reports/routes.ts`: lo mismo para `/vehicles/:id/report.pdf` (el `preHandler` `authenticate` del plugin aplica también al HEAD).
- Sin cambios en `app.ts`, `auth.ts`, `plugins/auth.ts`, la BD, `packages/shared` ni la web.
- `CHANGELOG.md` › `[Unreleased]` › `Fixed`: el límite de 10/min ya no se duplica con HEAD y un HEAD no genera el PDF (responde 405).

## Contrato HTTP

| Petición | Respuesta |
|---|---|
| `HEAD /api/public/reports/:token` (cualquier token) | 405 `application/problem+json`, `Allow: GET`, `cache-control: private, no-store`, sin cuerpo; cuenta en el global |
| `HEAD /api/vehicles/:id/report.pdf` sin sesión | 401 (como el GET) |
| `HEAD /api/vehicles/:id/report.pdf` con sesión | 405 `application/problem+json`, `Allow: GET`, sin cuerpo; cuenta en el global |
| `GET` de ambas | Sin cambios: 200 PDF, 404/400/401 como hoy, 429 al undécimo del minuto |

## Tests

- `apps/api/test/rate-limit.test.ts` (socket, `listenRaw`): por cada ruta, 10 rondas HEAD + GET sin vehículo ni share válidos (GET 404, como el test de grafías existente, para no generar PDFs) y después GET 429. **Coste: 42 peticiones por socket por ruta, 84 en total, sin PDFs; menos de un segundo.**
- `apps/api/test/reports.test.ts` (tiene el `vi.mock` de `generateSaleReportPdf`, así que se puede contar): HEAD con vehículo y share reales → 405 y `generateSaleReportPdf` sin llamar; después un GET por socket → 200 con sus cabeceras, una llamada, `x-ratelimit-remaining: 9`. **Coste: 2 PDFs renderizados (cientos de ms cada uno), como cualquier test de ese fichero.**
- `apps/api/test/route-limits.test.ts` (nuevo, R8): guardián estructural. `vi.mock('fastify')` envuelve la fábrica real y añade al root un hook `onRoute` (comprobado en el scratchpad: el hook del root recibe las rutas de los plugins con prefijo, y el HEAD automático llega con `method: 'HEAD'` y el mismo `config` que su GET; un `app.head` explícito llega sin él). Tras construir la app de test falla si un GET con `config.rateLimit` no declara `exposeHeadRoute: false` o si un HEAD lleva `config.rateLimit` propio, y exige que las dos rutas de PDF estén en la lista para no pasar en vacío. Fichero aparte para que el mock no afecte a otros tests; no cambia `app.ts`. **Coste: construir la app una vez, sin peticiones.**
- Mutaciones (T9): solo en una copia del repo en un directorio nuevo del scratchpad (`mktemp -d`), nunca en el árbol de trabajo.
- Nada de carga ni bucles largos nuevos. Los tests existentes de 300 peticiones (`rate-limit.test.ts`) no se tocan.

## Alternativas descartadas

- **Compartir contador con `groupId` o un `keyGenerator` común**: no funciona con el store en memoria. Ambos solo cambian la clave, y cada ruta con `config.rateLimit` tiene su propio `LocalStore` (`store.child`), así que GET y HEAD siguen contando aparte (comprobado arriba). Funcionaría con Redis, que no usamos.
- **Una ruta `method: ['GET', 'HEAD']`**: comparte contador (un solo `onRoute`, un solo store), pero el HEAD sigue ejecutando el handler. Para no generar el PDF habría que ramificar por método y responder el HEAD sin el PDF: o sin `content-length` (Fastify pone `0` si no hay payload, que miente) o calculándolo, que es generar el PDF. Y para que el HEAD diga 200/404 con verdad, una segunda ruta de validación en cada servicio (token, dueño desactivado, vehículo ajeno) que puede divergir del GET. Mucho código para un método que ningún cliente nuestro usa.
- **Solo `exposeHeadRoute: false`** (HEAD 404 del not-found handler): lo más corto, pero un 404 en un enlace válido lo da por roto a quien haga HEAD, y sale sin el `no-store` del plugin. El 405 cuesta dos líneas más por ruta.
- **Un store propio que comparta contador por URL de ruta**: arreglaría el plugin en general, pero es reimplementar parte de él para dos rutas.

## Riesgos

- Un cliente que solo haga HEAD (sin GET después) para validar el enlace lo verá como «método no admitido». Aceptado: el 405 es la respuesta estándar y ningún cliente propio hace HEAD.
- Si en el futuro se añade otra ruta con límite propio, el HEAD automático vuelve a duplicar su contador. Lo impide el test de `route-limits.test.ts` (R8), que falla al construir la app si una ruta GET con `config.rateLimit` conserva el HEAD automático; quien añada la ruta tendrá que poner `exposeHeadRoute: false` y, si quiere, un `app.head` con `headNotAllowed`. Generalizarlo en código (p. ej. un hook que lo haga solo) queda fuera de alcance.
- El test depende de envolver `fastify` con `vi.mock`; si cambia la forma de importarlo en `app.ts`, el mock podría dejar de aplicarse. Se mitiga exigiendo que las dos rutas de PDF aparezcan en lo capturado.

## Fuera de alcance

- Otras rutas GET caras sin límite propio (export de datos, feed de calendario): su HEAD también ejecuta el handler, pero cuentan en el contador global compartido, así que no hay doble cupo.
- Cambiar `exposeHeadRoutes` de forma global.
