# Review — #101 api-request-hardening

**Veredicto vigente (revisión 2, al final):** APPROVED

# Revisión 1

**Veredicto:** CHANGES_REQUESTED

El código de `src/` cumple el spec y no he conseguido romperlo. Se rechaza por R12: un test nuevo de esta feature deja `pnpm harness --full` en rojo de forma intermitente (3 de 7 ejecuciones).

## Trazabilidad requirements ↔ tests

Tests leídos; las mutaciones citadas las he repetido en una copia (control: 204 de 204).

- R1: [x] `rate-limit.test.ts` › `counts every spelling that reaches an endpoint` (estado y `remaining` exacto, un contador) y `answers 429 past the maximum whatever the spelling`. Con `isApiRequest` fallan
- R2: [x] `rate-limit.test.ts` › `applies the limit of a route whatever the spelling` (10 y 429, dos rutas). Verifica lo que dice, pero es inestable: hallazgo 1
- R3: [x] `rate-limit.test.ts` › `keeps the SPA free whatever the spelling`; falla si se limita todo
- R4: [x] `mobile-auth.test.ts` › `gives CORS only to the URL as written`; falla con CORS por ruta
- R5: [x] `static-spa.test.ts` › `keeps the answer of the requests without a route`; falla sin `isApiRequest` en el fallback
- R6: [x] `logging.test.ts` › `escapes what cannot be seen`, `writes one line per entry`; `auth-console.test.ts` › `does not let a value forge a line on the other auth routes` (texto completo de la entrada)
- R7: [x] `auth-console.test.ts` › `keeps the unexpected errors of the other auth routes`; falla con `onError` como getter
- R8: [x] `auth-console.test.ts` › `answers an unexpected error as before`. Ejecutado por mí sobre el código de `main`: 6 de 6, así que fija de verdad el comportamiento anterior
- R9: [x] `auth-console.test.ts` › `keeps the log of the other auth routes` (sin editar)
- R10: [x] `OIDC rate limit` sin editar (en el diff de `rate-limit.test.ts` solo se borra la línea de import)
- R11: [x] tests OIDC sin editar; rama OIDC de `writeAuthLog` sin cambios; con esa rama abierta fallan 19
- R12: [ ] ← hallazgo 1

## Tasks
- T1..T18: [x]
- T19: marcada; su «harness en verde» no es reproducible (hallazgo 1). `pnpm test:e2e`, repetido: 10 de 10

## Checkpoints
- C1: [x] · C2: [x] · C3: [x] · C4: [x] (sin BD, contrato, web ni dominio) · C5: [x] · C7: [x]
- C6: [ ] `pnpm harness --full` en verde: no es estable

## Comprobado ejecutando

- **Grafías, por socket crudo:** 41.760 peticiones (con y sin OIDC; 8 métodos, 20 prefijos, 15 formas de escribir `/api`, 29 finales; todos los prefijos con GET y cuatro con el resto). Se detecta por `diagnostics_channel` si la petición llega a un handler. De 2.100 que llegan a una ruta `/api/`: en `main`, 1.980 sin contar; aquí, **0**. Lo único que cuenta sin llegar al handler es el POST sin cuerpo, que sí encuentra ruta (400), como en `main`. `/public/reports/:token`, mezclando grafías: pasan 10 de 30 (en `main`, 30 de 30).
- **Consola real** (stdout y stderr de un proceso aparte, sin simular `console`): 9.180 peticiones × 20 combinaciones (con y sin OIDC, production y development; base normal, sin tablas, sin `session`, sin `verification`, cerrada) y 7.395 × 2 con la sesión viva. 36 endpoints y grafías; query (nombre, valor, repetido), 15 cabeceras, cuerpo (valor, array, clave) y cuerpos que no son objeto; `Host` y `X-Forwarded-Host` con `Origin: null` incluidos. **0 líneas sin el prefijo de BA y 0 caracteres `Cc/Cf/Zl/Zp` tras él**; log de Fastify: 0 líneas mal formadas. La misma sonda sobre `main` detecta hasta 23.649 líneas insertadas, en su mayor parte pilas.
- **Respuestas frente a `main`** (estado, cabeceras y cuerpo): en development, 0 diferencias en las 10 combinaciones de 9.180. En production, de 0 a 3 por combinación; las inspeccionadas son el límite propio de BA con una `X-Forwarded-For` inválida, que reparte el cupo por orden de llegada. Con la sesión viva, solo difieren los ids aleatorios de cada ejecución.
- **Errores que dejan de registrarse:** ninguno. El número de `Unexpected error` coincide con el de `# SERVER_ERROR` de `main` en development (666, 399, 134) y en production varía en 2 como mucho, por ese mismo reparto.
- **`inspect(error)` no expone nada nuevo:** `main` ya escribía el mismo error entero por `console.error`, que usa `inspect`. Buscados el token de sesión, las contraseñas, el token del cuerpo y `AUTH_SECRET`: 0 apariciones en todas las consolas, de `main` y de aquí. Los errores que llegan son `SqliteError`/`TypeError`, sin parámetros SQL.
- **Rutas OIDC:** la consola, normalizando fecha y posiciones de la pila, es idéntica a la de `main` en las 6 combinaciones. Las únicas respuestas distintas son las de `oidc/login` (parámetros aleatorios de la redirección).
- **Mutaciones (T18 y las extra):** las 12 repetidas; los recuentos del informe son correctos.

