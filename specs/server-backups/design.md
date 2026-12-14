# Design — server-backups

## Decisiones a validar en Gate 1

1. **Formato: un zip por copia**, `DATA_DIR/backups/ikrive-backup-<AAAAMMDDTHHmmssSSSZ>.zip` (UTC, con milisegundos para que dos ejecuciones seguidas no choquen). Dentro: `ikrive.db` (comprimida) y `uploads/**` sin comprimir (fotos WebP y PDF ya están comprimidos; igual que el export, `compress: false`). Un solo fichero se renombra de forma atómica, se cuenta fácil para la retención y se saca del servidor con un `cp`. Se restaura con `unzip`. Alternativa: carpeta por copia (abajo).
2. **Variables:** `BACKUP_CRON` (vacía o sin definir = desactivado; expresión de croner de 5 o 6 campos, validada al arrancar) y `BACKUP_RETENTION` (entero ≥ 1, **7 por defecto**). La carpeta no es configurable: siempre `DATA_DIR/backups`; para sacarla a otro disco se monta un volumen en `/data/backups` (se documenta). El horario usa la zona del proceso (`TZ`; UTC en la imagen si no se fija).
3. **Resumen del job en admin-run-jobs:** `jobRunSummarySchema` pasa a ser una unión discriminada por `job`. `reminders` y `odometer-nudge` siguen igual (`evaluated/created/failed`); `backup` devuelve `{ job: 'backup', file, sizeBytes, attachments, deleted }` (nombre del zip, sin ruta; bytes del zip; ficheros de `uploads/` incluidos; copias borradas por la retención). Reutilizar `evaluated/created/failed` con otro sentido sería engañoso. Hoy no hay consumidor web del resumen, así que el cambio de forma solo afecta al JSON de la API y del CLI (`docs/self-hosting.md` lo documenta).
4. **Kind de notificación `backup_failed`** con `vehicleId: null`, `link: null`, `title` = mensaje del error (primeros 200 caracteres) y `body: null`. Va a cada admin activo (rol `admin` y no desactivado). Etiqueta: «Copia de seguridad fallida» / «Backup failed».
5. **Dedupe por admin y día UTC:** `backup_failed:<userId>:<AAAA-MM-DD>`. Con un cron frecuente que falla en bucle, el admin recibe un aviso al día, no uno por intento. Contrapartida: un segundo fallo distinto el mismo día no avisa (el log sí lo registra). Alternativa: clave por ejecución (un aviso por fallo).
6. **Lanzamiento manual sin `BACKUP_CRON`: se permite.** Igual que `REMINDERS_ENABLED` con los otros jobs, `BACKUP_CRON` solo controla el planificador; el endpoint y `job backup` hacen la copia y aplican `BACKUP_RETENTION`. «Sin configurarlo no se crea nada» se entiende como «nada automático». Alternativa: responder 409 si no está configurado.
7. **Fallo en el lanzamiento manual → 500** `problem+json` genérico (después de notificar a los admins). En el CLI, el error se propaga y el proceso sale con código ≠ 0 (comportamiento actual de `runJobCli` con errores inesperados).
8. **Candado dentro del proceso:** nunca corren dos copias a la vez en el mismo proceso, sean programadas o manuales. Es un indicador a nivel de módulo en `lib/backup.ts` que `createBackup` toma de forma síncrona antes del primer `await` y suelta en un `finally`. Si ya está tomado, `createBackup` lanza `BackupInProgressError` (subclase de `ConflictError`) sin tocar el disco. La ejecución programada se salta y lo registra con `logger.warn('backup skipped: another backup is running')`. `POST /api/admin/jobs/backup/run` responde 409 `problem+json`. En ninguno de los dos casos se crea una copia ni se avisa a los admins: no cuenta como fallo de copia. Además, al empezar cada copia y con el candado ya tomado, se borran de `backups/` los temporales que hayan dejado intentos anteriores (p. ej. por un proceso que se cortó): `.ikrive-*.db.tmp` e `ikrive-backup-*.zip.partial`. **Riesgo residual:** el candado no protege una ejecución por línea de órdenes (`job backup`, que es otro proceso) que coincida con una copia del servidor. Si coinciden, la limpieza de una puede borrar los temporales de la otra y hacerla fallar. La documentación recomienda no lanzar `job backup` mientras el servidor esté haciendo una copia.

