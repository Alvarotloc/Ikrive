# Review — #91 oidc-login-api (tercera ronda, final)

**Veredicto:** APPROVED

El hallazgo pendiente (R36, la consola de Better Auth) está corregido. Ningún R incumplido, fallo de seguridad ni regresión encontrados en esta ronda.

## Bloqueante

Nada.

## Comprobado en esta ronda

Todo ejecutado por el reviewer. «Antes» es el mismo código sin `logger` ni `onError`, en una copia fuera del repo.

- **Fugas, contra stdout y stderr reales del proceso** (`LOG_LEVEL=trace`; con y sin OIDC; production y development). Unas 740 sondas por modo con OIDC y 600 sin él: las cinco filas, `%0a`, 6.000 caracteres, parámetros repetidos, POST con 4 tipos de contenido y 8 cuerpos, flujos con `state` válido (8 parámetros × 8 valores), cada tabla renombrada, un trigger que falla en cada insert/update/delete de las cuatro tablas, fallos del IdP, excepción con la query dentro y base de datos cerrada. Busca la marca y los `state` y `code` de los flujos con fallo provocado.
  - Ahora: **0 líneas con fuga** en los cuatro modos. Antes: 50 con OIDC y 16 sin él, así que las sondas detectan el problema. La línea JSON falsificada ya no sale.
  - El flujo original sigue terminando bien tras abrirlo en otro navegador.
- **`console.error` del adaptador** (sin la tabla `user`): se sigue imprimiendo y no filtra. Leído en `factory.mjs`: el filtro del *join* sale de la fila o de la clave recibida y el error es el `SqliteError`, sin parámetros. La búsqueda del `state` no es un *join*.
- **Textos permitidos:** buscados uno a uno en el código instalado. Todos son literales, salvo tres casos también fijos: los resultados de `handleOAuthUserInfo` (con `_` por espacios), el del email (interpola el id del proveedor, siempre `oidc`) y `UNEXPECTED_AUTH_ERROR` (nuestro). Además, la comparación es por igualdad exacta: aunque uno fuera dinámico, solo podría imprimirse el texto de la lista.
- **`onError`:** Better Auth lo lee en cada error del objeto original (`api/index.mjs`, `options.onAPIError?.onError`). `createAuthContext` copia las opciones en superficie y conserva el mismo objeto `onAPIError`; `defu` solo actúa si falta base de datos o un plugin devuelve opciones, y el router no usa esa copia. Ejecutado, alternando en la misma app un callback y un login que fallan: el primero no filtra ni imprime `# SERVER_ERROR` y el segundo lo imprime todo, en las cuatro vueltas.
- **Respuestas de las rutas de R36:** idénticas a antes en todas las sondas (estado, `location` y, en los sondeos sin flujo, tipo y cuerpo), incluidos 500, redirecciones y R35. El `content-type` JSON del 500 que declara el implementer ya salía antes en la respuesta final de `/oidc/login`.
- **Rutas ajenas:** 239 peticiones (27 rutas × 7 juegos de cabeceras, 429, errores lanzados de 6 tipos, sin cada tabla, base cerrada), en production y development. Comparadas con antes (con y sin OIDC) y con `main` (sin OIDC): mismas respuestas y mismas líneas de consola (nivel, formato, umbral, número de mensajes y de `# SERVER_ERROR`). Solo difieren identificadores aleatorios, horas y marcos de pila (no comparados).
- **AsyncLocalStorage:** 100 peticiones mezcladas por cinco sockets a la vez, con *keep-alive* y *pipelining*, con y sin OIDC: 0 fugas y las 50 ajenas visibles. `run()` acota el contexto.
- **Tests nuevos:** 19 mutaciones en una copia con base en verde (166): **16 detectadas**. Sin el contexto fallan 19; sin `logger`, 17; sin `onError`, 2. Las tres no detectadas no son fugas: ver mejoras.
- **Tests anteriores: no debilitados.** Idénticos a la segunda ronda (`oidc-*`, `auth-config`, `rate-limit`); `logging` solo añade uno.
- **Alcance y proporción:** la vuelta 2 toca `src/auth.ts`, `src/plugins/auth.ts`, `src/lib/logging.ts` y tests. `isApiRequest`, `requirements.md`, `design.md`, migraciones y móvil, sin cambios frente a HEAD; nada de #100. La lista de textos es más de lo que yo proponía y es necesaria: mi opción A daba los mensajes por fijos y `Invalid callbackURL: <valor>` no lo es. Sin `any`, TODO ni depuración.
- **`pnpm harness --full`: exit 0.** api 663, web 879, shared 328, db 3, e2e unitarios 6; lint y typecheck en verde.

