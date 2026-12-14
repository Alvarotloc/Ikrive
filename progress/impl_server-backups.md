# Implementación — server-backups (#115)

## Cambios por archivo

**packages/shared**
- `src/schemas/admin.ts`: `JOB_NAMES` incluye `backup`; `notificationJobSummarySchema` (forma anterior, `job: 'reminders' | 'odometer-nudge'`), `backupJobSummarySchema` (`{ job: 'backup', file, sizeBytes, attachments, deleted }`) y `jobRunSummarySchema = z.discriminatedUnion('job', …)`.
- `src/enums.ts`: `'backup_failed'` en `NOTIFICATION_TYPES`. `pnpm db:generate` → «No schema changes, nothing to migrate» (sin migración nueva).

**apps/api**
- `src/config.ts`: `BACKUP_CRON` (`optionalText` + `refine` que prueba `new Cron(value, { paused: true })`; mensaje «BACKUP_CRON must be a valid cron pattern») y `BACKUP_RETENTION` (`z.coerce.number().int().min(1).default(7)`).
- `src/lib/backup.ts` (nuevo): `BackupSettings`, `BackupResult`, `BACKUP_FILE_PATTERN`, `BACKUP_TEMP_PATTERN`, `BackupInProgressError` (subclase de `ConflictError`), `backupFileName(now)` y `createBackup`. Flujo de design › Flujo: candado del proceso tomado de forma síncrona y soltado en `finally`; `mkdir backups/`; borrado de temporales previos; `sqlite.backup(.ikrive-<stamp>.db.tmp)`; zip yazl a `.partial` (`ikrive.db` comprimida, `uploads/**` sin comprimir, con `addReadStreamLazy` y un descriptor abierto a la vez); `rename`; borrado del `.tmp`; retención. Si falla algo, borra `.tmp` y `.partial` (`Promise.allSettled`, para relanzar siempre el error original) y no aplica la retención.
- `src/jobs/backup.job.ts` (nuevo): `backupFailedDedupeKey`, `runBackup` (si falla, notifica a los admins activos con `createMany` + `dispatcher.dispatch` y relanza; con `BackupInProgressError` relanza sin notificar) y `startBackupJob` (`null` sin patrón; `Cron(pattern, { protect: true, catch })` con `warn('backup skipped: another backup is running')` para el salto y `error` para lo demás).
- `src/modules/admin-users/repository.ts`: `listActiveAdminIds()` (mismo filtro que `countActiveAdmins`).
- `src/jobs/registry.ts`: `JobDeps.backup`; `JOBS` tipado por job (`JobRunSummary & { job: N }`), cada entrada devuelve su variante del resumen; `runJob` ya no hace el spread genérico.
- `src/app.ts`: `backupSettings(config)` exportada junto a `databasePath`; se pasa a `adminRoutes`.
- `src/modules/admin/routes.ts`: recibe `backup` y lo pasa a `runJob`.
- `src/jobs/cli.ts`: pasa `backupSettings(config)` (el uso sale de `JOB_NAMES`: `job <reminders|odometer-nudge|backup>`).
- `src/server.ts`: `startBackupJob({ pattern: config.BACKUP_CRON, run, logger })` con `'backup job finished'` y `backupJob?.stop()` en SIGINT/SIGTERM.
- `src/modules/notification-channels/messages.ts`: «Copia de seguridad fallida» / «Backup failed».

**apps/web**
- `src/i18n/locales/{es,en}.json`: `notifications.types.backup_failed`.

**Docs**
- `docs/self-hosting.md`: filas `BACKUP_CRON` y `BACKUP_RETENTION` (y `TZ` menciona el horario de `BACKUP_CRON`); «Copias de seguridad» pasa a tres formas, con «Copias automáticas» (contenido del zip, `/data/backups`, horario y `TZ`, retención, `.partial`, aviso a los admins, espacio, montar `/data/backups` en otro disco, sacarlas del servidor, guardar el `.env`) y «Restaurar una copia automática» (parar, apartar `data`, `unzip … -d data`, conservar `backups/`, `chown -R 1000:1000 data`, arrancar); «Lanzar los jobs a mano» con `backup`, su resumen, `node dist/job.js backup`, el aviso de no lanzarlo por CLI durante una copia del servidor, y las respuestas `409`/`500`.
- `CHANGELOG.md` › `[Unreleased]` › `Added`.

**Tests**
- `apps/api/test/backup.test.ts` (nuevo), `apps/api/test/admin-jobs.test.ts`, `apps/api/test/job-cli.test.ts`, `apps/api/test/config.test.ts`, `apps/api/test/config-docs.test.ts`, `apps/web/src/i18n/locales.test.ts`.

## Trazabilidad