## Estado actual (verificado)

- Una sola conexión better-sqlite3 en WAL (`apps/api/src/db/client.ts`), creada en `server.ts` y compartida con los jobs; el cliente nativo está en `db.$client`. La base vive en `databasePath(config)` y los ficheros en `uploadsPath(config)` (`apps/api/src/app.ts`).
- Jobs: `reminders.job.ts` / `odometer-nudge.job.ts` (función `runX` + `startXJob` con `Cron(…, { protect: true, catch })`), registro único en `jobs/registry.ts`, endpoint `POST /api/admin/jobs/:name/run` (`modules/admin/routes.ts`) y CLI `jobs/cli.ts`.
- Notificaciones: tabla `notifications` (`vehicleId` ya es nullable; la migración `0005` no tiene `CHECK` sobre `type`), `createMany` deduplica por `dedupeKey`, `dispatcher.dispatch(rows)` envía por los canales de cada `userId`. Etiquetas en `notification-channels/messages.ts` (`Record<NotificationType, …>`: no compila sin traducir) y en `apps/web/src/i18n/locales/*.json`.
- Comprobado en scratch: `db.$client.backup(path)` sobre una base WAL de ~3 MB con escrituras en la misma conexión entre pasos produce una copia con `integrity_check = ok` que incluye esas escrituras; también funciona sobre `:memory:`. `new Cron('nope', { paused: true })` lanza un error de patrón.

## Flujo de una copia

`createBackup({ sqlite, dataDir, retention, now })`:

0. Tomar el candado del proceso (síncrono). Si ya está tomado, lanzar `BackupInProgressError` sin tocar nada más.
1. `mkdir -p DATA_DIR/backups` y borrar los temporales de intentos anteriores: las entradas cuyo nombre cumple `BACKUP_TEMP_PATTERN` (`/^\.ikrive-.*\.db\.tmp$/` o `/^ikrive-backup-.*\.zip\.partial$/`). Las copias válidas y los ficheros ajenos no se tocan.
2. Instantánea de la base con `sqlite.backup(<backups>/.ikrive-<stamp>.db.tmp)` (API de backup online de SQLite: asíncrona, por pasos, no bloquea el event loop).
3. Zip con yazl hacia `<backups>/ikrive-backup-<stamp>.zip.partial`: primero `ikrive.db` (desde el `.tmp`) y después cada fichero de `uploads/` recorrido de forma recursiva, con `addReadStreamLazy` (un descriptor abierto a la vez). Si `uploads/` no existe, cuenta como vacío; cualquier otro error de lectura falla la copia.
4. `rename(.partial → .zip)` y borrar el `.tmp`.
5. Retención: listar `backups/`, quedarse con los nombres que cumplen `BACKUP_FILE_PATTERN`, ordenarlos (el nombre ordena por fecha) y borrar todos menos los `retention` últimos.

Si cualquier paso del 1 al 4 falla: se borran el `.tmp` y el `.partial` de ese intento (ignorando `ENOENT`), **no** se aplica la retención y se relanza el error. `runBackup` lo captura, notifica a los admins (R8/R9) y lo vuelve a lanzar; si notificar falla, se relanza el error original igualmente. Si el error es `BackupInProgressError`, `runBackup` lo relanza **sin notificar**. El candado se suelta en un `finally` cuando la copia sale bien y también cuando falla.

En el planificador, el `catch` de croner registra `BackupInProgressError` con `logger.warn` y cualquier otro error con `logger.error`.

`tmp/` y `backups/` no se incluyen. Los `-wal`/`-shm` no hacen falta: la instantánea es una base completa.

## Archivos por capa