No ejecutado: IdP real, navegador, HTTPS, arm64, Docker, `pnpm test:e2e`, build de producción con OIDC. Lo leído vale para Better Auth 1.7.7 y better-call 1.4.0.

## Rondas anteriores

1. **Primera: CHANGES_REQUESTED.** R19 (límite por IP evitable con `/%61pi/auth/../..`) y R36 (`code` y `state` en el error de `new URL`). Corregidos: `allowList: []` y 400 con host inválido. Verificados en la segunda por socket (siempre 20 × 302 y después 429; ~1.300 peticiones por modo sin fugas) y con 14 mutaciones.
2. **Segunda: CHANGES_REQUESTED.** R36: Better Auth escribía en consola `error`, `state`, `iss` y `user` del callback, sin escapar. Se ofrecieron arreglo (A) o salvedad (B); el leader eligió A.

`plugins/errors.ts` fuera de la tabla del design: aceptado en la segunda (una línea, exigida por R36).

## Desviaciones de la primera entrega

Se mantienen los juicios. La 3 tiene test. La 8 (`state` en consola) queda resuelta: ya no se imprime.

| # | Juicio |
|---|---|
| 1 (R35) | **Aceptada.** Reproducida: sin cookie de flujo termina en `flow_expired`; con ella, en `provider_error`. R35 y R44 chocan en ese caso y el design aprobado resuelve a favor de `flow_expired` («error (también sin cookie de flujo)» y la tabla de códigos). En un flujo real la cookie de flujo (10 min) sobrevive a la de `state` (5 min), así que todo error posterior a validar el `state` la tiene. Sin ella solo llegan peticiones anómalas (HEAD, POST mal formado, parámetros repetidos). Conviene añadir la salvedad a R35 en el spec: lo decide el humano (aviso 1). |
| 2 | **Aceptada.** Better Auth trata `null` como `invalid_code` y redirige; lanzar imprimiría el error en consola. Leído en `callback.mjs`; el destino lo cubre F `maps every failure… token endpoint down`. |
| 4 | **Aceptada.** Ninguna ruta probada evade `redactUrl` (13 por socket y las del test). La fuga del hallazgo 2 es por otra vía, el error. |
| 5 | **Aceptada** (más estricto, según design). |
| 6 (R9) | **Aceptada.** «Último intento» admite contar desde su fin y el design aprobado dice «30 s del fallo anterior». Diferencia máxima 5 s; un único intento simultáneo comprobado. |
| 7 | **Aceptada.** Comprobado en `state.mjs`: `expiresAt` va en el valor. |
| 9 (R2) | **Aceptada.** El design sitúa el chequeo en `.transform`; ninguna configuración incompleta arranca. |
| 10 | **Aceptada.** Docs dentro de lo previsto. |

## Login concurrente de la misma identidad nueva

