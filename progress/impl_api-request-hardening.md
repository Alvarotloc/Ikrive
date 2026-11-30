# Implementación: api-request-hardening (#101)

Sin bloqueos.

## Cambios por archivo

- `apps/api/src/lib/http.ts`: `isApiRoute`; aviso en el comentario de `isApiRequest` (mismo comportamiento).
- `apps/api/src/app.ts`: `allowList` con `isApiRoute`.
- `apps/api/src/lib/logging.ts`: `escapeControl`; `writeAuthLog` fuera de OIDC escribe un solo argumento escapado. La rama OIDC, `withAuthLogging` y `FIXED_AUTH_MESSAGES` no cambian.
- `apps/api/src/auth.ts`: `onOidcError` → `onAuthError`, fijo en `onAPIError`.
- `apps/api/test/`: `rate-limit`, `logging`, `auth-console`, `mobile-auth` y `static-spa`.

## Trazabilidad

| R | Test |
|---|---|
| R1 | `rate-limit` › `counts every spelling that reaches an endpoint`, `answers 429 past the maximum whatever the spelling` |
| R2 | `rate-limit` › `applies the limit of a route whatever the spelling` (informe público y de venta) |
| R3 | `rate-limit` › `keeps the SPA free whatever the spelling`; los dos tests anteriores de estáticos, sin editar |
| R4 | `mobile-auth` › `gives CORS only to the URL as written` |
| R5 | `static-spa` › `keeps the answer of the requests without a route` |
| R6 | `logging` › `escapes what cannot be seen`, `writes one line per entry`; `auth-console` › `does not let a value forge a line on the other auth routes` |
| R7 | `auth-console` › `keeps the unexpected errors of the other auth routes` (adaptado, decisión 8) |
| R8 | `auth-console` › `answers an unexpected error as before` (3 casos × 2 modos) |
| R9 | `auth-console` › `keeps the log of the other auth routes` (sin editar) y `does not let a value forge a line…` |
| R10 | `rate-limit` › `OIDC rate limit` (sin editar) |
| R11 | `auth-console`, `logging` y `oidc-flow`, tests OIDC sin editar; diff sin cambios en la rama OIDC |
| R12 | `pnpm harness --full` |

## T15 antes de T11

Escrito y ejecutado antes de tocar `src/`: `auth-console.test.ts`, 31 de 31, incluidos los 6 casos de T15. Tras el cambio pasan los mismos, sin editarlos: 500, `application/json; charset=utf-8`, cuerpo `null`.

## Mutaciones (T18)

Copia de `apps/api` y `packages` en el scratchpad; corren `auth-console`, `logging`, `rate-limit`, `mobile-auth`, `static-spa` y `oidc-flow`. Control sin mutar: 204 de 204.

| Mutación | Fallan |
|---|---|
| `isApiRequest` en la `allowList` | T2, T3, T4 (4 casos) |
| `escapeControl` sin efecto | T9, T10, T12, T14 (6) |
| `writeAuthLog` sin `escapeControl` | T10, T12, T14 (5) |
| `onError` como getter | T14 (2) |
| Argumentos sueltos, solo el mensaje escapado | T10, T12, T14 (5) |
| Limitar todo | T5 y los 2 de estáticos (3) |
| CORS por la ruta encontrada | T6 y el preflight existente (2) |
| Fallback de la SPA sin `isApiRequest` | T7 (1) |
| `onAuthError` sin lanzar | T14 y 2 de OIDC (4) |
| `onAuthError` sin filtrar `APIError` | `keeps the log of the other auth routes` y T12 (4) |
| `APIError` con otro cuerpo | T15 (6) |
| Rama OIDC de `writeAuthLog` abierta | 19, todos tests de #91 |

## Verificación

- `pnpm harness --full`: verde. API 680, web 879, shared 328, db 3, móvil 31, e2e (unitarios) 6. Corrió antes de marcar T19 y de escribir este informe; después, solo `pnpm harness`.
- `pnpm test:e2e`: 10 de 10. No ejercita OIDC ni grafías raras: solo muestra que no hay regresión en los flujos web.
- Extra, a mano: `apps/api/dist/server.js` en producción con la consola real. `callbackURL` con `%0a` y `%1b`, y `provider` con salto: una línea cada uno, escapada. La grafía del acceptance llega a 429 tras 100 peticiones, pero ese 429 es el límite propio de Better Auth en producción (100 por 10 s), así que no demuestra el global. Para eso: 101 peticiones a esa grafía dejan `x-ratelimit-remaining: 199` y, tras ellas, `/%61pi/health` da 199 × 200 y después 429 (300 en total, un solo contador).

