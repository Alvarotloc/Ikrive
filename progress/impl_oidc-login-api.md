# Implementación: oidc-login-api (#91)

Sin bloqueos. Nada de #100: `client=app` → 400, `link` y `exchange` → 404.

## Cambios por archivo

- `packages/shared/src/schemas/auth.ts` (+ índice): `authConfigSchema`, `OIDC_ERROR_CODES`.
- `apps/api/src/config.ts`: variables `OIDC_*` → `config.OIDC`.
- `apps/api/src/oidc/`: `discovery.ts`, `provider.ts`, `plugin.ts` (`login`, `complete`, rutas), `errors.ts`.
- `apps/api/src/auth.ts`: con OIDC, plugin, `disabledPaths`, `onAPIError.errorURL`, `validateUserInfo`, `customRules`. La consulta de cuenta desactivada se extrae a `isDisabled`.
- `apps/api/src/plugins/auth.ts`: límite por IP y R35. `apps/api/src/lib/logging.ts`: redacción.
- `apps/api/src/modules/auth-config/routes.ts` y `apps/api/src/app.ts`: endpoint y conexión.
- `apps/api/package.json`, `apps/web/package.json`, lockfile (solo cambian las entradas). `docs/self-hosting.md`, `.env.example`.

## Trazabilidad

Tests en `apps/api/test/`. flujo = `oidc-flow.test.ts`, cuentas = `oidc-accounts.test.ts`, proveedor = `oidc-provider.test.ts`.

| R | Test |
|---|---|
| R1 | flujo › `does not change login without OIDC`; `auth-config` › `answers null without OIDC`; `config` › `leaves OIDC off without variables` |
| R2 | `config` › `rejects an incomplete OIDC configuration naming the missing variables`; `job-cli` › `fails with an incomplete OIDC configuration` |
| R3 | `config` › `treats blank OIDC variables as undefined` |
| R4 | `config` › `rejects an invalid OIDC issuer URL` |
| R5 | `config-docs` › `documents every environment variable` |
| R6 | flujo › `keeps password login and sessions working while discovery hangs` / `fails` |
| R7 | `oidc-discovery` › `aborts a hanging request`, `gives each request 5 s`; proveedor › `aborts hanging token, JWKS and userinfo requests`, `gives 5 s to JWKS and 10 s to the token endpoint and userinfo` |
| R8 | `oidc-discovery` › `rejects an invalid document`, `accepts an issuer differing in the trailing slash`, `logs failures without secrets` |
| R9 | `oidc-discovery` › `retries once after 30 s with a single request in flight`; `auth-config` › `announces the provider after it recovers` |
| R10 | `auth-config` › `announces the provider name and nothing else`, `answers null at once while discovery hangs or fails` |
| R11 | `auth-config` › `adds CORS headers for the app` |
| R12 | flujo › `sends the authorization request` |
| R13 | flujo › `redirects with provider_unavailable` |
| R14 | flujo › `completes the flow and creates a session` |
| R15 | flujo › `signs in the same account after its email changes`, `does not reuse an account of another issuer with the same sub` |
| R16 | flujo › `names the user from the available claims`; cuentas › `creates an unverified account from an unverified email` |
| R17 | cuentas › `makes the first OIDC user admin` |
| R18 | flujo › `does not overwrite the user with provider data` |
| R19 | `rate-limit` › `limits the OIDC endpoints per IP without a proxy header`, `does not bypass the limit with dot segments`, `does not bypass the limit of <endpoint> with <variante>` (3 × 7, por socket), `does not share a bucket between IPs in production` |
| R20 | flujo › `rejects an invalid identity` (20 casos); proveedor › `falls back to RS256`, `never looks for the key of a symmetric or unsigned id_token` |
| R21 | flujo › `reads the profile from userinfo`, `rejects a userinfo with another sub` |
| R22 | flujo › `does not mix the email and email_verified sources`; cuentas › `links by email only when both sides are verified` |
| R23 | flujo › `rejects a missing or invalid email` |
| R24 | flujo › `closes the core social endpoints` |
| R25 | cuentas › `rejects an OIDC user without an account when sign-up is disabled` |
| R26 | cuentas › `links by email only when both sides are verified` |
| R27 | el anterior y cuentas › `does not change the password or sessions of the pre-registered account` |
| R31 | cuentas › `neither signs in nor links a disabled account` |
| R32 | cuentas › `stores no provider tokens` |
| R33 | flujo › `maps every failure to a stable code` |
| R34 | flujo › `expires the flow` |
| R35 | flujo › `redirects when the callback fails without a redirect` |
| R36 | `logging` › `redacts the OIDC query`, `never carry the query and answer 400`, `never carry the query of a target in absolute form`, `never carry the raw packet` (los tres con y sin OIDC, por socket), `logs what failed on the OIDC endpoints without the error values`; flujo › `never logs code, state or tokens`; `auth-console`: todo el archivo (Vuelta 2) |
| R38 | flujo › `rejects an unsupported client` |
| R44 | flujo › `does not complete outside its flow` |
| design (`redirect: 'error'`) | `oidc-discovery` › `does not follow redirects`; proveedor › `does not follow redirects of token` / `userinfo` |
| R45 | `pnpm harness --full` |
| R46 | `rate-limit` › `keeps the Better Auth limit on other auth routes` (con y sin OIDC) |