**Solo leído:** la exención de CORS en `OPTIONS` (`*`); los `console` directos de `factory.mjs`; que un `APIError` 500 con `table` en su mensaje ahora se escribe entero (antes, solo el mensaje). **No comprobado:** navegador, proxy real, HTTPS, Docker.

## Hallazgos

1. `apps/api/test/rate-limit.test.ts:113` — `applies the limit of a route whatever the spelling: the sale report` genera 10 PDF en un test con el timeout por defecto de 5 s. Solo tarda 0,9 s, pero dentro de `pnpm harness --full` (28 núcleos) falla con `Test timed out in 5000ms`. De 7 ejecuciones completas: 3 en rojo por este test (5.071, 5.490 y 5.057 ms), 1 en rojo por otro ajeno (ver avisos) y 3 en verde. En una CI con menos núcleos irá peor. Incumple R12 y C6, y bloquearía los PR siguientes.

## Avisos para el humano (no bloquean)

- **`apps/api/src/plugins/auth.ts:29-32`, comentario de `OIDC_RATE_LIMIT`:** esta feature lo vuelve falso («the global `allowList`, which looks at the URL as written»). Conviene corregirlo antes del merge, en esta misma vuelta: es la explicación de un límite de seguridad y quien la lea creerá que el global sigue siendo esquivable. Basta el comentario; el valor (`allowList: []`) ya es redundante pero inocuo y no debe tocarse. El fichero no está en la tabla de `design.md`, así que hay que añadirlo o autorizarlo.
- **HEAD y GET tienen contadores de 10/min separados** en las rutas con límite propio: alternándolos pasan 20 de 30. Fastify registra el HEAD como ruta aparte; ya es así en `main` por cómo se registran. Un HEAD al informe público también genera el PDF. Candidato a feature.
- **R1 leído al pie de la letra:** las rutas con límite propio no descuentan del global de 300; su límite lo sustituye (`@fastify/rate-limit`). Es lo de siempre y R2 las cubre, pero el texto de R1 no lo exceptúa.
- **Caracteres invisibles literales en los tests:** `logging.test.ts:283-285,301,316` y `auth-console.test.ts:225` (U+2028, U+2029, U+202E, U+200D). Un editor o un formateador puede sustituirlos, y U+202E desordena la línea en pantalla. Mejor `' '`.
- `apps/web/src/features/settings/settings-page.test.tsx` › `saves the reminder hour` dio un timeout en 1 de 7 ejecuciones. Esta feature no lo toca.
- **Desliz del reviewer:** en un comando creé y borré al momento un fichero vacío `apps/api/node_modules/.x` (ignorado por git), contra la regla de no escribir en `apps/`. `git status` no cambia.

## Cambios requeridos

1. Estabilizar el test del hallazgo 1 sin perder lo que comprueba. Comprobado en una copia: con el PDF de un vehículo inexistente (id UUID, 404 en vez de 200) el límite cuenta igual, tarda 0,1 s y sigue fallando con `isApiRequest` en la `allowList`. Vale también un timeout explícito amplio. Después, repetir `pnpm harness --full` al menos 5 veces y anotarlo en `progress/impl_api-request-hardening.md`.