## Desviaciones y notas

- **Orden:** T1 y T8 se escribieron juntas, y T11 junto a T9, T10, T12 y T14, en vez de una a una. Lo exigido (T15 antes de T11) se cumplió. La bitácora de `current.md` se anotó al final, por grupos.
- **Emisor con cuerpo en T12:** `listenRaw` no envía cuerpo y `helpers.ts` no está en el design; el test lleva su propio `postRaw`, también por socket.
- **Más de lo pedido en los tests:** algunas grafías y mutaciones adicionales.
- **Comentario de `OIDC_RATE_LIMIT`:** corregido en la vuelta 1 (ver abajo), autorizado por el leader.
- **`isOidcRequest`** ya solo se usa dentro de `logging.ts`; sigue exportada.
- En T12, `provider` solo se registra sin OIDC: con OIDC `/sign-in/social` está cerrado y el test afirma que no escribe nada.

## No comprobado

- Navegador contra un proxy inverso real, HTTPS, Docker y la imagen.
- Las 57.000 sondas del design no se han repetido sobre el código final (se hicieron con el prototipo).
- Los tests de consola simulan `console`; la consola real solo se ha visto en la prueba a mano, con dos valores y sin OIDC.
- Los `console` directos del adaptador de Better Auth (residuo del design).
- No se ha ejecutado una petición con `Host` / `X-Forwarded-Host` y `Origin: null` (normalizado por `URL` según el design).

## Vuelta 1 tras la revisión

Solo los tres puntos pedidos; el resto de avisos no se toca. Lo anterior a esta sección es de la primera implementación.

1. **`rate-limit.test.ts` › `applies the limit of a route whatever the spelling`:** el informe de venta usa un vehículo inexistente (UUID, 404) en vez de generar 10 PDF. Se pierde que la respuesta sea un 200 con PDF; a cambio, cada una de las 10 respuestas debe llevar `x-ratelimit-limit: 10`, que demuestra que la atiende la ruta con su límite. Esa aserción es nueva y vale para las dos rutas.
2. **`plugins/auth.ts`:** solo el comentario de `OIDC_RATE_LIMIT`; `allowList: []` no cambia.
3. **`logging.test.ts` y `auth-console.test.ts`:** U+2028, U+2029, U+202E y U+200D como `\u2028`, etc., mismos valores. Los caracteres invisibles literales de `reports.test.ts` y `csv-import.test.ts` no son de esta feature: no se tocan.

**Mutación** (copia en el scratchpad, `isApiRequest` en la `allowList`): fallan T2, T3 y los dos casos de T4. Quitando además la aserción de la cabecera, los dos casos de T4 siguen fallando (`expected 404 to be 429`). Control: 102 de 102 en `rate-limit`, `auth-console` y `logging`. Las otras mutaciones de T18 no se han repetido: `src/` solo cambia en un comentario.

**Tiempo bajo carga:** los cinco ficheros de test tocados, con 56 procesos ocupando CPU (28 núcleos), límite de 60 s para medir. El más lento de los añadidos: 0,38 s (`answers 429 past the maximum whatever the spelling`); el informe de venta, 0,19 s. El resto, 0,32 s o menos. Ninguno se acerca a 5 s. Es una sola medida y no reproduce la carga exacta de la suite.

**`pnpm harness --full`, 10 ejecuciones seguidas, sin solaparse** (no hay más). Iban a ser 6; añadí 4 porque en la 2 no terminó la API.

| # | Resultado |
|---|---|
| 1 | verde, API 680, web 879 |
| 2 | **rojo**: `apps/web/src/features/settings/settings-page.test.tsx` › `saves the reminder hour`, `Test timed out in 5000ms` (5.090 ms). Web 878 de 879. `pnpm` abortó la API antes de terminar: su resultado se desconoce |
| 3 | verde, API 680, web 879 |
| 4 | verde, API 680, web 879 |
| 5 | verde, API 680, web 879 |
| 6 | verde, API 680, web 879 |
| 7 | verde, API 680, web 879 |
| 8 | verde, API 680, web 879 |
| 9 | verde, API 680, web 879 |
| 10 | verde, API 680, web 879 |

9 de 10 en verde. La API terminó y pasó entera en 9 de 9; el test del hallazgo 1 no ha vuelto a fallar. **El harness sigue sin ser estable del todo**: el fallo es el test de web que ya vio el reviewer, ajeno a esta feature y fuera del encargo. R12 y C6 no pueden darse por deterministas mientras siga ahí. `pnpm test:e2e` no se ha repetido en esta vuelta.

Las ejecuciones son anteriores a escribir esta sección y la bitácora; después, solo `pnpm harness`.
