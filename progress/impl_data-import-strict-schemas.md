# Implementación — data-import-strict-schemas (#98)

Rama `feat/data-import-strict-schemas`. Sin commits (los hace el leader tras Gate 2). Sin cambios de BD ni de web.

## Cambios por archivo

| Archivo | Cambio |
|---|---|
| `packages/shared/src/schemas/vehicles.ts` | `export` de `vehicleFieldsSchema` (con comentario). |
| `packages/shared/src/schemas/schedules.ts` | `export` de `scheduleFieldsSchema`, `SCHEDULE_INTERVAL_REQUIRED` y `hasScheduleInterval` (renombre de `hasInterval`). `createMaintenanceScheduleSchema` no cambia. |
| `packages/shared/src/schemas/fuel-logs.ts` | `export` de `fuelLogFieldsSchema`. |
| `packages/shared/src/domain/files.ts` | `attachmentFileNameSchema`: `z.string().refine(Array.from(n).length <= MAX_FILE_NAME_LENGTH)` (code points). Primer import de `zod` en `domain/`, como pedía el design. |
| `packages/shared/src/schemas/data-export.ts` | Entidades derivadas: `vehicleFieldsSchema.required().extend(...)`, `createOdometerReadingSchema.extend(...)`, `scheduleFieldsSchema.required().extend(...).refine(hasScheduleInterval, ...)`, `createMaintenanceRecordSchema.required().extend(...)`, `fuelLogFieldsSchema.required().extend(...)`, `createExpenseSchema.required().extend(...)`, `createVehicleDocumentSchema.required().extend(...)`; adjunto con `originalName: attachmentFileNameSchema`; canales con `ntfy/gotify/webhookConfigSchema.omit({ token: true })` y `appriseConfigSchema`; ajustes con `userSettingsSchema` (ya estaba). Quitados el comentario «No length limits…» y `nonNegativeIntSchema`. Sin `.max(`/`.length(`. Se mantienen `.default([])` de `expenses`/`documents` y `checkIntegrity`. |
| `packages/shared/src/domain/data-export-builder.ts` | Sin `dataExportSchema.parse`: el documento `DataExport` se construye a mano (ajustes copiados clave a clave, para conservar el quitado de claves ajenas que hacía `parse`). `channelOf` copia solo las claves de `CHANNEL_CONFIG_KEYS[type]` (las del esquema de creación sin `token`). |
| `packages/shared/src/schemas/data-import.ts` | Comentario de `skipped.notificationChannels`: solo canales que necesitan token. |
| `apps/api/src/modules/data-import/service.ts` | Solo el comentario de `channelRow` (segunda barrera: gotify sin token → omitido). Sin cambios de flujo. |
| `packages/shared/src/schemas/data-export.test.ts` | T5, T6 (16 casos `it.each`), T7. |
| `packages/shared/src/domain/data-export-builder.test.ts` | T8 (dos tests). |
| `apps/api/test/data-import.test.ts` | T9, T10 (dos tests que sustituyen a `skips channels whose config is no longer valid`), T11; fixture de `reports vehicles matching by plate or VIN` (T4). |
| `specs/data-import-strict-schemas/tasks.md` | T1–T13 marcadas. |
| `progress/current.md` | Bitácora. |

## Trazabilidad

| R | Test(s) |
|---|---|
| R1 | `packages/shared/src/schemas/data-export.test.ts` › `accepts every field at its create limit`; › `rejects a value past its create limit in each entity` › `vehicle make of 61`, `vehicle year 2101`; `apps/api/test/data-import.test.ts` › `rejects a value past its create limit in any entity` (`vehicles.0.make`) |
| R2 | `data-export.test.ts` › `accepts every field…`; › `rejects…` › `reading value 10 000 000`; API › `rejects a value past… any entity` (`odometerReadings.0.value`) |
| R3 | `data-export.test.ts` › `accepts every field…`; › `rejects…` › `schedule warnDays 366`, `schedule without intervals`; API › `rejects a value past… any entity` (`maintenanceSchedules.0.warnDays`) |
| R4 | `data-export.test.ts` › `accepts every field…`; › `rejects…` › `maintenance title of 121`; API › `rejects a value past… any entity` (`maintenanceRecords.0.title`) |
| R5 | `data-export.test.ts` › `accepts every field…` (255 code points con emojis); › `rejects…` › `attachment originalName of 256 code points`; API › `rejects a value past… any entity` (`attachments.0.originalName`) |
| R6 | `data-export.test.ts` › `accepts every field…`; › `rejects…` › `fuel quantity 0`, `fuel quantity 10 001`, `fuel pricePerUnit 1e9 + 1`; API › `rejects a value past… any entity` (`fuelLogs.0.quantity`) |
| R7 | `data-export.test.ts` › `accepts every field…`; › `rejects…` › `expense cost 0`; API › `rejects a value past… any entity` (`expenses.0.cost`) |
| R8 | `data-export.test.ts` › `accepts every field…`; › `rejects…` › `document notes of 2001`; API › `rejects a value past… any entity` (`documents.0.notes`) |
| R9 | `data-export.test.ts` › `accepts every field…` (weekday 6, hora 23); › `rejects…` › `settings reminderHour 24`; API › `rejects a value past… any entity` (`settings.reminderHour`) |
| R10 | `data-export.test.ts` › `accepts every field…` (URL de 2048, `topic`/`key` de 64, `tag` de 128); › `rejects…` › `ntfy serverUrl file:///x`, `webhook url with credentials`, `ntfy topic ../x`; API › `rejects channels whose config fails the create schema` |
| R11 | `data-export.test.ts` › `declares no limits of its own` |
| R12 | API › `rejects a value past its create limit in any entity`; › `rejects channels whose config fails the create schema` |
| R13 | Los mismos dos tests (`expectRejected(..., snapshot)`: sin filas ni ficheros nuevos; el zip lleva foto y adjuntos válidos) |
| R14 | API › `skips channels that need a token` (`hasToken: true` y gotify con token colado → `skipped: 2`; webhook con token colado se importa sin él) |
| R15 | API › `round-trips an export with every field at its maximum` |
| R16 | API › `imports a v1 zip without expenses`, `imports a v1 zip without documents`; `data-export.test.ts` › `defaults expenses to an empty array in a v1 document`, `defaults documents to an empty array in a v1 document` (sin cambios, en verde) |
| R17 | `packages/shared/src/domain/data-export-builder.test.ts` › `builds the document of rows past the create limits` |
| R18 | `data-export-builder.test.ts` › `drops unknown channel config keys`; › `never includes a channel token` (existente) |

