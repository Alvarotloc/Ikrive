# Design — data-import-strict-schemas

## Situación actual

- **Esquema del zip:** `packages/shared/src/schemas/data-export.ts` (`dataExportSchema` + `checkIntegrity`). Cada entidad tiene su `…ExportSchema` con `z.string()` / `nonNegativeIntSchema` sin límites («valid old data must not break the export»). Solo reutiliza `isoDateSchema`, `moneySchema`, `odometerValueSchema`, los enums y `userSettingsSchema`.
- **Lo usan dos sitios:** `parseDocument` en `apps/api/src/modules/data-import/service.ts` (import) y `buildDataExport` en `packages/shared/src/domain/data-export-builder.ts`, que hace `dataExportSchema.parse(...)` sobre las filas (export de la API **y** del modo local).
- **Esquemas de creación** (todos en `packages/shared/src/schemas/`):

| Entidad | Esquema de creación | ¿Exportado sin refine? |
|---|---|---|
| Vehículo | `vehicles.ts` › `createVehicleSchema` = `vehicleFieldsSchema.extend({ currentOdometer })` | `vehicleFieldsSchema` privado |
| Lectura | `vehicles.ts` › `createOdometerReadingSchema` | sí |
| Programación | `schedules.ts` › `createMaintenanceScheduleSchema` = `scheduleFieldsSchema.refine(hasInterval)` | `scheduleFieldsSchema`, `hasInterval` y su mensaje privados |
| Mantenimiento | `maintenance.ts` › `createMaintenanceRecordSchema` = `maintenanceFieldsSchema` | sí |
| Adjunto | sin zod: `sanitizeFileName` recorta a `MAX_FILE_NAME_LENGTH` (`domain/files.ts`); tipo por bytes; tamaño ≤ `MAX_UPLOAD_MB` | — |
| Repostaje | `fuel-logs.ts` › `createFuelLogSchema` = `fuelLogFieldsSchema.extend(...).refine().transform()` | `fuelLogFieldsSchema` privado |
| Gasto | `expenses.ts` › `createExpenseSchema` = `expenseFieldsSchema` | sí |
| Documento | `documents.ts` › `createVehicleDocumentSchema` = `documentFieldsSchema` | sí |
| Ajustes | `settings.ts` › `userSettingsSchema` (ya lo usa el zip) | sí |
| Canal | `notification-channels.ts` › `ntfy/gotify/apprise/webhookConfigSchema` | sí |

- **Canales hoy:** el zip solo pide strings; `channelRow` revalida con `notificationChannelConfigSchema` y **omite** (no rechaza) los inválidos (R18 de `data-import-api`, test `skips channels whose config is no longer valid`).

## Enfoque: derivar, no copiar

Cada entidad del zip = **campos de creación** con `.required()` + **campos propios del export** con `.extend()`:

```ts
// data-export.ts (esquema del zip, estricto)
const vehicleImportFields = vehicleFieldsSchema.required();           // R1
const odometerReadingExportSchema = createOdometerReadingSchema.extend({ id, source, createdAt });  // R2
const maintenanceScheduleExportSchema = scheduleFieldsSchema.required()
  .extend({ id, createdAt, updatedAt })
  .refine(hasScheduleInterval, { path: ['intervalMonths'], message: SCHEDULE_INTERVAL_REQUIRED });  // R3
const maintenanceRecordExportSchema = createMaintenanceRecordSchema.required()
  .extend({ id, odometerReadingId, scheduleId: exportIdSchema.nullable(), createdAt, updatedAt, attachments }); // R4
const fuelLogExportSchema = fuelLogFieldsSchema.required().extend({ id, odometerReadingId, createdAt, updatedAt }); // R6
const expenseExportSchema = createExpenseSchema.required().extend({ id, createdAt, updatedAt });   // R7
const documentExportSchema = createVehicleDocumentSchema.required().extend({ id, createdAt, updatedAt, attachments }); // R8
// canales (R10): config = ntfyConfigSchema.omit({ token: true }), gotifyConfigSchema.omit({ token: true }),
//                appriseConfigSchema, webhookConfigSchema.omit({ token: true })
// adjunto (R5): originalName = attachmentFileNameSchema (nuevo en domain/files.ts, usa MAX_FILE_NAME_LENGTH)
```

