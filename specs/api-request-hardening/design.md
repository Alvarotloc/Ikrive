# Design — api-request-hardening

Dos cambios pequeños en la API, sin BD, contrato, dependencias, i18n ni UI. «BA» es Better Auth 1.7.7.

## Decisiones a validar en Gate 1

1. **El límite mira la ruta que encontró el router, no la URL.** `isApiRequest` no cambia: CORS y el fallback de la SPA la siguen usando (tabla de abajo).
2. **Alcance mayor que el descrito.** El fallo no es solo de auth: afecta a todos los endpoints y a los límites propios de 10/min. `GET /%61pi/public/reports/<token>` no tiene hoy ningún límite: se puede tantear tokens y generar PDF sin freno. Se arregla con la misma línea.
3. **Lo que no llega a una ruta sigue sin contar:** 404 de `/api/nope`, URL mal formada (400), preflight. Es lo de hoy y el acceptance dice «que llega a un endpoint».
4. **OIDC con grafías raras pasa a contar también en el global** (hoy solo la grafía normal), y sus respuestas ganan `x-ratelimit-*`. Lo exige el primer acceptance. El 20/min no cambia, pero quien agote los 300 con otras peticiones recibe antes el 429 global, como ya pasa con la grafía normal.
5. **Se escapa, no se oculta:** el valor sigue visible para diagnosticar. Ocultarlo, como en OIDC, pediría otra lista de textos para todas las rutas.
6. **Una entrada, una línea:** las pilas de error de BA fuera de OIDC salen en una línea, con `\n` literal. Se leen peor; a cambio, ningún salto de línea inserta nada, sea cual sea su origen.
7. **También cubre el cuerpo**, que el acceptance no nombra: `callbackURL`, `redirectTo`, `errorCallbackURL`, `newUserCallbackURL` y `provider` insertan líneas hoy y pasan por el mismo sitio.
8. **Errores inesperados de BA:** hoy salen dos veces, la segunda por `console.error('# SERVER_ERROR: ', error)`, fuera del logger. Pasan a salir una vez, como `Unexpected error <error>`. Obliga a **cambiar un test de #91** (`keeps the unexpected errors of the other auth routes`), que fija la línea `# SERVER_ERROR`. No he encontrado ninguna petición que meta hoy un valor por esa vía; se cierra porque el acceptance dice «ningún valor». Si se prefiere no tocarlo, se retiran R7, R8 y sus tasks.
   - Coste: dejan de registrarse los `APIError` que no son 500 y cuyo mensaje contiene `table`, `column`, `relation`, etc. Era un efecto accidental de BA: son respuestas normales.

## Comprobado ejecutando (por socket, con el código real)

Scripts en el scratchpad, fuera del repo. «Prototipo»: copia del repo con los cambios de abajo.

**Grafías, hoy:**

| Grafía | Qué pasa | ¿Cuenta? |
|---|---|---|
| `/api/health`, `/api/%68ealth`, `?x`, `#x` | llega | sí |
| `/%61pi/health`, `/%61%70%69/%68ealth` | llega | **no** |
| `http://h/api/health`, `HTTP://…`, `https://otro/…`, `http://h/%61pi/health` | llega | **no** |
| `/%61pi/auth/../../api/auth/get-session`, con `..\..\api\auth\…` | llega a BA | **no** |
| `/api/auth/%2e%2e/%2e%2e/api/auth/ok` | llega a BA | sí |
| `/%61pi/auth/get-session`, `/%61pi/auth/../ok`, `http://h/%61pi/auth/x/../get-session`, `/api/a%75th/get-session` | llega al puente; BA da 404 | solo la última |
| `/%61pi/public/reports/:token`, `/%61pi/calendar/x.ics` | llega | **no** (30 peticiones, ningún 429) |
| `HEAD /%61pi/health` | llega | **no** |
| `/API/…`, `//api/…`, `/./api/…`, `/x/../api/…`, `/%2fapi/…`, `/api%2fhealth`, `/api\health`, `/%2561pi/…`, `/api;x/…`, `ftp://…`, `http://h//api/…` | sin ruta: SPA | no |
| `/api//health`, `/api/health/`, `/api/x/../health`, `/api/health;x`, `%00` | sin ruta: 404 | no |
| `/api/auth/%zz`, `/%E1pi/…`, `http:///…`, `\api\…` | 400 antes de llegar a una ruta | no |

