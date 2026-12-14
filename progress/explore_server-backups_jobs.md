# Exploración — server-backups: jobs, admin-run-jobs, notificaciones y configuración

> Informe de un agente Explore (solo lectura), guardado por el leader.

La feature está en `feature_list.json:1915-1940` (id 115, `pending`). Pide `BACKUP_CRON`, copia coherente en `/data/backups`, retención, aviso a los admins si falla y que el backup se pueda lanzar desde admin-run-jobs.

## 1. Jobs con croner
- **Dónde están:** `apps/api/src/jobs/reminders.job.ts` y `apps/api/src/jobs/odometer-nudge.job.ts`. Cada job tiene dos partes:
  - **Función pura** `runX({ db, dispatcher, now? })`. Devuelve `{evaluated, created, failed}` (`reminders.job.ts:48-110`).
  - **Planificador** `startXJob({ enabled, run, logger }): Cron | null` (`reminders.job.ts:112-127`):
    ```ts
    if (!enabled) return null;
    return new Cron(REMINDERS_CRON, { protect: true, catch: (error) => logger.error(error) }, async () => { await run(); });
    ```
- **Horario:** está fijado en constantes, `REMINDERS_CRON = '0 * * * *'` (`reminders.job.ts:22`) y `ODOMETER_NUDGE_CRON` (`odometer-nudge.job.ts:16`). Hoy ningún cron se lee del entorno; solo el booleano `REMINDERS_ENABLED` los activa.
- **Solapamiento:** se evita con `protect: true`. El callback espera a `run()`, así que una ejecución se salta mientras la anterior sigue en curso. Los errores van a `catch` y se registran con `logger.error`; el proceso no cae.
- **Arranque y parada:** en `apps/api/src/server.ts`:
  - 13-20: import dinámico de los jobs.
  - 29: `createNotificationDispatcher(...)`.
  - 30-39: `startRemindersJob({ enabled: config.REMINDERS_ENABLED, run: async () => app.log.info(await runReminders({db, dispatcher}), '...'), logger: app.log })`.
  - 41-49: con SIGINT/SIGTERM se llama a `remindersJob?.stop()` y `odometerNudgeJob?.stop()`.
- **Tests:** `apps/api/test/reminders.test.ts:174-213` (y su equivalente en `odometer-nudge.test.ts`):
  - comprueban `job.getPattern()`, `isRunning()` y `await job.trigger()`, y que `run` se llama una vez;
  - con un `run` que lanza un error, verifican que llega a `logger.error`;
  - con `enabled: false` el resultado es `null`;
  - siempre terminan con `job?.stop()` en un `finally`.

## 2. admin-run-jobs (feature #18, `feature_list.json:308-323`)
- **Lista de jobs permitidos:** `packages/shared/src/schemas/admin.ts:4-18`.
  - `export const JOB_NAMES = ['reminders', 'odometer-nudge'] as const;`
  - `jobRunSummarySchema = { job: z.enum(JOB_NAMES), evaluated, created, failed }`.
- **Registro:** `apps/api/src/jobs/registry.ts`. Es el único sitio que asocia cada nombre a su función: `const JOBS: Record<JobName, (deps: JobDeps) => Promise<Omit<JobRunSummary,'job'>>>` (líneas 13-16). `JobDeps = { db, dispatcher, now? }`. Además define `isJobName()` y `runJob(name, deps)`.
- **Ruta:** `apps/api/src/modules/admin/routes.ts:13-31`.
  - `POST /api/admin/jobs/:name/run`, con `preHandler` `app.requireAdmin` (definido en `plugins/auth.ts:64`).
  - Devuelve 404 si el nombre no existe.
  - Ignora `REMINDERS_ENABLED`.
  - El `dispatcher` se comparte desde `app.ts:226-227`.
- **CLI:** `apps/api/src/job.ts` → `src/jobs/cli.ts` (`job <name>`). Aplica las migraciones, crea el dispatcher, ejecuta el job, imprime el JSON y devuelve el exit code (1 si el uso es incorrecto).
- **Tests:**
  - `apps/api/test/admin-jobs.test.ts:83-180`: ejecuta cada job, envíos fallidos, 404, 401, 403 y que funciona con el planificador desactivado.
  - `apps/api/test/job-cli.test.ts`.
- **UI web e i18n:** no hay. No existe pantalla ni texto i18n para lanzar jobs en `apps/web/src`. Solo se lanzan por API y CLI, documentados en `docs/self-hosting.md:219-223` («Lanzar los jobs a mano»).
- **Qué haría falta para añadir `backup`:**
  1. Añadir `'backup'` a `JOB_NAMES` y la entrada en `JOBS` del registro. TypeScript obliga a hacerlo porque es un `Record<JobName, …>`.
  2. Adaptar el resumen. El schema exige `evaluated/created/failed`, que encaja mal con un backup: habría que reutilizar esos campos con otro sentido o convertir `jobRunSummarySchema` en una unión discriminada por `job`.
  3. Añadir tests en `admin-jobs.test.ts` y `job-cli.test.ts`, y actualizar la documentación.
  4. Decidir cómo se comporta el lanzamiento manual cuando no hay `BACKUP_CRON`. Los jobs actuales se pueden lanzar aunque el planificador esté desactivado.