`.required()` (comprobado en zod 4.6.7) quita `optional` **y** los `default`: una clave ausente es error, `null` sigue valiendo donde la creación lo admite. Así el export conserva su forma (todas las claves presentes) y las reglas de longitud/rango/formato son literalmente las de creación.

### Diferencias legítimas export ↔ creación

| Qué | Tratamiento |
|---|---|
| `id`, `odometerReadingId`, `scheduleId` | `exportIdSchema` (regex propia del zip: también es ruta de fichero). Sustituye al `z.string().min(1)` de creación. |
| `createdAt`, `updatedAt`, `archivedAt`, `soldAt` | Propios del export (`timestampSchema`, `isoDateSchema.nullable()`); no hay campo de creación. |
| Calculados (`status` de documentos/programaciones, `nextDue…`, `odometer` del vehículo) | No se exportan: nada que validar. |
| `source` de lectura | Enum `ODOMETER_SOURCES` (la creación solo hace `manual`). |
| Defaults de creación (`type`, `fuelType`, `includeInReport`, `warnDays`, `warnDistance`, `fullTank`, `missedPrevious`, `expiryDate`) | `.required()`: obligatorios en el zip, mismo rango. |
| `currentOdometer` (vehículo), `token` (canales) | Fuera: `vehicleFieldsSchema` no lo tiene; `.omit({ token: true })`. |
| `photoPath`, `path`, `sha256`, `size`, `mimeType` de adjuntos | Propios del zip, sin cambios (el tamaño ya lo limita `limits.fileBytes` = `MAX_UPLOAD_MB` con 413). |
| `hasToken`, `enabled` de canales | Propios del export (`z.boolean()`). |

**Normalización:** al reutilizar los campos, el import aplica también sus transformaciones (`trim`, `plate`/`vin` a mayúsculas, texto en blanco → `null`), igual que crear. Para datos exportados no cambia nada (ya están normalizados).

## Archivos por capa

| Capa | Archivo | Cambio |
|---|---|---|
| shared | `schemas/vehicles.ts` | `export` de `vehicleFieldsSchema`. |
| shared | `schemas/schedules.ts` | `export` de `scheduleFieldsSchema`, `hasScheduleInterval` (renombre de `hasInterval`) y `SCHEDULE_INTERVAL_REQUIRED`. |
| shared | `schemas/fuel-logs.ts` | `export` de `fuelLogFieldsSchema`. |
| shared | `domain/files.ts` | `attachmentFileNameSchema = z.string().refine(n => Array.from(n).length <= MAX_FILE_NAME_LENGTH)`. |
| shared | `schemas/data-export.ts` | Entidades derivadas (arriba). Quita el comentario «No length limits…». Sin `.max(`/`.length(` (R11). Tipos `DataExport*` sin cambio de forma. |
| shared | `domain/data-export-builder.ts` | **Deja de hacer `dataExportSchema.parse`** (R17). Construye el documento tipado `DataExport` a mano y `channelOf` copia solo las claves de config de su tipo (R18). |
| shared | `schemas/data-import.ts` | Comentario de `skipped.notificationChannels`: solo canales que necesitan token. |
| api | `modules/data-import/service.ts` | Sin cambios de flujo: `parseDocument` ya responde 400 con `errors[].path` (máx. 20) **antes** de guardar ficheros o abrir la transacción (R12, R13). `channelRow` se queda como segunda barrera (gotify sin token → omitido, R14); se actualiza su comentario. |
| web | — | Sin cambios: `data-section.tsx` ya muestra el `detail` del 400 y el aviso de canales omitidos dice «necesita un token». |
| tests | ver `tasks.md` | |

Sin cambios de BD ni migración. Sin cambios de contrato HTTP salvo el comportamiento de canales:

| `POST /api/me/import` | Antes | Ahora |
|---|---|---|
| Campo fuera de límites (cualquier entidad) | 201 (se guardaba) | **400** `errors[{ path, message }]`, nada escrito |
| Canal con URL `file:`/credenciales/topic inválido | 201, omitido en `skipped` | **400** con `notificationChannels.<i>.config.<campo>` |
| Canal `hasToken: true` o `gotify` sin token | omitido en `skipped` | igual |

## Riesgo principal: zips antiguos con datos que hoy no pasarían