## `pnpm harness --full`

```
[OK]    109 features: 103 done, 5 pending, 0 spec_ready, 0 blocked
[OK]    Feature activa: #98 data-import-strict-schemas (in_progress)
[OK]    Rama actual: feat/data-import-strict-schemas
[OK]    pnpm lint
[OK]    pnpm typecheck
packages/shared  Test Files 43 passed, Tests 348 passed
packages/db      Test Files 1 passed,  Tests 3 passed
apps/api         Test Files 56 passed, Tests 856 passed (18.7 s)
apps/web         Test Files 129 passed, Tests 1012 passed (20.1 s)
apps/mobile      tests 32, pass 32
[OK]    pnpm test
[OK]    Arnés en verde.
```

No se ha lanzado nada pesado en CPU: solo la suite normal una vez (más pasadas sueltas de los ficheros tocados).

## Desviaciones y notas

- **Ningún esquema relajado.** El único fixture existente que dejó de pasar fue la aserción de `reports vehicles matching by plate or VIN`: la matrícula `'1234 abc'` del zip ahora se guarda como `'1234 ABC'`, porque el import aplica la normalización de creación (`plate` a mayúsculas), como prevé el design (§ Normalización). El emparejamiento por matrícula sigue probándose (el espacio frente a `1234-ABC`).
- **`channelOf` usa un `as DataExportNotificationChannel`** (no `any`): la config guardada es `Record<string, unknown>` y el export ya no la valida (R17). El import la revalida con el esquema estricto.
- **Ajustes en el builder copiados clave a clave**: no estaba en el design de forma explícita, pero sin el `parse` hace falta para no volcar claves ajenas que traiga el objeto de ajustes (el `parse` las quitaba). Mismo resultado que antes.
- **T11, nombre de 255 code points en ASCII**: el helper multipart del test escribe `filename="…"` y busboy lo lee como latin1, así que un nombre con emojis llegaría corrupto a la subida. Los emojis (255 code points, 506 unidades UTF-16) se cubren en T5 y T6 directamente contra el esquema.
- **T6, adjunto**: no hay esquema zod de creación para el nombre; el contraste es la subida normal (`sanitizeFileName` no conserva un nombre de 256 code points).
- **T9 incluye un documento**: el usuario sembrado no tiene documentos, así que el caso de documento añade uno (sin adjuntos) con `notes` de 2001 al zip.

## Cambios de Gate 2

- `packages/shared/src/schemas/data-export.ts`: nuevo export `channelExportConfigSchemas` (`ntfy`/`gotify`/`webhook` con `.omit({ token: true })`, `apprise` tal cual porque no tiene `token`), con `satisfies Record<NotificationChannelType, z.ZodObject>` para que un tipo nuevo de canal sin entrada no compile. `notificationChannelExportSchema` usa esos mismos esquemas: una sola fuente para el export y el import.
- `packages/shared/src/domain/data-export-builder.ts`: eliminado `CHANNEL_CONFIG_KEYS` escrito a mano; `channelOf` recorre `Object.keys(channelExportConfigSchemas[row.type].shape)`. Una clave nueva en el esquema de creación entra en el export sin tocar el builder.
- El `as DataExportNotificationChannel` se mantiene: la config guardada es `Record<string, unknown>` y quitarlo exigiría validarla (lo que R17 descarta). En su lugar, un test detecta el desajuste.
- `packages/shared/src/domain/data-export-builder.test.ts`:
  - `exports the config keys of each create schema without the token`: por cada tipo, una fila con todas las claves del esquema de creación (comprueba que el fixture las cubre todas contra `ntfyConfigSchema.shape` etc., así que una clave nueva obliga a ampliarlo); las claves exportadas son las del esquema de creación sin `token`, y el documento pasa `dataExportSchema`. Se compara con los esquemas de `notification-channels.ts` directamente, no con `channelExportConfigSchemas`, para que no sea tautológico.
  - `drops unknown settings keys`: ajustes con `ownerId` y `extra` → `document.settings` igual a `DEFAULT_USER_SETTINGS` y sin rastro en el JSON.

Trazabilidad añadida: R18 → `packages/shared/src/domain/data-export-builder.test.ts` › `exports the config keys of each create schema without the token`, `drops unknown settings keys`.

`pnpm harness --full` tras los cambios: lint, typecheck y test en verde (shared 350 tests, api 856, web 1012, db 3). «Arnés en verde».