Es decir: Fastify decodifica la ruta y quita el origen de la forma absoluta, pero no resuelve `..`; eso lo hace el `new URL` del puente de auth. Con 350 peticiones a la grafía del acceptance, 350 × 200.

En el prototipo cuentan todas las que llegan a una ruta (incluidos los 10/min) y ninguna más; estáticos, CORS y respuestas, idénticos en la tabla completa.

**Consola, hoy** (57.000 sondas por modo: las 32 combinaciones de método y endpoint de BA × 18 parámetros, cabeceras y cuerpo; production y development; con OIDC; sin las tablas y con la base cerrada):

| Origen | Vía | Salto de línea |
|---|---|---|
| query `callbackURL` (único parámetro; cualquier POST) | mensaje `Invalid callbackURL: …`, sin escapar | **inserta líneas** (`%0a`, `%0d%0a`); también ESC, U+0085 y U+2028 crudos |
| `Origin`, o `Referer` si no hay `Origin` | mensaje `Invalid origin: …`, sin escapar | no admite CR, LF ni ESC (Node los rechaza), pero sí tabulador, U+0085 y U+009B (CSI) crudos |
| `Host` / `X-Forwarded-Host` con `Origin: null` | `Invalid origin: http://…`, normalizado por `URL` | no |
| `Sec-Fetch-Dest` | argumento objeto, escapado por `inspect` | no |
| cuerpo: las cuatro URL de la decisión 7 | mensaje, sin escapar | **inserta líneas** |
| cuerpo `provider` | argumento, entre comillas | **parte el valor en varias líneas** |

Todas pasan por `logger.log` (`logAuth`). `%s` o `%o` en un valor no hicieron nada (esos mensajes van sin argumentos). El log de Fastify es JSON y no se rompe: ninguna línea mal formada. En los 500 provocados no sale ningún valor de la petición. `POST /api/auth/callback/../sign-in/email?callbackURL=…` se comporta como `sign-in/email`, no como OIDC.

En el prototipo, con las mismas sondas, **cero líneas insertadas**, ninguno de esos caracteres crudo y el mismo recuento de estados HTTP. Los 500 de login y alta tienen igual estado, tipo y cuerpo. Los tests actuales de la API: 661 de 663; fallan solo las dos variantes del test de la decisión 8.

**No comprobado:** navegador, proxy inverso real, HTTPS, HTTP/2 (no se usa), Docker, la imagen empaquetada, `pnpm test:e2e`. El PDF del informe de venta (mismo mecanismo que el público) y `Host` (solo `X-Forwarded-Host`) se han leído, no ejecutado. Un valor de la petición en un error inesperado solo se ha simulado. Los textos `console` directos del adaptador se han leído, no provocado con valores.

## Archivos

| Capa | Archivo | Cambio |
|---|---|---|
| api | `src/lib/http.ts` | `isApiRoute`; el comentario de `isApiRequest` avisa de que mira la URL tal como llega y no sirve para límites |
| api | `src/app.ts` | `allowList` del límite con `isApiRoute` |
| api | `src/lib/logging.ts` | `escapeControl`; rama no OIDC de `writeAuthLog`; comentarios |
| api | `src/auth.ts` | `onError` fijo en vez de getter; `onOidcError` → `onAuthError`; comentarios |
| api | `src/plugins/auth.ts` | solo el comentario de `OIDC_RATE_LIMIT`, que esta feature deja desfasado (añadido tras la revisión 1) |
| api | `test/rate-limit.test.ts`, `logging.test.ts`, `auth-console.test.ts`, `mobile-auth.test.ts`, `static-spa.test.ts` | tests |

