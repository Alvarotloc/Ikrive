# Exploración: api-tokens-api — guardas de rutas, rate limit y tests

> Informe de un agente Explore (solo lectura).

## 1. Grupos de rutas y guarda de admin
- Todo se conecta en `apps/api/src/app.ts` (`buildApp`): errors (101), helmet (102), CORS (109), rate limit global (113-117), multipart (118); `authPlugin` (143); plugin encapsulado `prefix: '/api'` (267-302) con todos los módulos.
- `apps/api/src/plugins/auth.ts`: `request.user` (10-20); `authenticate` (56-60) → `getSession`, 401 si no hay; `requireAdmin` (62-65) → 403 si no es admin; `currentUser` (23-26); puente `/api/auth/*` (70-102) en la raíz, fuera del prefijo `/api`, con límites OIDC por ruta (67, 76-80).
- **Choque con bearer:** Better Auth ya usa `bearer()` (`apps/api/src/auth.ts:99-100`); los clientes nativos mandan `Authorization: Bearer <token de sesión>`. Un token personal en `Authorization: Bearer` chocaría: usar un prefijo reconocible o una cabecera aparte y comprobarlo antes/junto a `getSession` en `authenticate`.
- Cuenta y contraseña viven todas en Better Auth bajo `/api/auth/*`: `/change-password`, `/update-user`, `/change-email`, `/delete-user`, `/list-sessions`, `/revoke-session(s)`, `/list-accounts`, `/sign-out`, `/oidc/link`. No hay módulo Fastify de cuenta. `apps/api/test/disabled-paths.test.ts:199-211` ya prueba `/change-password`. Sitio más sencillo para prohibir tokens: el puente, rechazando peticiones con token a todo `/api/auth/*` según `url.pathname` parseado (74).
- Admin (403 con token): `modules/admin/routes.ts:20` (`preHandler: requireAdmin`, `POST /admin/jobs/:name/run`); `modules/admin-users/routes.ts:14` (`preValidation: requireAdmin`, `/admin/users` GET/PUT/POST×2/DELETE, 16-40). Registradas en `app.ts:298-299`.
- Datos del usuario (`preHandler: authenticate` salvo inline): `me` (`me/routes.ts:6-8`), `settings` (`settings/routes.ts:10`), `calendarFeedSettingsRoutes` (`calendar/routes.ts:16`), `vehicles` (`vehicles/routes.ts:22`; odómetro `GET`/`POST /vehicles/:id/odometer` 78-95, `DELETE .../odometer/:readingId` 97), maintenance, fuel-logs, expenses, documents, schedules, attachments, stats, reports, report-shares, notifications, notification-channels, csv-import; `data-export` `GET /me/export` (inline 11); `data-import` (inline 20); `client-config` (inline 11).
- Públicas: `health`, `auth-config`, `publicReportRoutes` (`report-shares/routes.ts:57+`), feed de calendario (`calendar/routes.ts:41+`).
- Precedente de tokens: `apps/api/src/lib/tokens.ts` (selector 8 bytes + verifier 32 bytes, 80 hex; solo se guarda SHA-256 del verifier; comparación en tiempo constante). Lo usan feeds de calendario y report shares.
- Diseño posible: decorador `requireSession` (solo sesión) para la gestión de tokens; regla 403 en `requireAdmin` y en el puente `/api/auth/*`.

## 2. Rate limit
- Global (`app.ts:113-117`): `max: 300, timeWindow: '1 minute', allowList: (r) => !isApiRoute(r)`. `isApiRoute` (`lib/http.ts:27`) mira la ruta casada (`routeOptions.url`), no la URL cruda. Sin `keyGenerator` → `request.ip` (con `trustProxy: true`, `app.ts:95`). No configurable. Tras CORS.
- Por ruta: `max: 10/min` con `exposeHeadRoute: false` en `GET /vehicles/:id/report.pdf` (`reports/routes.ts:15-17`) y en el informe público (`report-shares/routes.ts:66`); `headNotAllowed` (`lib/http.ts:33`). Spec `specs/rate-limit-head-get`. `apps/api/test/route-limits.test.ts` comprueba `exposeHeadRoute: false`.
- OIDC: 20/min por IP y endpoint (`plugins/auth.ts:32, 67, 76-80`).
- `rate-limit-api-only` (`feature_list.json:346`) sin carpeta de spec; test `apps/api/test/rate-limit.test.ts`.
- **Efecto en tokens:** el tráfico con token a `/api/*` ya comparte el cubo de 300/min por IP. Para limitar por token haría falta un `keyGenerator` (que corre en `onRequest`, antes de `authenticate`, así que debe parsear la cabecera); los intentos con tokens inválidos deberían seguir contando por IP.

## 3. Convenciones de tests
- `apps/api/test/helpers.ts`: `createTestApp(env?, { fetch?, logStream? })` (18-35) con `DATA_DIR` temporal, `:memory:` + migraciones; `signUp(app, email, name)` (43-52) → `{ response, cookie }`, el primero es admin; `listenRaw(app)` (89); `TEST_BASE_URL`; `createTestDispatcher`. `test/setup.ts` baja el coste de scrypt. `app.inject`.
- Patrones locales: `admin-users.test.ts:30-40` (`expectProblem`, `createAccount`); `mobile-auth.test.ts:45` (`bearer(token)`, `signInWithToken`; 161 rutas con bearer; 205-208 cabeceras malformadas); logs con `logStream` (report-shares T10).
- Formato de spec: `docs/sdd.md:55-125`; ejemplos `specs/report-shares-api/` (requirements R1-R21, design, tasks T1-T11) y `specs/mobile-auth-api/` (T1-T22).
- Precedentes más cercanos: `specs/mobile-auth-api/`, `specs/report-shares-api/`, `specs/rate-limit-head-get/`. `specs/oidc-link-app-api/` no se abrió.
