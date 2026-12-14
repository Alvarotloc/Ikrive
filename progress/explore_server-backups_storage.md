# Exploración — server-backups: SQLite, adjuntos, tests y docs

> Informe de un agente Explore (solo lectura), guardado por el leader.

## 1. Conexión SQLite
- **Archivo:** `apps/api/src/db/client.ts:13-20`
  ```ts
  export function createDb(filename: string) {
    if (filename !== ':memory:') mkdirSync(dirname(filename), { recursive: true });
    const sqlite = new Database(filename);
    sqlite.pragma('journal_mode = WAL');
    sqlite.pragma('foreign_keys = ON');
    sqlite.pragma('busy_timeout = 5000');
    return drizzle({ client: sqlite, schema, casing: 'snake_case' });
  }
  ```
  El objeto devuelto es drizzle. El cliente nativo de better-sqlite3 está en `db.$client`: ahí se llama a `.backup()` o se ejecuta `VACUUM INTO`. Ya se usa en `server.ts:47`, con `db.$client.close()`.
- **Ruta de la base:** `apps/api/src/app.ts:321-324`
  ```ts
  export const databasePath = (config) => join(config.DATA_DIR, 'ikrive.db');
  export const uploadsPath  = (config) => join(config.DATA_DIR, 'uploads');
  export const tmpPath      = (config) => join(config.DATA_DIR, 'tmp');
  ```
  `DATA_DIR` vale `./data` por defecto (`apps/api/src/config.ts:46`). En la imagen Docker vale `/data`.
- **Conexión única y compartida:** `apps/api/src/server.ts:24-27` crea `const db = createDb(databasePath(config)); runMigrations(db); buildApp({ config, db })`. Ese mismo `db` se pasa a los jobs de croner (`server.ts:29-39`) y se cierra en SIGINT/SIGTERM (`server.ts:41-50`).
  - Antes de abrir la base, `server.ts:8` ejecuta `ensureWritableDataDirOrExit(config.DATA_DIR)` (`apps/api/src/lib/data-dir.ts`), que hace una prueba de escritura `.write-check-<pid>`.
  - Hay una segunda conexión, de corta duración, en el CLI de jobs: `apps/api/src/jobs/cli.ts:30`. La lanza `pnpm job`, que ejecuta `src/job.ts`.
- **Versiones** (`apps/api/package.json`): `better-sqlite3 ^13.0.3` (l.25) y `@types/better-sqlite3 ^9.6.0` (l.43).
- **Jobs programados:** usan `croner` (`apps/api/src/jobs/reminders.job.ts:12`, `startRemindersJob` en l.113). El registro de jobs está en `apps/api/src/jobs/registry.ts` (`JOBS: Record<JobName, …>`, nombres en `@ikrive/shared` `JOB_NAMES`). Sirve de modelo para un job de backup.

## 2. Adjuntos y contenido de /data
- **Servicio:** `apps/api/src/lib/storage.ts`, `createFileStorage(rootDir)`.
  - Las claves son rutas relativas `<folder>/<uuid>.<ext>`, con protección contra `..` en `pathOf`.
  - Métodos: `save` (escribe con `flag: 'wx'`), `read` (stream), `exists`, `remove`.
- **Instancia única:** `app.ts:145`, `createFileStorage(uploadsPath(config))`.
- **Carpetas:**
  - `uploads/attachments/`: `FOLDER = 'attachments'`, en `modules/attachments/service.ts:41`. Guarda facturas y documentos.
  - `uploads/vehicles/`: `PHOTO_FOLDER = 'vehicles'`, en `modules/vehicles/service.ts:30`. Guarda fotos `.webp`.
  - `data-import/service.ts:371,389` también guarda en esas dos carpetas.
- **Resto de /data:**
  - `ikrive.db`, más `-wal` y `-shm`.
  - `tmp/`: zips de import subidos, `import-<uuid>.zip` (`data-import/service.ts:397-400`). El servicio los borra después.
  - **No hay secretos generados en disco.** `AUTH_SECRET` viene del entorno; si falta, se usa `INSECURE_DEV_SECRET` (`config.ts:38,115`).

## 3. Bases de datos en los tests de la API
- **Helper:** `apps/api/test/helpers.ts:18-35`
  ```ts
  const dataDir = mkdtempSync(join(tmpdir(), 'ikrive-test-'));
  const config = loadConfig({ NODE_ENV: 'test', BASE_URL: ..., DATA_DIR: dataDir, ...env });
  const db = createDb(':memory:'); runMigrations(db);
  const app = await buildApp({ config, db, fetch, logStream });
  return { app, db, dataDir };
  ```
  La base está **en memoria**, pero los adjuntos van a un `dataDir` temporal real. Ojo: `VACUUM INTO` y `backup()` funcionan sobre `:memory:`, pero WAL no aplica ahí.