## Verificación

- `pnpm harness --full`: verde (lint, typecheck; api 592 tests, web 879, shared 328, db 3, e2e unitarios 6). Los tests OIDC, repetidos tres veces sin fallos.
- **Mutaciones:** 32 cambios que quitan o debilitan una comprobación (nonce, azp, aud, iss, sub, algoritmos, verificación del email, `disabledPaths`, `validateUserInfo`, límite, sesión anterior…). 31 los detectaba algún test. Encontraron dos tests insuficientes, ya corregidos y comprobados con su mutante:
  - lista de algoritmos: `jose` ya rechaza HS256/`none` con un JWKS remoto, así que quitarla no cambiaba el resultado; hay un test que exige el rechazo por `alg` antes de pedir las claves;
  - `does not share a bucket` en el callback no probaba nada: un 429 de Better Auth se convierte en 302 por R35 y solo se miraba el estado. Ahora comprueba el destino. (Ese mutante contaba como detectado por los otros dos endpoints.)
- **Docker:** imagen construida, 236,0 MB (límite 250), smoke test y job en verde con OIDC apagado. Con OIDC y un IdP simulado por HTTP real: discovery colgado → arranque y `null`; `login` → `provider_unavailable` a los 4,7 s (espera el intento ya en curso); recuperación a los 31 s sin reiniciar; flujo completo hasta `/` y `/api/me`; token colgado → `provider_error` a los 10,0 s; query redactada en el log. Configuración incompleta → no arranca y no muestra el secreto. Imagen y contenedores de prueba borrados.

## Sin comprobar

- **Ningún IdP real** (Authentik, Keycloak, Authelia, Google…). Todo es contra proveedores simulados escritos por el mismo implementador: comparten su lectura del estándar.
- Navegador real (cookies `Lax`, CSP) y HTTPS (`__Secure-`): los tests usan un jar propio sobre `http`.
- Imagen arm64 y CI. `pnpm test:e2e` no se ha ejecutado (el flujo sin OIDC no cambia de UI).
- IPv6 por /64 en el límite: se confía en `@fastify/rate-limit`, sin test.
- Inicios de sesión concurrentes de la misma identidad nueva: sin test. `account` no tiene índice único; si se duplicara la fila al vincular, Better Auth rechaza los logins de esa identidad (no da acceso indebido).

## Desviaciones y notas para el reviewer