---

# Revisión 2

**Veredicto:** APPROVED

Revisada la diferencia con lo que leí en la revisión 1, con una copia de aquel estado. Lo demás de la revisión 1 sigue valiendo.

## Cambios comprobados

1. **Hallazgo 1, resuelto.** El informe de venta usa un UUID inexistente. R2 no pierde nada: exige que se aplique el límite de la ruta con cualquier grafía, y `x-ratelimit-limit: 10` en cada respuesta demuestra que responde esa ruta y no el 404 general ni el límite de 300. Que el informe real responda 200 con PDF y se limite lo cubre `reports.test.ts` › `rate limits the report`, que no cambia.
2. **Comentario de `OIDC_RATE_LIMIT`:** exacto y solo texto. `{ max: 20, timeWindow: '1 minute', allowList: [] }` no cambia, y `[]` hace lo que dice: ninguna exención añadida a la `allowList` global afecta a este límite. En la tabla de `design.md`.
3. **Escapes:** mismos valores. Ningún U+2028, U+2029, U+202E ni U+200D literal en `logging.test.ts` ni `auth-console.test.ts`.
4. **`src/`:** la única diferencia con lo revisado es ese comentario (`diff -r`). Por eso no he repetido las sondas de socket y consola. En `test/`, solo lo de 1 y 3; `apps/web/src`, idéntico a `main` (`diff -r`).

**Mutaciones, repetidas sobre el código actual:** control 204 de 204; las 12 dan los mismos recuentos que en la revisión 1. Con `isApiRequest` en la `allowList` fallan T2, T3 y los dos casos de T4.

## Inestabilidad del harness

Ejecutado, no supuesto. `main` es una copia propia con sus mismas dependencias.

| Carga | `main` | Rama |
|---|---|---|
| Normal, alternando 10 y 10 | 10 de 10 (solo tests de API y web en paralelo) | **10 de 10** (`pnpm harness --full`) |
| Con 14 procesos ocupando CPU, 5 y 5 (tests de API y web) | 3 de 5 con fallos | 4 de 5 con fallos |
| `saves the reminder hour` con esa carga | falla 2 de 5 (5.304 y 5.084 ms) | falla 3 de 5 (6.025, 5.476 y 5.139 ms) |

- **El test es ajeno:** falla también en `main` por timeout, y ya con carga normal dura allí entre 2,2 y 4,6 s, con un límite de 5 s. Lo que falla con carga cambia de una ejecución a otra y es siempre anterior a esta feature: tests de web y `reports.test.ts` › `rate limits the report`, que genera PDF (falla en `main` y en la rama).
- **¿Lo empeora esta feature?** La suite de la API cuesta lo mismo: 215 y 207 s de CPU en `main`, 209 s en la rama. La diferencia de fallos (3 y 2 de 5) no basta para afirmar ni descartar un efecto pequeño.
- **Ningún test añadido o modificado por esta feature ha fallado** en las 15 ejecuciones de la rama, incluidas las cargadas.

**Valoración de R12 y C6:** [x]. El rojo de la revisión 1 lo causaba un test de la feature y la deuda era suya. Ahora el harness termina en verde (10 de 10 míos; 9 de 10 del implementer) y el fallo que queda existe en `main`, no toca código del diff y depende de la carga. No es determinista, y conviene arreglarlo aparte, pero no es un defecto de esta feature.

## Resultado

- R1..R12: [x]. T1..T19: [x]. C1–C7: [x].
- `pnpm test:e2e`: 10 de 10. `pnpm harness`: verde.
- Sin cambios requeridos.

## Avisos para el humano (no bloquean)

- **Deuda de tests, candidata a feature:** muchos tests de web que montan la app entera y `reports.test.ts` › `rate limits the report` quedan cerca de los 5 s con la máquina cargada. La CI puede dar rojos sin relación con el PR.
- Siguen en pie los de la revisión 1 sobre HEAD/GET con contadores separados y el texto literal de R1. Los del comentario y los caracteres invisibles están resueltos.