- **Base en archivo:** `apps/api/test/job-cli.test.ts:35-38`
  ```ts
  const dataDir = mkdtempSync(join(tmpdir(), 'ikrive-cli-'));
  const db = createDb(join(dataDir, 'ikrive.db'));
  ```
  En l.108 y l.123 comprueba `existsSync(join(dataDir,'ikrive.db'))`.
- **Adjuntos en disco:**
  - `apps/api/test/attachments.test.ts:85-89`: `attachmentsDir = join(dataDir,'uploads','attachments')`. El test de l.143 («stores files under uploads/attachments with a random name») lista los ficheros con `readdirSync`.
  - `apps/api/test/data-export.test.ts:629-635,741`: usa `createFileStorage(join(dataDir,'uploads'))` y borra ficheros con `rmSync` para simular adjuntos perdidos.
- **Limpieza de directorios temporales:** `apps/api/test/data-dir.test.ts:47,52` usa `mkdtempSync` en `beforeEach` y `rmSync(base,{recursive:true,force:true})` en `afterEach`.
- **Configuración:** `apps/api/vitest.config.ts` (setupFile `test/setup.ts`, que solo abarata scrypt).

## 4. Docker y documentación
- **Dockerfile:** `docker/Dockerfile`
  - Imagen de runtime `node:24-alpine` (l.36).
  - `ENV DATA_DIR=/data` (l.41).
  - `RUN mkdir -p /data && chown node:node /data` (l.50), `VOLUME ["/data"]` (l.51), `USER node` (l.52, uid 1000; `CONTAINER_UID = 1000` en `lib/data-dir.ts:5`).
  - Las migraciones se aplican al arrancar (l.58-59).
- **docker-compose.yml** (raíz): `volumes: - ./data:/data`, `env_file: .env`.
- **docs/self-hosting.md:**
  - l.3: la guía cubre «hacer copias de seguridad».
  - l.50 («Actualizar»): «Haz antes una copia del volumen».
  - **§ «Copias de seguridad»** (l.134-178): «dos formas complementarias: la copia del volumen guarda la instancia entera; el export guarda los datos de una cuenta».
  - **§ «Copia del volumen `/data`»** (l.138-161):
    - El volumen contiene `ikrive.db` (+ `-wal`/`-shm`, que «forman parte de la base de datos mientras está abierta») y `uploads/`.
    - Indica «**para el contenedor**: así SQLite vuelca el WAL y nadie escribe durante la copia», con `docker compose stop` + `tar -czf ikrive-$(date +%F).tar.gz data` + `docker compose start`.
    - Restaurar: `docker compose stop` + `rm -rf data && tar -xzf ikrive-AAAA-MM-DD.tar.gz` + `docker compose start`.
    - Nota sobre uid 1000 (`sudo chown -R 1000:1000 data`). Si la copia es de una versión anterior, las migraciones pendientes se aplican al arrancar.
  - **§ «Export e import por usuario»** (l.163-178): el export no sustituye a la copia del volumen, porque no incluye la cuenta, las sesiones, las notificaciones, los enlaces públicos ni el calendario.
  - Hoy no se habla de backups automáticos, de `/data/backups` ni de retención.
  - `config.ts` exporta `ENV_VARIABLES` y `test/config-docs.test.ts` comprueba que estén documentadas. **Cualquier variable nueva (p. ej. BACKUP_*) debe añadirse a la tabla de self-hosting.md.**

## 5. Export/import zip por usuario
- **Export:** `GET /api/me/export`, en `apps/api/src/modules/data-export/routes.ts:11`. El servicio `data-export/service.ts` usa **yazl** (`ZipFile`, l.4):
  - `zip.addBuffer(data.json)` (l.64).
  - `zip.addReadStreamLazy(path, { compress: false }, …)` (l.70), que abre un descriptor de fichero a la vez.
  - `pipeline(zip.outputStream, PassThrough)` (l.56-60).
  Este patrón vale para empaquetar `uploads/` y una instantánea de la base en un zip escrito en disco (con `createWriteStream` en lugar de la respuesta HTTP).
- **Import:** ruta `/me/import` (`data-import/routes.ts:19`). El servicio está en `data-import/service.ts`:
  - Sube el zip a `tmpDir`.
  - Lo lee con `openZip` de `apps/api/src/lib/zip-reader.ts` (l.98). Es un envoltorio de **yauzl** con límites, rechazo de `..` y `validateEntrySizes`.
  - Los límites vienen de `IMPORT_MAX_MB` (`app.ts:238-252`).
- **Dependencias** (`apps/api/package.json`): `yazl ^3.3.1` (l.37), `yauzl ^3.4.0` (l.36) y sus `@types`. **No hay librería tar** en la API. `fflate` solo está en web y en `packages/shared`.