## 3. Notificaciones
- **Kinds:** `packages/shared/src/enums.ts:70-77`, `NOTIFICATION_TYPES = ['schedule_due_soon','schedule_overdue','odometer_nudge','document_expiring','document_expired']`. Los canales son `NOTIFICATION_CHANNEL_TYPES = ['ntfy','gotify','apprise','webhook']` (línea 67).
- **Tabla:** `packages/db/src/schema/notifications.ts`.
  - Columnas: `userId` (obligatorio), `vehicleId` (nullable, comentado «for future kinds without a vehicle»), `type: text({ enum: NOTIFICATION_TYPES })`, `title`, `body`, `link` (ruta de la SPA), `dedupeKey` (con `uniqueIndex`), `readAt` y `createdAt`.
- **Deduplicación:** `apps/api/src/modules/notifications/repository.ts:48-57`, `createMany(rows)` hace `.onConflictDoNothing({ target: notifications.dedupeKey }).returning()` y devuelve solo las filas nuevas. Las claves salen de `packages/shared/src/domain/reminders.ts`: `reminderDedupeKey` (32-38, `schedule:<id>:<status>:...`) y `odometerNudgeDedupeKey` (66, `odometer_nudge:<userId>:<isoWeek>`).
- **Envío por canales:** `apps/api/src/modules/notification-channels/dispatcher.ts`.
  - `dispatch(rows)` agrupa por `userId`, carga los canales activos de esos usuarios (`listEnabledByUsers`), traduce cada mensaje según el locale del usuario, guarda `lastError` por canal y nunca rechaza. Devuelve `{sent, failed}`.
  - Patrón de uso (`reminders.job.ts:106-109`): primero `notifications.createMany(rows)`, después `dispatcher.dispatch(created)`.
  - Los emisores concretos están en `notification-channels/channels.ts`.
- **Avisos a administradores:** no existe ninguno; todas las notificaciones van al dueño del vehículo. Lo más cercano es `admin-users/repository.ts:31-38` (`countActiveAdmins`, que filtra con `eq(user.role,'admin')` y `activeUserFilter = isNull(user.disabledAt)` de `db/filters.ts:8`). Habría que añadir un `listActiveAdmins` que devuelva sus ids y crear una fila por admin con `vehicleId: null`.
- **Textos i18n:** hay que tocar dos sitios cuando se añade un kind.
  - **Servidor:** `notification-channels/messages.ts:12-33`, `TEXTS: Record<Locale, { types: Record<NotificationType,string>, test }>`. Por ejemplo, `es.schedule_due_soon: 'Mantenimiento próximo'` y `en: 'Maintenance due soon'`. Un kind sin traducir no compila. El título del mensaje se forma como `«<label>: <row.title>»`.
  - **Web:** `apps/web/src/i18n/locales/{es,en}.json`, en `notifications.types.*` (es.json:588-594), que usa `notification-bell.tsx:110` con `t(\`notifications.types.${type}\`)`.
- **Modo local de la web:** `apps/web/src/lib/data-source/local/notifications.ts` replica los jobs en el navegador. Un kind solo de servidor no necesita réplica ahí, pero hay que comprobar que los switches o tests no exijan cubrir todos los kinds.
- **Migración:** la columna `type` es un enum de Drizzle sobre `text`. Habría que generar una migración por si el enum produce un CHECK; no lo he verificado.

## 4. Configuración por entorno
- **Archivo:** `apps/api/src/config.ts`.
  - Schema Zod en `envObjectSchema` (40-73), con `transform` para validaciones cruzadas (104-116).
  - `loadConfig(env = process.env)` (120-126) lanza `Invalid configuration:\n${z.prettifyError(...)}`.
  - `ENV_VARIABLES = Object.keys(envObjectSchema.shape)` (76).
- **Ejemplos de variables:**
  - `REMINDERS_ENABLED: booleanString.default(true)` (49), con `booleanString` = enum `'true'|'false'|'1'|'0'` (3-5).
  - `MAX_UPLOAD_MB: z.coerce.number().int().positive().default(20)` (50).
  - `optionalText` (11-15): un valor vacío cuenta como `undefined`, útil para un `BACKUP_CRON` opcional.
  - Las variables agrupadas de OIDC se validan con `ctx.addIssue` en `parseOidc` (81-102), un buen modelo para validar un cron.
- **Variables cron:** hoy no hay ninguna. Para validar `BACKUP_CRON` se podría hacer un `refine` que intente `new Cron(value, { paused: true })` y capture el error.
- **Documentación obligatoria:** `apps/api/test/config-docs.test.ts` falla si alguna clave de `ENV_VARIABLES` no tiene fila `| \`KEY\` |` en `docs/self-hosting.md` (tabla hacia la línea 66). Los tests del parseo de booleanos están en `reminders.test.ts:~168` y en `apps/api/test/config.test.ts`.