1. **R35** redirige a `/api/auth/oidc/complete?error=provider_error`, igual que los demás errores del callback, y no directo a `/login`. Así se limpia la cookie y #100 elegirá destino. Sin cookie de flujo acaba en `flow_expired` (R44), no en `provider_error`.
2. `validateAuthorizationCode` devuelve `null` en lugar de lanzar: Better Auth escribe en consola lo que se lanza. El motivo sale por el logger de Ikrive, sin valores de la respuesta.
3. Discovery y userinfo usan también `redirect: 'error'` (el design solo lo pide en token): una redirección no es un 200 y userinfo lleva el Bearer.
4. La redacción de logs (R36) cubre además `..`, `\`, `%3F` y URL absolutas: el puente las resuelve y llegan al callback.
5. R20: se rechazan también `sub` en blanco o no textual, y la falta de `iat` (design).
6. Los 30 s de reintento cuentan desde que **termina** el intento fallido (design), no desde que empieza (R9 dice «último intento»): hasta 5 s de diferencia.
7. **Caducidad del `state`**: la hace cumplir `expiresAt` dentro del valor, no la columna `verification.expires_at`, que Better Auth 1.7.7 solo usa para limpiar. Ambas son 10 min, así que R34 se cumple; el test avanza el reloj. #100 debe tenerlo en cuenta si prueba caducidades tocando la columna.
8. **Consola de Better Auth** (R36): resuelto en la Vuelta 2; el `state` tampoco se imprime ya, así que la excepción del design › Logs («BA escribe en consola el `state`…») ha dejado de usarse.
9. R2: si otra variable ajena es inválida (p. ej. `PORT=x`), zod para antes y las `OIDC_*` que faltan salen al corregirla. La validación cruzada con `AUTH_SECRET` sí se acumula.
10. `docs/self-hosting.md`: la lista de rutas sin sesión omitía `/api/auth/*` y `/api/health`; se añaden junto a las de OIDC.

## Vuelta 1

Corrige los hallazgos 1 y 2 y el aviso 3 de `progress/review_oidc-login-api.md`. No se tocan `isApiRequest`, el límite global, `requirements.md` ni las migraciones.

### Cambios

- **R19** (`plugins/auth.ts`): el límite OIDC lleva `allowList: []`, que sustituye a la heredada. El puente ya ha elegido el endpoint por `url.pathname`.
- **R36** — vías encontradas hacia el log de Fastify, todas reproducidas con un test que falla sin el arreglo:

  | Vía | Arreglo |
  |---|---|
  | `new URL` con `Host`, `X-Forwarded-Host` o `X-Forwarded-Proto` inválidos: la query va en `input` (hallazgo 2) | `plugins/auth.ts`, `requestUrl`: 400 `problem+json`, sin registrar error |
  | `new Request` con credenciales en el host (`Host: user@h`, `GET http://u:p@h/…`): la URL entera va en `message` y `stack` | el mismo 400 |
  | Log de petición con destino absoluto y `?` antes de la ruta (`GET http://h?x=1/api/auth/callback/oidc?code=…`): el router la trata como el callback y `redactUrl` no | `lib/logging.ts`: se comprueba también sin el origen, como lo quita el router |
  | Petición mal formada o con cabeceras demasiado grandes, con `LOG_LEVEL=trace`: Fastify registra `rawPacket`, los bytes de la petición | `lib/logging.ts`: `redact` de `err.rawPacket` (en todas las rutas: ese error no tiene ruta) |
  | Cualquier otro error 500 de esas rutas (`message`, `cause`, `errors`, propiedades) | `plugins/errors.ts` + `loggableError`: solo tipo, `code` de error y líneas de la pila. Las demás rutas registran el error completo, como antes |

  El log de respuesta solo lleva `statusCode` y `responseTime`: nada que quitar. Todo vale con OIDC encendido y apagado. El 400 se aplica a todo `/api/auth/*`; antes esas peticiones eran siempre 500.
- **Aviso 3**: solo tests. `createFakeIdp` gana `redirecting` y `followed`, que imitan los modos de `redirect` de `fetch`.
- Tests: `listenRaw` en `test/helpers.ts` (peticiones por socket real). `never logs code, state or tokens` miraba la consola con `String(arg)`, que convierte los objetos en `[object Object]`; ahora usa `inspect`. Sigue en verde.

### Comprobación

Los tests de R19 y R36 se escribieron y se vieron fallar antes del arreglo (salvo `logs what failed on the OIDC endpoints without the error values` en su forma final y los casos `http://h?x=1`, `http://%zz` y `http://a%20b`, escritos después). 14 mutaciones, cada una detectada por su test: `allowList`, credenciales, 400, error en bruto, los dos anteriores a la vez (la fuga original), `rawPacket`, forma absoluta, forma absoluta con `..`, pila completa, redactar también las demás rutas, y `redirect` en token y userinfo juntos, en cada uno y en discovery. «Forma absoluta» solo la detectaba al principio el test unitario; con el caso `http://h?x=1` la detecta también el de socket.

`pnpm harness --full`: exit 0 (api 637 tests, web 879, shared 328, db 3, e2e unitarios 6; lint y typecheck en verde).

### Desviaciones

- `plugins/errors.ts` no está en la tabla de archivos del design. Es el único sitio por el que pasan los errores de los hooks y del puente con la URL a mano; cambia una línea.
- En esas rutas, un 500 deja de registrar el mensaje del error: se pierde detalle de diagnóstico a cambio de que R36 no dependa de qué error sea.

### Consola de Better Auth (sin resolver en la Vuelta 1; resuelto en la Vuelta 2)

Estado anterior al arreglo:

Better Auth no escribe por el logger de Fastify, sino por `console`. Comprobado con una sonda (no guardada), con OIDC encendido; el `code` no apareció en ningún caso, pero sí otros valores de la query del callback:

| Petición | Lo que imprime |
|---|---|
| `callback/oidc?error=X` sin `state` | `State not found X` |
| `callback/oidc?code=…&state=X` con `state` desconocido | `details: { state: 'X' }` (aceptado en el design › Logs) |
| `callback/oidc?code=…&iss=X&state=<válido>` con otro `iss` | `received: 'X'` |

Con la base de datos rota o cerrada imprime el error de SQLite; en lo inspeccionado (primeros 900 caracteres de cada línea) no aparece ni `code` ni `state`. **`error` e `iss` no están cubiertos por la aceptación del design**, y leído al pie de la letra R36 no los permite. No se cambió en esta vuelta: filtrar el logger de Better Auth (`logger.log`) afecta a todas las rutas de auth y era decisión de diseño. Después se eligió la opción A de la review.

### Sin comprobar

- La sonda de consola con OIDC apagado. Leyendo `callback.mjs`, el callback existe también ahí y las dos primeras líneas se imprimirían igual.
- Redirecciones contra el `fetch` real de Node: se prueba con un `fetch` simulado (el design descarta puertos en los tests del IdP).
- Docker, navegador, IdP real y `pnpm test:e2e`: no repetidos en esta vuelta. Lo no comprobado de la primera entrega sigue igual.

## Vuelta 2

Corrige el hallazgo bloqueante de la segunda review con la opción A. Sin tocar `isApiRequest`, el límite global, `requirements.md`, `design.md` ni migraciones. **R36 se cumple sin salvedades conocidas.**

### Cambios

- `plugins/auth.ts`: `auth.handler` se ejecuta dentro de `withAuthLogging(url.pathname, …)`, con y sin OIDC.
- `lib/logging.ts`: contexto `AsyncLocalStorage` (solo en las rutas de R36) y `writeAuthLog`. En ellas se imprime el nivel, el mensaje **si está en una lista de textos literales** y, de los argumentos, solo los `Error`, reducidos a tipo, código y líneas de pila. Cualquier otro mensaje sale como `(message not shown)` con el punto del código que lo registró. Fuera de ese contexto se delega intacto.
- `auth.ts`: `logger.log` (delega en `createLogger()` de Better Auth) y `onAPIError.onError`.
- `loggableError` (aviso 6): tolera un error sin prototipo, una pila no textual y un mensaje cambiado después; solo conserva líneas de pila. Sigue abierto: una pila reescrita a mano con la query en líneas que parezcan de pila.

### Qué registra Better Auth 1.7.7 (leído en el código instalado)

- **Mensajes no fijos.** La opción A los daba por fijos y no lo son:
  - `Invalid callbackURL: <valor>`: con `POST /api/auth/callback/oidc?callbackURL=https://X`, sin sesión, con y sin OIDC. **Fuga que no figuraba en la review**, reproducida. `Invalid origin: <valor>` es igual con una cabecera.
  - `e.message` de los errores que mencionan «table», «column», «relation»… y `e.name` de los demás (manejador de errores del router).
  - El adaptador y los hooks interpolan modelos y orígenes. Por eso hay una lista de textos permitidos: si una versión nueva cambia un texto, se deja de mostrar, no se filtra.
- **Fuera del logger configurado:**
  - better-call hace `console.error('# SERVER_ERROR: ', error)` con el error entero. Otra fuga posible, reproducida con un error que lleva la query. `onError` la corta lanzando un `APIError` 500 (misma respuesta). Es un *getter* que solo lo devuelve en estas rutas: un manejador fijo habría cambiado el registro de las demás. Depende de que Better Auth lea la opción en cada error; si dejara de hacerlo, falla un test.
  - El logger global de Better Auth usa el configurado cuando hay un endpoint en curso; en estas rutas no encontré usos fuera de él (`safeJSONParse` y el adaptador corren dentro).
  - El adaptador hace `console.error(error)` si falla la consulta de un *join* (p. ej., sin la tabla `user`). **Se sigue imprimiendo**, pero sus parámetros salen de filas de la BD y el error es un `SqliteError` sin parámetros: la query no llega ahí. Es deducción por lectura, más el test sin cada tabla.
  - El `console.log` de `create` con `id` solo imprime la pila; los demás `console` son de depuración, desactivada.
- **Después de la petición:** no hay `backgroundTasks` ni almacenamiento secundario, y el límite usa memoria: no queda trabajo en segundo plano que registre. Lo que naciera de la petición heredaría el contexto. `runInBackground` descarta los errores.
- **Aviso de una sola vez** (límite sin IP): está en la lista; si el primero en dispararlo es el callback, no se pierde.

### Tests

`test/auth-console.test.ts` (25): captura los cinco métodos de `console` con `format` e `inspect`. Antes del arreglo: 16 de los 20 casos iniciales en rojo; los otros 4 (registro de rutas ajenas) en verde antes y después. Los 5 restantes (tablas y email) se añadieron tras el arreglo.

| Caso | Test | OIDC |
|---|---|---|
| `error` sin `state` | `hides the error without a state` | ambos |
| `state` desconocido | `hides an unknown state` | ambos |
| otro navegador (y el flujo original termina después) | `hides the state of a flow opened in another browser` | encendido |
| `iss` distinto | `hides another issuer` | encendido |
| `user` que no es JSON | `hides a user that is not JSON` | encendido |
| `%0a` y `%0d%0a` | `does not let a line break forge a line` | ambos |
| `callbackURL` en POST | `hides a message with a value of the query` | ambos |
| `# SERVER_ERROR` y mensaje con «table» | `hides an unexpected error with the query` | encendido |
| sin cada tabla | `hides the query without the … table` | encendido |
| otras grafías y otro proveedor | `covers every way of writing the route` | ambos |
| rutas ajenas | `keeps the log of the other auth routes`, `keeps the unexpected errors of the other auth routes` | ambos |
| concurrencia | `does not mix concurrent requests of both kinds` | encendido |
| diagnóstico | `says that the provider gave no email` y los de arriba, que exigen mensaje, tipo, código o lugar | encendido |

Los casos marcados «encendido» que necesitan un `state` válido no existen sin OIDC. Más `logging` › `describes an error of the OIDC endpoints that is not as expected`.

**Mutaciones:** 28, sobre los archivos reales y restaurados después (`md5` igual). 27 detectadas, entre ellas cada pieza por separado, contexto solo con OIDC, contexto siempre, variable global en lugar de `AsyncLocalStorage`, y `onError` en todas las rutas. «Solo líneas de pila» no la detectaba su test (Node escribe la pila al leerla); corregido y comprobado. La restante («las demás rutas abren su propio contexto vacío») es equivalente: no cambia nada observable.

**Sonda por socket** (no guardada), contra la salida real del proceso (stdout y stderr), con y sin OIDC, en `production` y `development`, `LOG_LEVEL=trace`: 4 × 3.080 peticiones (8 rutas × 11 parámetros × 7 valores × 5 formas). Ninguna aparición de la marca, 717 líneas de Better Auth por modo. No incluye callbacks con `state` válido (los cubren los tests).

`pnpm harness --full`: exit 0 (api 663, web 879, shared 328, db 3, e2e unitarios 6; lint y typecheck en verde).

### Trazabilidad de R36

Log de Fastify: los tests de `logging` y flujo de la tabla general. Consola de Better Auth: `auth-console.test.ts`, la tabla anterior.

### Desviaciones y pérdida de diagnóstico

- En esas rutas ya no se ve el mensaje del error: un `StateError` deja tipo y código (Better Auth le quita la pila), y `OAuth issuer mismatch` no muestra los emisores.
- El 500 por un error no esperado (que el callback convierte en redirección por R35) pasa a llevar `content-type: application/json` en `/api/auth/oidc/*`; el cuerpo sigue vacío.

### Sin comprobar

- Docker, navegador, IdP real y `pnpm test:e2e`: no repetidos. El build de producción (`tsup`, sin OIDC, por HTTP): solo tres peticiones (`error` con `%0a`, `state`, `callbackURL`), sin fugas. Con OIDC, no. Lo no comprobado de las vueltas anteriores sigue igual.
- Todo lo leído vale para Better Auth 1.7.7 y better-call 1.4.0: al actualizar hay que volver a buscar `console` directo. Los tests detectan solo los casos de la tabla.
- Las mutaciones corrieron contra `auth-console` y `logging`, no contra toda la suite.
