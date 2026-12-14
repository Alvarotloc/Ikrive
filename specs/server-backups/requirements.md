# Requirements — server-backups

«La copia»: un fichero `ikrive-backup-<AAAAMMDDTHHmmssSSSZ>.zip` (hora UTC) en `DATA_DIR/backups` (`/data/backups` en la imagen) con `ikrive.db` y el contenido de `uploads/`. «El job»: el job `backup`, programado por croner o lanzado a mano (endpoint de admin y `job backup`). «Admin activo»: `role = 'admin'` y `disabledAt` nulo. Nombres de variables, formato y resumen: ver design › Decisiones a validar.

## R1
SI `BACKUP_CRON` tiene un valor que no es una expresión cron válida ENTONCES el sistema DEBE rechazar la configuración al cargarla con un error que nombre `BACKUP_CRON`.

## R2
El sistema DEBE leer la retención de `BACKUP_RETENTION` como un entero mayor o igual que 1, con 7 por defecto, y rechazar cualquier otro valor al cargar la configuración.

## R3
MIENTRAS `BACKUP_CRON` esté vacía o sin definir, el sistema NO DEBE programar el job.

## R4
DONDE `BACKUP_CRON` esté configurada, el sistema DEBE programar el job con ese patrón.

## R5
CUANDO el job se ejecuta, el sistema DEBE crear en `DATA_DIR/backups` una copia con la entrada `ikrive.db` y cada fichero de `uploads/` con su misma ruta relativa (`uploads/attachments/…`, `uploads/vehicles/…`).

## R6
CUANDO la base recibe escrituras mientras se hace la copia, el sistema DEBE producir un `ikrive.db` que se abra sin errores y cuyo `PRAGMA integrity_check` devuelva `ok`.

## R7
CUANDO una copia termina bien, el sistema DEBE borrar las copias `ikrive-backup-*.zip` más antiguas hasta dejar solo las `BACKUP_RETENTION` más recientes, sin tocar ningún otro fichero de `backups/`.

## R8
SI el job falla ENTONCES el sistema DEBE crear una notificación in-app de tipo `backup_failed`, sin vehículo, para cada admin activo y para ningún otro usuario.

## R9
SI el job falla ENTONCES el sistema DEBE enviar las notificaciones `backup_failed` nuevas por los canales activos de esos admins, con la etiqueta traducida del tipo en el título.

## R10
SI el job falla ENTONCES el sistema NO DEBE dejar en `backups/` ningún fichero de ese intento (ni el zip ni temporales).

## R11
SI el job falla ENTONCES el sistema NO DEBE borrar ninguna copia anterior.

## R12
SI el job vuelve a fallar el mismo día (UTC) ENTONCES el sistema NO DEBE crear una segunda notificación `backup_failed` para el mismo admin.

## R13
SI una ejecución programada del job falla ENTONCES el sistema DEBE registrar el error y ejecutar la siguiente con normalidad, creando su copia.

## R14
CUANDO un admin llama a `POST /api/admin/jobs/backup/run`, el sistema DEBE crear la copia y responder 200 con `{ job: 'backup', file, sizeBytes, attachments, deleted }`, también sin `BACKUP_CRON`.

## R15
SI quien llama a `POST /api/admin/jobs/backup/run` no es admin ENTONCES el sistema DEBE responder 401 (sin sesión) o 403 (usuario normal) sin crear ninguna copia.

## R16
SI la copia lanzada desde `POST /api/admin/jobs/backup/run` falla ENTONCES el sistema DEBE responder 500 `application/problem+json`.

## R17
CUANDO se ejecuta `job backup` desde la línea de órdenes, el sistema DEBE crear la copia en el `DATA_DIR` configurado e imprimir el resumen en JSON con código de salida 0.

## R18
El sistema DEBE definir la etiqueta `notifications.types.backup_failed` en `es` y en `en` para la campana de la web.

## R19
CUANDO se extrae una copia en un `DATA_DIR` vacío y se arranca la API sobre él, el sistema DEBE servir los mismos datos y adjuntos que había al hacer la copia.

## R20
El sistema DEBE documentar en `docs/self-hosting.md` `BACKUP_CRON`, `BACKUP_RETENTION`, la carpeta `/data/backups` y los pasos para restaurar una copia.

## R21
El sistema DEBE pasar `pnpm harness --full` en verde.

## R22
SI se llama a `POST /api/admin/jobs/backup/run` mientras otra copia está en marcha en el mismo proceso ENTONCES el sistema DEBE responder 409 `application/problem+json` sin crear ninguna copia nueva ni notificaciones `backup_failed`.

## R23
SI una ejecución programada del job empieza mientras otra copia está en marcha en el mismo proceso ENTONCES el sistema DEBE saltársela, registrándolo en el log, sin crear ninguna copia nueva ni notificaciones `backup_failed`.

## R24
CUANDO empieza una copia, el sistema DEBE borrar de `backups/` los ficheros `.ikrive-*.db.tmp` e `ikrive-backup-*.zip.partial` de intentos anteriores, sin tocar las copias `ikrive-backup-*.zip` ni otros ficheros.

## Acceptance → requirements

| Acceptance (`feature_list.json`) | Requirements |
|---|---|
| Con BACKUP_CRON configurado, el job crea en /data/backups una copia fechada con la base de datos y los adjuntos; sin configurarlo no se crea nada | R1, R3, R4, R5 |
| La copia de la base se hace con el servidor escribiendo y se abre sin errores (integrity_check) | R6, R19 |
| Se conservan solo las N copias más recientes que indica la retención; las demás se borran | R2, R7, R10, R11, R24 |
| Si una copia falla, los administradores reciben una notificación in-app y por sus canales, y el siguiente intento se ejecuta con normalidad | R8, R9, R10, R12, R13, R18, R23 |
| El admin puede lanzar el backup a mano desde la ejecución de jobs existente (admin-run-jobs) | R14, R15, R16, R17, R22 |
| docs/self-hosting.md documenta la configuración y cómo restaurar una copia | R19, R20 |
| pnpm harness --full pasa en verde | R21 |