**`packages/shared`**
- `src/schemas/admin.ts`: `JOB_NAMES = ['reminders', 'odometer-nudge', 'backup']`; `notificationJobSummarySchema` (forma actual, `job: z.enum(['reminders','odometer-nudge'])`), `backupJobSummarySchema` y `jobRunSummarySchema = z.discriminatedUnion('job', […])`.
- `src/enums.ts`: `'backup_failed'` en `NOTIFICATION_TYPES`.

**`packages/db`**: sin cambios de esquema. Ejecutar `pnpm db:generate` para confirmar que el nuevo valor del enum no genera migración (si la generara, se versiona).

**`apps/api`**
- `src/config.ts`: `BACKUP_CRON: optionalText` con un `refine`/`superRefine` que intenta `new Cron(value, { paused: true })` y para el job; `BACKUP_RETENTION: z.coerce.number().int().min(1).default(7)`.
- `src/lib/backup.ts` (nuevo): `createBackup` (con el candado y la limpieza de temporales), `backupFileName(now)`, `BACKUP_FILE_PATTERN`, `BACKUP_TEMP_PATTERN`, `BackupInProgressError`. Solo disco y SQLite, sin notificaciones.
- `src/jobs/backup.job.ts` (nuevo): `runBackup` (crea la copia y, si falla, notifica y relanza; con `BackupInProgressError` relanza sin notificar), `backupFailedDedupeKey`, `startBackupJob` (en el `catch`, `warn` para el salto y `error` para lo demás).
- `src/modules/admin-users/repository.ts`: `listActiveAdminIds(): string[]` (mismo filtro que `countActiveAdmins`).
- `src/jobs/registry.ts`: `JobDeps` gana `backup: BackupSettings`; entrada `backup` en `JOBS`; tipos por job para que cada uno devuelva su variante del resumen.
- `src/modules/admin/routes.ts` y `src/app.ts`: el plugin recibe `backup: backupSettings(config)`; `app.ts` exporta `backupSettings(config)` junto a `databasePath`.
- `src/jobs/cli.ts`: pasa `backupSettings(config)`; el mensaje de uso sale de `JOB_NAMES` (ya incluye `backup`).
- `src/server.ts`: `startBackupJob({ pattern: config.BACKUP_CRON, run, logger })` con `run` que registra el resumen (`'backup job finished'`), y `backupJob?.stop()` en SIGINT/SIGTERM.
- `src/modules/notification-channels/messages.ts`: etiqueta `backup_failed` en `es` y `en`.

**`apps/web`**: `src/i18n/locales/{es,en}.json` › `notifications.types.backup_failed`. La campana ya pinta cualquier tipo con su etiqueta y no navega si `link` es nulo; el modo local nunca crea este tipo.

**Docs**: `docs/self-hosting.md` (tabla de variables, «Copias de seguridad» › «Copias automáticas» y «Restaurar una copia automática», «Lanzar los jobs a mano» con `backup`, su resumen, el 409 si ya hay una copia en marcha y el aviso de no lanzar `job backup` mientras el servidor esté haciendo una copia), `CHANGELOG.md` › `[Unreleased]` › `Added`.

## Tipos y firmas

```ts
// apps/api/src/lib/backup.ts
export interface BackupSettings { dataDir: string; retention: number }
export interface BackupResult { file: string; sizeBytes: number; attachments: number; deleted: number }
export const BACKUP_FILE_PATTERN: RegExp; // /^ikrive-backup-\d{8}T\d{9}Z\.zip$/
export const BACKUP_TEMP_PATTERN: RegExp; // /^(\.ikrive-.*\.db\.tmp|ikrive-backup-.*\.zip\.partial)$/
export class BackupInProgressError extends ConflictError {} // detail: 'A backup is already running'
export function backupFileName(now: Date): string;
export function createBackup(opts: BackupSettings & { sqlite: Database.Database; now?: Date }): Promise<BackupResult>;

// apps/api/src/jobs/backup.job.ts
export function backupFailedDedupeKey(userId: string, now: Date): string; // backup_failed:<userId>:<AAAA-MM-DD UTC>
export function runBackup(deps: { db: Db; dispatcher: NotificationDispatcher; backup: BackupSettings; now?: Date }): Promise<BackupResult>;
export function startBackupJob(opts: { pattern: string | undefined; run: () => Promise<unknown>; logger: FastifyBaseLogger }): Cron | null;
```