No bloquea, pero el riesgo no está aceptado por escrito. Con callbacks en paralelo normales (2, 4 y 8), siempre un usuario y una cuenta. Solo forzando que continúen en la misma vuelta del bucle: la vinculación por email deja dos filas en `account` (esa identidad da `provider_error` hasta borrar una; es bloqueo, no acceso indebido) y en instancia vacía puede salir más de un `admin` (hook anterior a #91). En #91 casi no se da; en #100 será normal.

## Trazabilidad requirements ↔ tests

Abierto de nuevo R36; el resto, de las rondas anteriores. Rutas en `apps/api/test/`; F = `oidc-flow`, C = `oidc-accounts`, D = `oidc-discovery`, P = `oidc-provider`, RL = `rate-limit` (`.test.ts`).

- R1: [x] F `does not change login without OIDC` (404, `PROVIDER_NOT_FOUND`, cero peticiones), `auth-config`, `config`
- R2: [x] `config` (los 7 subconjuntos, con y sin nombre, sin valores en el mensaje), `job-cli`
- R3: [x] `config` `treats blank OIDC variables as undefined`
- R4: [x] `config` `rejects an invalid OIDC issuer URL`
- R5: [x] `config-docs`
- R6: [x] F `keeps password login… hangs` / `fails`
- R7: [x] D y P (aborto real y valores 5 s / 10 s exactos)
- R8: [x] D `rejects an invalid document` (13 casos), `logs failures without secrets`
- R9: [x] D `retries once after 30 s…` (29 999 / 30 000), `auth-config`
- R10, R11: [x] `auth-config`
- R12, R13, R14: [x] F (parámetros exactos; destino; filas y `/api/me`)
- R15, R16: [x] F, C
- R17, R18: [x] C, F
- R19: [x] RL: tres endpoints × 7 grafías por socket, 429 en la petición 21, un solo contador, IPs separadas en producción
- R20: [x] F (20 casos, cero filas), P
- R21, R22, R23: [x] F, C
- R24: [x] F `closes the core social endpoints` (8 peticiones × 11 variantes × con y sin sesión, por socket)
- R25, R26, R27: [x] C (16 combinaciones; filas, contraseña y sesiones)
- R31: [x] C (vinculada y por email, 4 combinaciones)
- R32: [x] C `stores no provider tokens` (vuelca todas las tablas)
- R33, R34: [x] F
- R35: [x] F `redirects when the callback fails without a redirect` (con cookie; ver desviación 1)
- R36: [x] Log de Fastify: `logging` (por socket, con y sin OIDC) y F `never logs code, state or tokens`. Consola: `auth-console` (25 tests: las cinco filas, `%0a`, `callbackURL`, error inesperado, tablas, rutas ajenas, concurrencia)
- R38, R44: [x] F
- R45: [x] ejecutado
- R46: [x] RL (429 de Better Auth con y sin OIDC)
- R28–R30, R37, R39–R43: retirados

## Tasks

- T1–T16, T19–T33, T35, T36, T38, T40–T43: [x]. T17, T18, T34, T37, T39: retiradas a #100.

## Checkpoints

- C1: [x] C2: [x] C3: [x] (con `plugins/errors.ts`) C4: [x] C5: [x] C6: [x] C7: [x]

## Avisos para el humano (no bloquean)

1. **Spec, design › Logs: la última frase está desfasada y su premisa era falsa** (ese `state` podía seguir vivo). Texto propuesto, en lugar de «BA escribe en consola el `state` de un flujo no recuperado: ya no es utilizable.»:

   > «BA no escribe por el logger de Fastify, sino en consola. En estas rutas, con y sin OIDC, `logger.log` y `onAPIError.onError` (en un `AsyncLocalStorage` por petición) solo dejan pasar los textos fijos de una lista y, de los errores, tipo, código y pila sin mensaje. En las demás rutas el registro de BA no cambia. La lista corresponde a BA 1.7.7 (versión exacta): al actualizar, un texto nuevo sale como `(message not shown)`, y hay que revisar si hay `console` directos nuevos.»

   Además, la fila de `src/auth.ts` de la tabla de archivos debería mencionar `logger` y `onAPIError.onError`.
2. **Spec, R35 frente a R44:** añadir a R35 «si existe la cookie de flujo» evita la contradicción.
3. **Concurrencia:** decide si se acepta por escrito. Para #100 conviene un índice único `(provider_id, account_id)` en `account` (migración, también en el esquema del móvil), porque la vinculación explícita hará normal el caso que duplica filas.
4. **Anterior a #91: el límite global de 300/min se evita** en `/api/auth/*` con `GET /%61pi/auth/../../api/auth/get-session`. Afecta a `isApiRequest` y pide su propia feature.
5. **Anterior a #91: las demás rutas de auth siguen escribiendo valores de la query sin escapar** (`Invalid callbackURL: …`), también si se llega con `POST /api/auth/callback/../sign-in/email?callbackURL=X`: la ruta resuelta es `sign-in/email`, fuera de R36, y no lleva `code` ni `state`. Permite insertar líneas falsas donde el valor admita saltos de línea (no probado aquí). Pide su propia feature si se quiere cerrar.
6. **Emails reciclados en el IdP (no probado, deducido de R26):** quien controle en el IdP un email que otra cuenta OIDC usó antes (y está verificada en Ikrive) se vincula a ella. Conviene decirlo en la guía de #92.
7. **Ningún IdP real.** El proveedor simulado lo ha escrito quien escribió el cliente. Antes de publicar, prueba al menos uno, con HTTPS y navegador.
8. **Diagnóstico:** en las rutas OIDC ya no se registra el mensaje de los errores, solo tipo, código y pila; `OAuth issuer mismatch` no dice qué emisor llegó. Es el coste de R36.
9. **`describeError`, casos límite sin vía conocida:** una pila reescrita a mano con la query en líneas que parezcan de pila la conservaría.
10. **Al actualizar Better Auth** hay que volver a buscar `console` directo: los tests solo detectan los casos que prueban.

## Mejoras (no bloquean)

- **Sin test: un 4xx en estas rutas no debe registrar `Unexpected error`.** Quitar la primera línea de `onOidcError` no rompe ningún test (ni filtra: solo añade ruido al log).
- Otras dos mutaciones no detectadas: `enterWith` en lugar de `run` (el código usa `run`) y decidir el contexto con la URL en bruto (casi equivalente, porque `isOidcTarget` también la resuelve).
