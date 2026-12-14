# Review — #115 server-backups

**Veredicto:** APPROVED

## Trazabilidad requirements ↔ tests
- R1: [x] `apps/api/test/config.test.ts` › backups › `rejects an invalid BACKUP_CRON naming the variable` (tres patrones inválidos lanzan un error que nombra `BACKUP_CRON`) + `accepts a valid BACKUP_CRON and treats a blank one as unset` (5 y 6 campos, recorte, vacía = `undefined`)
- R2: [x] `config.test.ts` › `defaults BACKUP_RETENTION to 7 and rejects values below 1 or not integers` (7 por defecto, 1 y 30 aceptados; `0`, `-1`, `2.5`, `many` rechazados nombrando la variable)
- R3: [x] `apps/api/test/backup.test.ts` › `does not schedule the backup without BACKUP_CRON` (`null` y `run` sin llamar)
- R4: [x] `backup.test.ts` › `schedules the backup with BACKUP_CRON` (`getPattern()` igual, `isRunning()`)
- R5: [x] `backup.test.ts` › `creates a backup with the database and the uploads` (nombre exacto, entradas exactas `ikrive.db` + dos de `uploads/` con los mismos bytes, `tmp/` excluido, `attachments: 2`, `sizeBytes` = tamaño real)
- R6: [x] `backup.test.ts` › `copies the database while it is being written` (inserciones intercaladas > 0, que además demuestran que `backup()` cede el event loop; `integrity_check = ok`; ≥ 3000 filas)
- R7: [x] `backup.test.ts` › `keeps only the newest BACKUP_RETENTION backups` (listado exacto, ficheros ajenos intactos, `deleted: 2`)
- R8: [x] `backup.test.ts` › `notifies the active admins when the backup fails` (una sola fila, del admin activo; desactivado y normal sin fila; `vehicleId`/`link`/`body` nulos, dedupeKey) + 500 del endpoint en `admin-jobs.test.ts`
- R9: [x] `backup.test.ts` › `sends the failed backup notification through the admins' channels` (webhook llamado una vez, `type` y título con «Copia de seguridad fallida: »)
- R10: [x] `backup.test.ts` › `leaves no files and keeps old backups when the backup fails` (listado exacto de `backups/` sin `.tmp` ni `.partial`; el fallo ocurre tras crear el `.tmp`)
- R11: [x] mismo test (retención 1 y las dos copias previas siguen)
- R12: [x] `backup.test.ts` › `notifies a failed backup once per admin and day` (1 fila el mismo día UTC, 2 al siguiente)
- R13: [x] `backup.test.ts` › `runs the next backup normally after a failed one` (un `logger.error`, sin zip; segundo `trigger()` crea un zip). También prueba que el candado se suelta tras un fallo anterior al zip.
- R14: [x] `apps/api/test/admin-jobs.test.ts` › `runs the backup job` (200, `job: 'backup'`, patrón del nombre, `deleted: 0`, zip en disco, sin `BACKUP_CRON`)
- R15: [x] `admin-jobs.test.ts` › `returns 401 without a session` / `returns 403 for a regular user` (con `backup` y sin carpeta `backups/`)
- R16: [x] `admin-jobs.test.ts` › `returns 500 when the backup fails` (500 `problem+json` vía `expectProblem`, y fila `backup_failed`)
- R17: [x] `apps/api/test/job-cli.test.ts` › `runs the backup job against DATA_DIR` (código 0, JSON con nombre exacto, stderr vacío, zip en `DATA_DIR/backups`)
- R18: [x] `apps/web/src/i18n/locales.test.ts` › `defines a label for every notification type` (todos los tipos en `es` y `en`, valores exactos de `backup_failed`); en la API lo fuerza `Record<NotificationType, …>`
- R19: [x] `backup.test.ts` › `restores a backup into an empty DATA_DIR` (vehículo igual y descarga del adjunto con los mismos bytes sobre otro `DATA_DIR`)
- R20: [x] `apps/api/test/config-docs.test.ts` › `documents the automatic backups` + `documents every environment variable`
- R21: [x] `pnpm harness --full` en verde (ejecutado por mí: api 894, web 1062, todo OK)
- R22: [x] `admin-jobs.test.ts` › `rejects a manual backup while another one is running` (409 problem+json, un solo zip, sin `backup_failed`, y la siguiente llamada da 200: el candado se soltó)
- R23: [x] `backup.test.ts` › `skips a scheduled backup while another one is running` (`warn` una vez con el mensaje exacto, sin `error`, un solo zip, sin filas)
- R24: [x] `backup.test.ts` › `cleans up temporaries left by an interrupted backup` (listado exacto: copia válida + nueva + `notes.txt` + `ikrive-backup-old.zip.bak`, sin `.tmp`/`.partial`)