```ts
// lib/http.ts
/** Whether the route the router matched belongs to the API, however the URL was written. */
export const isApiRoute = (request: FastifyRequest) => request.routeOptions.url?.startsWith('/api/') ?? false;

// lib/logging.ts
export function escapeControl(text: string): string; // [\p{Cc}\p{Cf}\p{Zl}\p{Zp}] → \n, \r, \t o \u{hex}
// writeAuthLog, fuera de OIDC: un solo argumento, para que console no interprete `%`
write(escapeControl([message, ...args].map((v) => (typeof v === 'string' ? v : inspect(v))).join(' ')));

// auth.ts: cuerpo actual de onOidcError, para todas las rutas
onAPIError: { …, onError: onAuthError }
```

La rama OIDC de `writeAuthLog`, `withAuthLogging`, `FIXED_AUTH_MESSAGES` y el límite del puente **no se tocan**. El escape va antes del prefijo de BA (fecha, nivel, colores), que no cambia. También afecta a los avisos de BA al arrancar y a los de `getSession` en las demás rutas: solo si llevan saltos de línea o argumentos.

## Los tres usos de `isApiRequest`

| Uso | Decisión | Efecto si se cambiara |
|---|---|---|
| Límite (`app.ts`) | **Pasa a la ruta encontrada** | — |
| Fallback de la SPA (`app.ts`) | Sin cambios | Ahí no hay ruta encontrada. Normalizar la URL solo cambiaría el HTML por un 404 JSON en URL como `/%61pi/nope`: nada que proteger |
| CORS (`cors.ts`) | Sin cambios | Con la ruta, los preflight perderían CORS: corre en `onRequest` global y la ruta de un `OPTIONS` es `*`, no la de destino. Normalizar la URL **ampliaría** las grafías con permiso. Hoy falla cerrado, y la app siempre usa la forma normal |

Consecuencia: un 429 de una grafía rara no lleva CORS, como hoy el resto de sus respuestas.

## Alternativas descartadas

- **Normalizar la URL en `isApiRequest`** (decodificar, `..`, forma absoluta): reimplementa el router y cualquier diferencia vuelve a ser un hueco; además, cambia CORS y la SPA.
- **`allowList: []`, limitar todo:** los estáticos gastarían el cupo (la SPA recibiría 429).
- **Lista de exentos** (estáticos y `/`): se registra una ruta por fichero, hay que mantenerla.
- **Rechazar con 400 las grafías no canónicas:** cambia contratos y rompería clientes legítimos que codifican de más o usan la forma absoluta.
- **Escapar solo `callbackURL` y `origin` en el puente:** hay más vías (cuerpo, argumentos) y una versión nueva de BA puede añadir otras.
- **Parchear `console` global** con `AsyncLocalStorage`: cubriría también el adaptador, pero afecta a todo el proceso.
- **Llevar los registros de BA a pino:** escapa solo, pero cambia el formato y el destino de todos.

## Riesgos

- **Depende de `request.routeOptions.url`** (API pública de Fastify 5). Una ruta nueva fuera de `/api/` queda exenta, como hoy.
- **Un directorio `api/` dentro de `WEB_DIST_DIR`** contaría como API. No existe (y ya hoy contaría).
- **Residuo en consola:** el adaptador de BA tiene dos `console` directos (`factory.mjs`: error del *join* de reserva y pila del `id` forzado). Leídos: el primero escribe el error de SQLite, sin parámetros; el segundo, una pila propia. No se tocan. Hay que repasarlo al actualizar BA.
- **Tamaño:** un cuerpo grande con `callbackURL` sigue escribiendo una línea grande (hasta 1 MiB). No cambia.
- **`X-Forwarded-For` falso** sigue esquivando el límite si el puerto está expuesto sin proxy (`trustProxy`, ya documentado en `docs/self-hosting.md`).
- **#100** (sin aprobar) toca `auth.ts` y `plugins/auth.ts`; conflicto menor. Su spec no depende de lo que cambia aquí.

## Fuera de alcance

Límite de los 404; `trustProxy`; ampliar CORS; ocultar valores; el límite de BA (3 por 10 s en login), que va por ruta resuelta y no se ha tocado; formato del log de Fastify.