## Contrato HTTP

`POST /api/admin/jobs/backup/run` (ruta existente, `requireAdmin`):

| Caso | Respuesta |
|---|---|
| Admin, copia correcta | 200 `{ "job": "backup", "file": "ikrive-backup-20261214T030000000Z.zip", "sizeBytes": 123456, "attachments": 3, "deleted": 0 }` |
| Sin sesión / usuario normal | 401 / 403 `problem+json` (sin copia) |
| Ya hay una copia en marcha en el proceso | 409 `problem+json` (sin copia nueva y sin notificar a los admins) |
| Falla la copia | 500 `problem+json` genérico; los admins reciben `backup_failed` |

Los otros dos jobs responden igual que hoy.

## UI

Sin pantallas nuevas. La notificación aparece en la campana de los admins con la etiqueta «Copia de seguridad fallida» y el mensaje del error como título; al pulsarla solo se marca como leída.

## Alternativas descartadas

- **`VACUUM INTO`:** da una copia compacta, pero es síncrono en better-sqlite3 y bloquea el event loop (y con él las peticiones) mientras dura. La API de backup online va por pasos y es asíncrona.
- **Carpeta por copia (`backups/<fecha>/ikrive.db` + `uploads/`):** se restaura con `cp -a`, pero una copia a medias es una carpeta que parece válida, la retención borra árboles enteros y es más incómodo sacarla del servidor. El zip con `.partial` + `rename` es atómico.
- **tar.gz:** habría que añadir una dependencia (no hay librería tar en la API); yazl ya está y yauzl permite leerla en los tests con `openZip`.
- **Candado con fichero en `backups/` (`.lock`):** cubriría también `job backup` desde otro proceso, pero un proceso que se corta deja el fichero y hay que detectar si está caducado (PID, antigüedad). Un indicador en memoria no puede quedarse colgado. El caso entre procesos queda como riesgo documentado.
- **Hardlinks de `uploads/` para no duplicar espacio:** dependen del sistema de ficheros y una copia en el mismo volumen no protege del fallo del disco de todas formas.

## Riesgos

- **Espacio:** cada copia duplica `uploads/`; con retención N, hasta N+1 veces. Se documenta y se recomienda montar `/data/backups` en otro disco.
- **CPU de deflate de `ikrive.db`** en el proceso del servidor: zlib asíncrono (threadpool), no bloquea; aceptable para bases de unos cientos de MB.
- **Errores en mitad del zip:** cubiertos por la limpieza del `.partial`/`.tmp` (R10). Los temporales de un proceso que se cortó a mitad de copia se borran al empezar la siguiente (R24).
- **`job backup` a la vez que una copia del servidor:** son procesos distintos y el candado no los coordina. La limpieza de temporales de uno puede borrar los del otro y hacerlo fallar, y la retención puede contar mal. Se documenta en `docs/self-hosting.md` que no se lance `job backup` mientras el servidor esté haciendo una copia.
- **Una copia en el mismo volumen no sustituye a una copia fuera del servidor:** se dice en la documentación.

## Coste de los tests

Ningún test usa mucha CPU ni tarda. El más pesado (R6) siembra ~3 MB (3000 filas de 1 KB en una tabla de prueba) en una base en fichero y escribe en `setImmediate` mientras corre `backup()`: décimas de segundo. Los fallos se provocan sin mocks: `backups` o `uploads` como fichero normal en vez de carpeta.

## Fuera de alcance

- Pantalla de copias en la web (listar, descargar, restaurar desde la app) y botón para lanzar jobs (admin-run-jobs tampoco tiene UI).
- Copias fuera del servidor (S3, rclone…), cifrado de las copias y carpeta configurable.
- Restauración automática: se documenta el procedimiento manual.
- Modo «En este teléfono»: solo servidor.