## Tasks
- T1..T27: [x]

## Checkpoints
- C1: [x] harness verde, una feature activa (#115 in_progress), rama `feat/server-backups`.
- C2: [x] requirements/design/tasks presentes, EARS con tabla de acceptance completa, tasks `[x]`, cada R con test leído.
- C3: [x] el diff solo toca los archivos de design › Archivos por capa (más tests, docs, CHANGELOG y progress). `runJob` deja el spread genérico para tipar cada variante, previsto en design (registry: «tipos por job»).
- C4: [x] job en `jobs/` + utilidades en `lib/` como los jobs existentes; ruta existente con `requireAdmin`; `BackupInProgressError` es `ConflictError` (409 RFC 7807); el 500 usa el manejador genérico. Sin cambios de BD (`db:generate` sin migración, anotado). Sin UI nueva salvo la etiqueta en ambos idiomas.
- C5: [x] sin `any`/`@ts-ignore`/`console.log`; dedupe por día UTC con `toISOString().slice(0, 10)`.
- C6: [x] harness `--full` en verde; tests con SQLite real (en fichero donde importa) y sin mocks de BD; sin UI nueva, no aplican capturas.
- C7: [x] `progress/impl_server-backups.md` con archivos, mapa R→test y salida; `progress/current.md` describe la sesión. PLAN.md no cambia (no cierra fase ni cambia decisión).

## Puntos revisados a petición del leader
- **Candado:** `running = true` se toma de forma síncrona antes del primer `await` y el `try/finally` envuelve todo lo demás (incluidos `mkdir`, la limpieza y `sqlite.backup`), así que se suelta también si falla antes del zip. Lo demuestran R13 (fallo en `listUploads`, luego copia correcta) y R22 (200 tras el 409).
- **Limpieza de temporales:** `BACKUP_TEMP_PATTERN` está anclado (`^…$`) y exige sufijo `.db.tmp` o `.zip.partial`: no puede casar con `ikrive-backup-*.zip` ni con `*.zip.bak`. En el camino de error solo se borran el `.tmp` y el `.partial` de ese intento, nunca el zip final.
- **Event loop:** `sqlite.backup()` de better-sqlite3 es por pasos y asíncrona (el test de R6 lo demuestra con inserciones en `setImmediate` intercaladas); el listado, `stat`, zip y deflate son asíncronos.
- **Restauración:** `docs/self-hosting.md` manda parar, `mv data data.old`, `mkdir data` y `unzip … -d data` en la carpeta vacía: los `-wal`/`-shm` antiguos se quedan en `data.old` y no acompañan a la base restaurada.

## Hallazgos
Ninguno bloqueante.

## Avisos para el humano (no bloquean)
1. `apps/api/src/lib/backup.ts` (`createBackup`, retención dentro del mismo `try`): si el zip se renombra bien pero falla `applyRetention` (o el `rm` del `.tmp`), el job cuenta como fallido, avisa a los admins y el zip nuevo se queda. Leído al pie de la letra, R10 («ni el zip») lo contradice; el design solo define la limpieza para los pasos 1–4, y borrar una copia válida porque falló la poda sería peor. El implementer lo anota. Si un fallo de la retención llega a borrar parte de las copias antiguas antes de fallar, R11 tampoco se cumple literalmente. Conviene que el humano confirme esta lectura.
2. Si una copia está en marcha al recibir SIGTERM, `server.ts` cierra la conexión y sale sin esperarla; quedan `.tmp`/`.partial` que borra la siguiente copia (R24). Es aceptable, pero no se espera a que termine la copia en curso.
3. Si un usuario borra un adjunto entre el listado de `uploads/` y su lectura, el `ENOENT` hace fallar la copia entera (y avisa a los admins). Es raro, y el siguiente intento funciona.
4. Si el reloj retrocede (o dos procesos coinciden en el mismo milisegundo), `rename` puede sobrescribir una copia con el mismo nombre, y con retención baja la retención podría podar la copia recién hecha, porque el orden es por nombre. Es un caso extremo.
5. El título de `backup_failed` es el mensaje del error en crudo (p. ej. `ENOTDIR: not a directory, scandir '/data/uploads'`), con rutas del servidor. Solo lo ven los admins y sus canales; está así en el design.
6. No se ha construido la imagen Docker (no cambian dependencias ni el Dockerfile). Los `readdir` recursivos con `parentPath` necesitan Node ≥ 20.12; el proyecto exige ≥ 22.

## Cambios requeridos
Ninguno.