| R | Test |
|---|---|
| R1 | `apps/api/test/config.test.ts` › backups › `accepts a valid BACKUP_CRON and treats a blank one as unset`, `rejects an invalid BACKUP_CRON naming the variable` |
| R2 | `apps/api/test/config.test.ts` › backups › `defaults BACKUP_RETENTION to 7 and rejects values below 1 or not integers` |
| R3 | `apps/api/test/backup.test.ts` › backup job scheduling › `does not schedule the backup without BACKUP_CRON` |
| R4 | `apps/api/test/backup.test.ts` › backup job scheduling › `schedules the backup with BACKUP_CRON` |
| R5 | `apps/api/test/backup.test.ts` › createBackup › `creates a backup with the database and the uploads` (+ `names the backups by UTC date with milliseconds`) |
| R6 | `apps/api/test/backup.test.ts` › createBackup › `copies the database while it is being written` |
| R7 | `apps/api/test/backup.test.ts` › createBackup › `keeps only the newest BACKUP_RETENTION backups` |
| R8 | `apps/api/test/backup.test.ts` › runBackup › `notifies the active admins when the backup fails` |
| R9 | `apps/api/test/backup.test.ts` › runBackup › `sends the failed backup notification through the admins' channels` |
| R10 | `apps/api/test/backup.test.ts` › runBackup › `leaves no files and keeps old backups when the backup fails` |
| R11 | `apps/api/test/backup.test.ts` › runBackup › `leaves no files and keeps old backups when the backup fails` |
| R12 | `apps/api/test/backup.test.ts` › runBackup › `notifies a failed backup once per admin and day` |
| R13 | `apps/api/test/backup.test.ts` › backup job scheduling › `runs the next backup normally after a failed one` |
| R14 | `apps/api/test/admin-jobs.test.ts` › `runs the backup job` |
| R15 | `apps/api/test/admin-jobs.test.ts` › `returns 401 without a session`, `returns 403 for a regular user` (con `backup` y sin carpeta `backups/`) |
| R16 | `apps/api/test/admin-jobs.test.ts` › `returns 500 when the backup fails` |
| R17 | `apps/api/test/job-cli.test.ts` › `runs the backup job against DATA_DIR` |
| R18 | `apps/web/src/i18n/locales.test.ts` › `defines a label for every notification type` (la etiqueta de la API la obliga el tipo `Record<NotificationType, …>`) |
| R19 | `apps/api/test/backup.test.ts` › restoring a backup › `restores a backup into an empty DATA_DIR` |
| R20 | `apps/api/test/config-docs.test.ts` › `documents every environment variable`, `documents the automatic backups` |
| R21 | `pnpm harness --full` (abajo) |
| R22 | `apps/api/test/admin-jobs.test.ts` › `rejects a manual backup while another one is running`; docs en `documents the automatic backups` |
| R23 | `apps/api/test/backup.test.ts` › backup job scheduling › `skips a scheduled backup while another one is running`; docs en `documents the automatic backups` |
| R24 | `apps/api/test/backup.test.ts` › createBackup › `cleans up temporaries left by an interrupted backup` |

## `pnpm harness --full`

```
[OK]    129 features: 114 done, 14 pending, 0 spec_ready, 0 blocked
[OK]    Feature activa: #115 server-backups (in_progress)
[OK]    Rama actual: feat/server-backups
[OK]    pnpm lint
[OK]    pnpm typecheck
[OK]    pnpm test
        apps/api: 58 files, 894 tests passed · apps/web: 137 files, 1062 tests passed
        packages/shared: 368 passed · packages/db: 3 passed · apps/mobile: 45 passed
[OK]    Arnés en verde.
```

Una sola pasada de la suite; ninguna prueba de carga. El test de R6 siembra ~3 MB y tarda décimas de segundo (`backup.test.ts` entero: ~1,7 s).

## Revisión visual / Docker

- Sin pantallas nuevas: solo una etiqueta nueva en la campana (cubierta por el test de locales). No se han sacado capturas.
- No cambian dependencias ni el Dockerfile (`yazl`, `croner` y `better-sqlite3` ya estaban); no se ha construido la imagen.

## Desviaciones y notas

- Ninguna desviación del diseño.
- Extra: test `names the backups by UTC date with milliseconds` (formato del nombre y `BACKUP_FILE_PATTERN`).
- `returns 500 when the backup fails` también comprueba que el admin recibe la fila `backup_failed` (R8 por el camino del endpoint).
- Si la notificación a los admins falla, `runBackup` la ignora y relanza el error original de la copia, como dice el diseño; no hay logger en `runBackup`, así que ese segundo error no se registra (el original sí, por el planificador o por el manejador de errores de Fastify).
- Caso límite: si la copia sale bien pero falla la retención (borrar una copia antigua), el zip nuevo se queda y el job cuenta como fallido (avisa a los admins). El diseño no lo distingue; me parece aceptable porque el aviso es real (la carpeta no se está podando).
