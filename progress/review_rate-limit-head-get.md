# Review — #103 rate-limit-head-get

**Veredicto:** APPROVED

## Trazabilidad requirements ↔ tests
- R1: [x] `apps/api/test/rate-limit.test.ts` › `counts HEAD and GET in one budget on the routes with their own limit: %s`: por socket, 10 HEAD alternando `/api` y `/%61pi` con 405, `allow: GET` y `application/problem+json`. `reports.test.ts` › `does not render the pdf on HEAD: %s` repite lo mismo con recursos reales. `requires a session on HEAD` comprueba el 401 sin sesión.
- R2: [x] `apps/api/test/reports.test.ts` › `does not render the pdf on HEAD: %s`: `generateSaleReportPdf` no se llama tras el HEAD y se llama una vez en el GET posterior. `requires a session on HEAD` también comprueba que no hay llamada.
- R3: [x] `rate-limit.test.ts` › `counts HEAD and GET…`: el HEAD lleva `x-ratelimit-limit: 300`. `reports.test.ts` › `does not render…`: el GET que sigue al HEAD tiene `x-ratelimit-remaining: 9`.
- R4: [x] `rate-limit.test.ts` › `counts HEAD and GET…`: `x-ratelimit-remaining` baja de 9 a 0 con HEAD intercalados y grafías alternas, y el undécimo GET recibe 429. `applies the limit of a route whatever the spelling` sigue sin editar.
- R5: [x] `reports.test.ts` › `does not render…`: el GET devuelve 200 `application/pdf` con cuerpo `%PDF-`, `content-disposition` `inline`/`attachment`, `cache-control: private, no-store`, `nosniff` y `x-robots-tag` (`noindex` solo en el público). Los tests existentes de `reports.test.ts` y `report-shares.test.ts` pasan sin editar: el diff de los ficheros de test solo añade líneas.
- R6: [x] `rate-limit.test.ts` › `describe('rate limit')`: los tests existentes, incluido el HEAD de `counts every spelling that reaches an endpoint`, pasan sin editar.
- R7: [x] `rate-limit.test.ts` › `describe('OIDC rate limit')`, con `counts every method together`, pasa sin editar. El diff no toca `app.ts`, `auth.ts` ni `plugins/auth.ts`.
- R8: [x] `apps/api/test/route-limits.test.ts` › `registers no automatic HEAD on the routes with their own limit`. No es vacuo: con `arrayContaining` exige que las dos rutas de PDF estén entre los GET con límite propio capturados. Lo he confirmado con una mutación propia en una copia (`scratchpad/review-rlhg-f9qyoX`): con `config.rateLimit` en el `app.head` del informe público, el test falla con `expected [ '/api/public/reports/:token' ] to deeply equal []`. El `vi.mock('fastify')` no afecta a otros ficheros, porque vitest aísla cada fichero por defecto (`vitest.config.ts` no cambia `isolate`). `app.ts` usa `import Fastify from 'fastify'` y el mock cubre el `default`.
- R9: [x] He ejecutado `pnpm harness --full` y está en verde: api 57 ficheros / 862 tests, web 1012 tests, shared, db y e2e en verde.

## Tasks
- T1–T12: [x]

## Checkpoints
- C1: [x] Arnés en verde, una sola feature activa (#103) y rama `feat/rate-limit-head-get`.
- C2: [x] Están los tres ficheros del spec, en EARS con su tabla de acceptance. Todas las tasks están `[x]` y cada R tiene su test, abierto y leído.
- C3: [x] El diff toca solo `errors.ts`, `http.ts`, los dos `routes.ts`, tres ficheros de test, `CHANGELOG.md`, `progress/` y `tasks.md`, como prevé `design.md`.
- C4: [x] El error es un `AppError` (`MethodNotAllowedError`, 405) y el handler compartido está en `lib/http.ts`. No hay cambios de BD, web ni shared.
- C5: [x] Sin `any`, sin `@ts-ignore` y sin código de depuración.
- C6: [x] `pnpm harness --full` en verde. Los tests usan SQLite en memoria y el único mock es el de `generateSaleReportPdf`, que ya existía. La feature no tiene UI.
- C7: [x] `impl_rate-limit-head-get.md` está completo y `current.md` está al día. `PLAN.md` no necesita cambios.

## Hallazgos
Ninguno bloqueante.

## Desviaciones declaradas (revisadas)
- T4 hace 22 peticiones por caso, no 42: la cifra de la task estaba mal; lo que describe la task son 22, y es lo que se ha implementado. Correcto.
- T6 usa `app.inject`: la task no pedía socket y el 401 no depende de la grafía. Correcto.
- En T12 el envoltorio tipa las opciones con `FastifyServerOptions` y lo convierte con `as typeof original.default`. Es razonable por las sobrecargas de `fastify` y no hay `any`.

## Avisos para el humano (no bloquean)
- Según la mutación (b) del implementer, si se quita `exposeHeadRoute: false` y se deja el `app.head`, Fastify ya falla al registrar con `Method 'HEAD' already declared`. Es una protección extra que no depende del test.
- En `rate-limit.test.ts`, el `?? ''` de `spellings[i % spellings.length] ?? ''` solo está para el tipado (`noUncheckedIndexedAccess`). No afecta a la prueba.

## Cambios requeridos
Ninguno.
