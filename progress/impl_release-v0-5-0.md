# Implementación: #122 release-v0-5-0

`sdd: false`, guiada por los `acceptance`. Sin commits, tags ni push.

## Archivos tocados

| Archivo | Cambio |
|---|---|
| `CHANGELOG.md` | `[Unreleased]` vacío; `[0.5.0] - 2026-12-17` con resumen, «Antes de actualizar», Added (copias, gastos recurrentes, API) y Changed; enlaces del final |
| 7 `package.json` (raíz, `apps/{api,mobile,web}`, `e2e`, `packages/{db,shared}`) | `0.4.0` → `0.5.0` |
| `docs/PLAN.md` | Fase 10 hecha en la tabla; en su sección, #129–#132 y cierre |
| `README.md`, `README.es.md` | Funciones nuevas, línea de estado y roadmap. Al español le faltaban los jobs `recurring-expenses` y `backup` en el comentario de `job` |
| `docs/self-hosting.md` | Etiquetas de ejemplo `0.5.0`/`0.5`/`v0.5.0`; zips en v0.4.0; `/api/docs` y `/api/openapi.json` faltaban en la lista de rutas sin sesión, y el token de API entre las formas de acceso |
| `docs/mobile.md` | Gastos recurrentes en modo local, qué no está (tokens, copias), servidor antes que la app, y el import de 3000 filas (decía «algo más de un minuto»; desde #112 son unos 3 s) |
| `.github/ISSUE_TEMPLATE/bug_report.yml` | Placeholder `0.5.0` |

No se tocan las menciones históricas a 0.4.0 (roadmap, nota de zips anteriores a v0.4.0, `release-notes.test.mjs`).

**Lockfile y Android:** no dependen de la versión. `pnpm-lock.yaml` no la contiene; `versionName` y `versionCode` llegan como propiedades de Gradle (`apps/mobile/android/app/build.gradle:12-13`), que el workflow saca del tag (`docs/mobile.md`).

**Contenido del CHANGELOG:** respecto a `[Unreleased]` se añaden el botón de acento (#130) y las dependencias corregidas (`d8de249`: `semver`, que usa `sharp`, pasa de 7.8.5 a 7.8.6). Quedan fuera por internos o menores #105, #113 y #114 (textos de la tarjeta de import; su entrada en `history.md` ya dice que no lleva línea).

## «Antes de actualizar»: evidencia

1. **Servidor antes que la app de Android.** Comprobado leyendo el código y reproduciendo solo la expresión que falla, no con una APK contra un servidor v0.4.0.
   - `expenseSchema` de v0.4.0 no tiene `recurrenceMonths` ni `nextRecurrenceDate`, y sus respuestas se serializan con él.
   - El cliente no valida ni rellena la respuesta (`apps/web/src/lib/api-client.ts:30`, `lib/data-source/http.ts:112`).
   - `expenses-section.tsx:137-145` compara con `!== null`: con `undefined` entra y llama a `format.date(undefined)`, que hace `iso.slice` (`lib/format.ts`). La misma expresión en Node da `TypeError: Cannot read properties of undefined (reading 'slice')`.
   - Es un error al pintar, que llega al `errorComponent` de la ruta. La web no se ve afectada: la sirve el propio servidor.
2. **Zip de v0.5.0 en v0.4.0: se pierde la recurrencia sin aviso, no se rechaza.**
   - `DATA_EXPORT_FORMAT_VERSION` es 1 en los dos, así que pasa la comprobación de versión.
   - Ejecutado el `expenseExportSchema` de `v0.4.0` (extraído con `git archive`) con un gasto con `recurrenceMonths`, `recurrenceEndDate` y `recurrenceLastDate`: `success: true` y los tres campos desaparecen; el resto del gasto se conserva.
3. **Planes «Al día» que pasan a «Próximo» y avisan una vez.**
   - `packages/shared/src/domain/schedules.ts`: `soonByEstimate` lleva ahora a `due_soon`; en v0.4.0 solo contaban los meses y el margen en km.
   - Una vez por vencimiento: `reminderDedupeKey` (`domain/reminders.ts`) e inserción con `onConflictDoNothing`.

**Comprobado y sin aviso:**
- Migraciones: `0017` crea la tabla `api_tokens` y sus índices; `0018` añade tres columnas que admiten null a `expenses`. No borran ni transforman datos.
- Configuración: `BACKUP_CRON` (sin definir = desactivada) y `BACKUP_RETENTION` (7) son opcionales; ninguna variable cambia de nombre ni de valor por defecto.
- Proxy y cabeceras: `app.ts` no cambia `trustProxy`, CSP, CORS ni límites. `/api/docs` y `/api/openapi.json` son rutas públicas nuevas; lo dicen el CHANGELOG y la guía.

## Acceptance → evidencia

| Acceptance | Evidencia |
|---|---|
| `[0.5.0]` con fecha y `[Unreleased]` vacío | `CHANGELOG.md` |
| Todos los `package.json` en 0.5.0 | Los 7 del monorepo |
| PLAN y README | Tabla de archivos |
| «Antes de actualizar» si se requiere | Tres puntos con la evidencia de arriba |
| `pnpm harness --full` en verde | Exit 0 (ver Verificación) |
| Prueba manual en el APK (gastos recurrentes y fecha estimada, modo local) | **Pendiente: la hace el leader** |

## Verificación

- `node apps/mobile/scripts/release-notes.mjs v0.5.0`: exit 0; imprime la sección completa, desde el resumen hasta el último punto de Changed, sin cabecera ni definiciones de enlaces. Con `GITHUB_REPOSITORY`, los enlaces apuntan a los ficheros en el tag `v0.5.0`.
- `VITEST_MAX_WORKERS=4 pnpm_config_workspace_concurrency=1 pnpm harness --full`, una vez: exit 0. Lint (732 ficheros) y typecheck OK; tests: mobile 45, e2e unitarios 6, shared 387, db 3, api 955, web 1172.
- Ni `check.mjs` ni la configuración de Vitest limitan los workers, y `pnpm -r test` ejecuta paquetes en paralelo. **pnpm 11 ignora `npm_config_workspace_concurrency`** (`pnpm config get` devuelve `undefined`); la que funciona es `pnpm_config_workspace_concurrency=1`.
- Sin ejecutar, por las instrucciones: E2E de Playwright, Docker, Android y adb.

## Para decidir

- El fallo del punto 1 se puede evitar en el código tratando `undefined` como `null` en `expenses-section.tsx`. No lo he tocado: la feature es de release. Si se arregla antes del tag, hay que cambiar ese aviso: contra un servidor v0.4.0, marcar un gasto como recurrente seguiría sin guardarse, porque su esquema descarta los campos.
