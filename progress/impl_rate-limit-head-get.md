# Implementación — rate-limit-head-get (#103)

## Cambios por archivo

- `apps/api/src/lib/errors.ts`: `MethodNotAllowedError` (405, `'Method Not Allowed'`).
- `apps/api/src/lib/http.ts`: `headNotAllowed(_request, reply): never`, que pone `allow: GET` y lanza `MethodNotAllowedError('Use GET to download the report')`.
- `apps/api/src/modules/report-shares/routes.ts`: `exposeHeadRoute: false` en `GET /public/reports/:token` y `app.head('/public/reports/:token', headNotAllowed)` sin `config.rateLimit`. El HEAD recibe `cache-control: private, no-store` del hook `onSend` del plugin.
- `apps/api/src/modules/reports/routes.ts`: lo mismo para `/vehicles/:id/report.pdf`. El `preHandler` `authenticate` del plugin se aplica también al HEAD, así que sin sesión responde 401.
- `apps/api/test/rate-limit.test.ts`: `counts HEAD and GET in one budget on the routes with their own limit: %s` (T4).
- `apps/api/test/reports.test.ts`: `does not render the pdf on HEAD: %s` (T5) y `requires a session on HEAD` (T6); importa `listenRaw`.
- `apps/api/test/route-limits.test.ts` (nuevo): `registers no automatic HEAD on the routes with their own limit` (T12). `vi.mock('fastify')` envuelve la fábrica real (`default` y `fastify`) y añade al root un hook `onRoute`.
- `CHANGELOG.md`: `[Unreleased]` › `### Fixed` (T10).
- `specs/rate-limit-head-get/tasks.md`: T1–T12 marcadas. `progress/current.md`: bitácora.
- Sin cambios en `app.ts`, `auth.ts`, `plugins/auth.ts`, la BD, `packages/shared` ni la web (`git diff --stat` lo confirma).

## Trazabilidad

| R | Test |
|---|---|
| R1 | `apps/api/test/rate-limit.test.ts` › `counts HEAD and GET in one budget on the routes with their own limit: %s` (405, `allow: GET`, problem+json, grafías `/api` y `/%61pi`); `apps/api/test/reports.test.ts` › `does not render the pdf on HEAD: %s`; `requires a session on HEAD` (401 en el informe de venta) |
| R2 | `reports.test.ts` › `does not render the pdf on HEAD: %s` (`generateSaleReportPdf` sin llamar tras el HEAD); `requires a session on HEAD` |
| R3 | `rate-limit.test.ts` › `counts HEAD and GET in one budget…` (HEAD con `x-ratelimit-limit: 300`); `reports.test.ts` › `does not render the pdf on HEAD: %s` (GET tras HEAD con `x-ratelimit-remaining: 9`) |
| R4 | `rate-limit.test.ts` › `counts HEAD and GET in one budget…` (10 rondas HEAD+GET y el undécimo GET → 429); `applies the limit of a route whatever the spelling: %s` (sin editar) |
| R5 | `reports.test.ts` › `does not render the pdf on HEAD: %s` (GET 200 PDF y sus cabeceras), `serves the sale report as a pdf`, `rate limits the report`; `report-shares.test.ts` › `serves the report without a session`, `sends no-store on public report 404s`, `rate limits the public report` (todos sin editar) |
| R6 | `rate-limit.test.ts` › `describe('rate limit')`: `still limits /api routes…`, `counts every spelling that reaches an endpoint` (con HEAD), `answers 429 past the maximum whatever the spelling` (sin editar) |
| R7 | `rate-limit.test.ts` › `describe('OIDC rate limit')`, con `counts every method together: %s` y `keeps the Better Auth limit on other auth routes: %s` (sin editar) |
| R8 | `apps/api/test/route-limits.test.ts` › `registers no automatic HEAD on the routes with their own limit` |
| R9 | `pnpm harness --full` (abajo) |

## Mutaciones (T9)

Hechas en una copia (`rsync` sin `.git`) en el directorio nuevo `/tmp/claude-1000/-home-alvaro-dev-personal-ikrive/5379ead3-7941-4e54-a3ee-e4eeb36b5214/scratchpad/rate-limit-head-get-2G3lEG/repo`, con `./node_modules/.bin/vitest` (en la copia, `pnpm exec` intenta un `pnpm install` y aborta sin TTY; no cambió nada). No se ha revertido ni restaurado nada en el árbol de trabajo.

| Mutación | Tests que fallan |
|---|---|
| (a) Sin `exposeHeadRoute: false` ni `app.head` en las dos rutas | T4 (los dos casos), T5 (los dos casos), T12 (`expected [ '/api/vehicles/:id/report.pdf', '/api/public/reports/:token' ] to deeply equal []`) |
| (b) Sin `exposeHeadRoute: false` solo en el informe de venta, conservando su `app.head` | T12 y T4, y en realidad **cualquier test que construya la app**: Fastify falla al registrar con `FastifyError: Method 'HEAD' already declared for route '/api/vehicles/:id/report.pdf'` (el HEAD automático se crea al registrar el GET y choca con el explícito). Es una red de seguridad más fuerte de lo que esperaba el spec |
| (c) `config.rateLimit` de 10/min en el `app.head` del informe de venta | T12 (`expected [ '/api/vehicles/:id/report.pdf' ] to deeply equal []`) y T4 del informe de venta (`HEAD #0: expected '10' to be '300'`) |

## `pnpm harness --full`

```
[OK]    109 features: 104 done, 4 pending, 0 spec_ready, 0 blocked
[OK]    Feature activa: #103 rate-limit-head-get (in_progress)
[OK]    Rama actual: feat/rate-limit-head-get
[OK]    pnpm lint
[OK]    pnpm typecheck
e2e: 6 passed · packages/shared: 350 passed · packages/db: 3 passed
apps/api: 57 files, 862 passed · apps/web: 129 files, 1012 passed
[OK]    pnpm test
[OK]    Arnés en verde.
```

## Desviaciones y notas

- T4: el spec dice «42 peticiones por caso», pero lo que describe (10 rondas de HEAD + GET y después un GET y un HEAD) son 22. Se ha implementado lo descrito. En cada ronda el HEAD y el GET usan grafías alternas (`/api` y `/%61pi`), así que el cupo único se comprueba también entre grafías.
- T6 usa `app.inject` (la task no pedía socket): el 401 no depende de cómo se escriba el destino.
- T12: el envoltorio de la fábrica tipa sus opciones como `FastifyServerOptions` y no como `Parameters<typeof fastify>`, porque con las sobrecargas de `fastify` esto último sale `never` y no compila. El test no hace peticiones. La comprobación de que no pasa en vacío exige que las dos rutas de PDF estén entre los GET capturados.
- No se han lanzado cargas ni servidores. La única carga ha sido `pnpm harness --full` (dos pasadas: la primera falló en typecheck por el tipo anterior) y las suites afectadas en la copia.