**Análisis.** `git log` de `packages/shared/src/schemas/`: cada límite de creación existe desde el commit que introdujo su entidad (v0.1.0–v0.3.0) y ninguno se ha endurecido (solo `odometerReminderWeekday` se relajó a `nullable`). Todas las vías de escritura validan con los esquemas de creación: API, modo local (`parseInput(create…)`) e import CSV (`csv-import/parse.ts`). Por tanto, un zip legítimo de cualquier versión publicada pasa, salvo:

1. **Precio de repostaje calculado.** `resolveFuelPrices` calcula el precio que falta sin tope: `quantity: 10000` + `pricePerUnit: 1e9` guarda `totalPrice: 1e13`. La API lo acepta pero el zip estricto lo rechaza.
2. **Datos que entraron por un zip manipulado** antes de esta feature, o editados a mano en la BD.

**Decisión:** el import es **estricto sin excepciones** (400 con la ruta) y el **export nunca falla**:

- El builder deja de validar con el esquema (hoy un `parse` estricto haría que el export de esas cuentas diese 500 y el usuario perdiera su copia de seguridad). El export sale igual; si algo no pasa, el import dice exactamente qué campo (`vehicles.0.fuelLogs.3.totalPrice`) y el usuario lo corrige en el origen y reexporta.
- Las pruebas que ya comprueban `dataExportSchema.safeParse(export)` en API, shared y modo local siguen garantizando que el export de datos normales reimporta.

## Alternativas descartadas

- **Copiar los `.max(n)` en `data-export.ts`** (o exportar constantes `VEHICLE_MAKE_MAX`…): duplica o dispersa los límites; un cambio en creación no llegaría al zip. Derivar del propio esquema lo hace imposible de desincronizar.
- **Un único esquema estricto también en el builder** (mantener el `parse`): el export fallaría con 500 en cuentas con el caso 1 o 2 de arriba.
- **Modo tolerante según `appVersion` del zip:** `appVersion` es editable; un zip manipulado se declararía antiguo y saltaría los límites.
- **Recortar/encajar valores fuera de rango:** cambia datos sin avisar; el usuario no sabría qué se alteró.
- **Mantener canales inválidos como «omitidos»:** contradice el criterio «400 en cualquier entidad» y oculta un zip manipulado.

## Decisiones a validar (Gate 1)

1. **Canales con config inválida → 400** en vez de omitirse (cambia R18 de `data-import-api`; se reescribe el test `skips channels whose config is no longer valid`). `hasToken: true` y `gotify` sin token se siguen omitiendo.
2. **Import estricto sin modo legacy**, export sin validación (R17). Un export con el caso 1 no se reimporta hasta corregir el repostaje.
3. **Repostajes: ambos precios ≤ 1 000 000 000** (como al enviar los dos). Topar el precio calculado al crear queda fuera de alcance (posible feature aparte).
4. **`originalName` > 255 code points → 400**, aunque la subida normal lo recorta: el export nunca lo produce, así que solo lo trae un zip manipulado. El import sigue pasando `sanitizeFileName` (quita rutas).

## Otros riesgos

- **Fixtures de tests existentes** (`schemas/data-export.test.ts`, `domain/data-export-builder.test.ts`, `apps/api/test/data-import.test.ts`, `data-export.test.ts`, `apps/web/src/lib/data-source/local/local-export.test.ts`, `features/mobile/local-mode.test.tsx`) pueden tener valores que ahora no pasan (p. ej. `quantity: 0`, `cost: 0`). Se corrigen los fixtures, nunca se relaja el esquema.
- **Orden de issues:** con `.refine` anidado (programaciones) y `superRefine` de integridad, zod puede no ejecutar la integridad si hay errores de campo; ya pasa hoy y el test `rejects an invalid document` lo cubre.
- **Coste:** las transformaciones añaden trabajo por campo; con `data.json` ≤ 32 MiB es despreciable. Ningún test previsto es pesado en CPU: son unos pocos uploads por `app.inject()` y tablas pequeñas en Vitest.

## Fuera de alcance

- Topar precios calculados o cualquier cambio en los esquemas de creación.
- Mostrar en la web los `errors[]` del 400 campo a campo.
- Nueva versión de `formatVersion` (no hay cambio de forma).
