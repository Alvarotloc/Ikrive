# Review — #98 data-import-strict-schemas

**Veredicto:** APPROVED

Revisado: `git diff main...HEAD` (solo spec y `feature_list.json`), `git diff` sin commitear (13 ficheros) y `git status --porcelain` (único nuevo sin trackear: `progress/impl_data-import-strict-schemas.md`). `pnpm harness --full` lanzado una vez por el reviewer: **EXIT 0** (shared 348, db 3, api 856, web 1012, mobile 32).

## Trazabilidad requirements ↔ tests

- R1: [x] `packages/shared/src/schemas/data-export.test.ts` › `accepts every field at its create limit` (vehículo con cada campo en su máximo → `success` y `data` igual al input) + `rejects…` › `vehicle make of 61`, `vehicle year 2101` (ruta exacta y `createVehicleSchema` rechaza el mismo valor); `apps/api/test/data-import.test.ts` › `rejects a value past its create limit in any entity` (`vehicles.0.make`).
- R2: [x] mismo par shared (`reading value 10 000 000`, ruta `vehicles.0.odometerReadings.0.value`) + caso API.
- R3: [x] shared `schedule warnDays 366` y `schedule without intervals` (ruta `…intervalMonths`, la del refine compartido) + caso API `maintenanceSchedules.0.warnDays`.
- R4: [x] shared `maintenance title of 121` + caso API `maintenanceRecords.0.title`.
- R5: [x] shared: 255 code points con emojis aceptado (con `expect(Array.from(longName)).toHaveLength(255)`), 256 rechazado y contraste con `sanitizeFileName`; API `…attachments.0.originalName`.
- R6: [x] shared `fuel quantity 0`, `10 001`, `pricePerUnit 1e9 + 1` (contrastados con `createFuelLogSchema`) + API `fuelLogs.0.quantity`.
- R7: [x] shared `expense cost 0` + API `expenses.0.cost`.
- R8: [x] shared `document notes of 2001` + API (documento añadido al zip con `notes` 2001).
- R9: [x] shared `settings reminderHour 24` + API `settings.reminderHour`; máximos 6/23 en `accepts every field…`.
- R10: [x] shared: URL de 2048, `topic`/`key` 64, `tag` 128 aceptados; `file:///x`, credenciales y `../x` rechazados con ruta `notificationChannels.0.config.<campo>` y contrastados con `createNotificationChannelSchema`; API `rejects channels whose config fails the create schema`.
- R11: [x] `data-export.test.ts` › `declares no limits of its own` (lee el fuente y afirma que no contiene `.max(` ni `.length(`). Comprobado a mano: los únicos límites inline del módulo son los propios del zip previstos en el design (`exportIdSchema` regex, `size` `.min(0)`, `appVersion` `.min(1)` preexistente).
- R12: [x] API `rejects a value past its create limit in any entity`: por cada una de las 10 entidades, 400 vía `expectRejected` y `errors[].path` contiene la ruta exacta; `rejects channels whose config fails…` afirma la lista exacta de 4 rutas.
- R13: [x] los mismos tests comparan `snapshot(db, dataDir)` con el previo a todos los casos (el zip lleva foto y adjuntos válidos). Confirmado en `service.ts:418`: `parseDocument` se ejecuta antes de `storeFile` y de `repo.insert`.
- R14: [x] API `skips channels that need a token`: `hasToken: true` y gotify con token colado → `skipped.notificationChannels: 2`; webhook con token colado se importa y la fila no lleva token.
- R15: [x] API `round-trips an export with every field at its maximum`: A crea por la API todas las entidades en máximo (incluidos 3 canales y 2 adjuntos), el export valida con `dataExportSchema`, B importa → 201 con recuentos, y `normalize(export B) == normalize(export A)` (solo sustituye ids y quita `exportedAt`, así que los valores se comparan sin cambios).
- R16: [x] `imports a v1 zip without expenses|documents` (API) y `defaults expenses|documents to an empty array in a v1 document` (shared), sin cambios y en verde; `.default([])` conservado en `data-export.ts`. Ningún campo que antes fuese opcional en el zip pasa a obligatorio (el único opcional previo, `tag` de apprise, sigue opcional en `appriseConfigSchema`).
- R17: [x] `data-export-builder.test.ts` › `builds the document of rows past the create limits`: `totalPrice: 1e13` y título de 200 → el builder no lanza, conserva los valores, y `safeParse` falla con esas dos rutas.
- R18: [x] `data-export-builder.test.ts` › `drops unknown channel config keys` (los 4 tipos con `token`, `extra`, `ownerId` → config exacta por tipo y el JSON no contiene ninguno) + `never includes a channel token` (existente).

## Tasks

- T1..T13: [x]

## Checkpoints

- C1: [x] harness exit 0; una sola feature activa (#98 `in_progress`); rama `feat/data-import-strict-schemas`.
- C2: [x] spec completo; EARS con tabla que cubre los 6 acceptance; tasks todas `[x]`; cada R con test leído.
- C3: [x] el diff solo toca los ficheros de la tabla del design, los tests previstos y `progress/`. Sin refactors ajenos (el renombre `hasInterval` → `hasScheduleInterval` está en el design).
- C4: [x] sin cambios de rutas/BD/web; los esquemas siguen en `@ikrive/shared`; errores como `BadRequestError` (RFC 7807); lógica en `packages/shared` con tests unitarios. Propiedad: no aplica (sin endpoints nuevos).
- C5: [x] sin `any` ni `@ts-ignore` (hay un `as DataExportNotificationChannel`, ver avisos); fechas `YYYY-MM-DD` sin cambios; sin `console.log` ni TODOs.
- C6: [x] harness `--full` verde; tests con resultados concretos sobre SQLite en memoria vía `createTestApp`, sin mocks de BD; sin UI → sin capturas.
- C7: [x] `impl_…md` con archivos, mapa R→test y salida; `current.md` describe la sesión; `docs/PLAN.md` no cambia (no cierra fase ni cambia decisiones).

## Hallazgos

Ninguno bloqueante. Puntos que se pidieron revisar:

1. **Límites no duplicados:** cada entidad deriva de su esquema de creación (`vehicleFieldsSchema.required()`, `createOdometerReadingSchema.extend`, `scheduleFieldsSchema.required()…refine(hasScheduleInterval)`, `createMaintenanceRecordSchema.required()`, `fuelLogFieldsSchema.required()`, `createExpenseSchema.required()`, `createVehicleDocumentSchema.required()`, configs `.omit({ token: true })`, `userSettingsSchema`, `attachmentFileNameSchema` con `MAX_FILE_NAME_LENGTH`). Las claves que el export redefine con `.extend` (`scheduleId`, `odometerReadingId`, `id`) son las diferencias legítimas del design.
2. **400 antes de escribir:** `parseDocument` (`apps/api/src/modules/data-import/service.ts:418`) va antes de `hasImport`, `checkSettings`, la escritura de ficheros y la transacción, para todas las entidades a la vez.
3. **Builder sin `parse`:** cada entidad (vehículo, lectura, programación, mantenimiento, adjunto, repostaje, gasto, documento) se construye campo a campo, así que las columnas extra de las filas (`ownerId`, `vehicleId`, `storageKey`, `entityId`…) no se vuelcan; el test existente `drops owner ids and storage keys` sigue en verde. Ajustes copiados clave a clave (tipado `DataExport` obliga a todas las claves). Canales limitados a `CHANNEL_CONFIG_KEYS`.
4. **Desviaciones declaradas:** las tres son aceptables. La normalización de matrícula está prevista en design § Normalización; el `as` no es `any` y el import revalida; T11 con nombre ASCII está justificado (busboy/latin1) y los emojis quedan cubiertos en T5/T6 contra el esquema.

## Avisos para el humano (no bloquean)

- `CHANNEL_CONFIG_KEYS` (`packages/shared/src/domain/data-export-builder.ts`) repite a mano los nombres de clave de las configs (no los límites). Si un tipo de canal gana una clave nueva, el export la dejaría fuera en silencio hasta que se actualice la lista. Se podría derivar de `ntfyConfigSchema.shape` etc. sin `token`.
- El `as DataExportNotificationChannel` de `channelOf` hace que TypeScript no detecte un desajuste entre la lista de claves y el tipo del documento. Es una consecuencia aceptada de R17.
- Un zip con matrículas o VIN en minúsculas (datos antiguos o editados a mano) se importa ahora en mayúsculas sin avisar. Es lo que dice el design, pero cambia lo que el usuario ve.
- En T9, `Object.assign(seat(d).odometerReadings[0] ?? {}, …)`: si el seed perdiese esa fila, el caso mutaría un objeto suelto. Aun así fallaría, porque se comprueba la ruta, así que no da falsos verdes.
- Ningún test del builder cubre que los ajustes con claves extra se descarten. Hoy lo garantiza la copia explícita más el tipado.
- Decisión 2 de Gate 1, ya aceptada: una cuenta con un precio de repostaje calculado > 1e9 exporta bien pero no puede reimportar hasta que lo corrija (#109 `fuel-computed-price-cap` en el backlog).

## Cambios requeridos

Ninguno.

---

## Segunda revisión (Gate 2)

**Veredicto:** APPROVED

### Alcance de los cambios
- Desde la primera revisión solo han cambiado `packages/shared/src/schemas/data-export.ts`, `packages/shared/src/domain/data-export-builder.ts`, `packages/shared/src/domain/data-export-builder.test.ts`, `specs/data-import-strict-schemas/tasks.md` (T14) y `progress/`. Lo comprobé con las fechas de modificación frente a las de este fichero. El resto del diff es el que ya se aprobó. No hay cambios ajenos.
- `CHANNEL_CONFIG_KEYS` ya no aparece en `apps/` ni en `packages/`.

### Cambio 1: las claves de config salen de los esquemas
- [x] `data-export.ts`: `channelExportConfigSchemas` se construye con `ntfyConfigSchema`, `gotifyConfigSchema` y `webhookConfigSchema` usando `.omit({ token: true })`. `appriseConfigSchema` va tal cual porque no tiene `token`. El `satisfies Record<NotificationChannelType, z.ZodObject>` impide compilar si se añade un tipo de canal sin su entrada. `notificationChannelExportSchema` usa estos mismos esquemas, así que el export y el import tienen una sola fuente.
- [x] `data-export-builder.ts` › `channelOf` recorre `Object.keys(channelExportConfigSchemas[row.type].shape)` y copia solo las claves que existen en la fila. `hasToken` sale de `row.config.token`. Nada se ha escrito a mano.
- [x] El test `exports the config keys of each create schema without the token` no es circular. Compara con los esquemas de creación de `notification-channels.ts` y no con `channelExportConfigSchemas`. Además comprueba primero que el fixture cubre todas las claves de cada `shape` de creación. Detecta desajustes reales:
  - Si se omite por error una clave en `channelExportConfigSchemas` (p. ej. `tag` de apprise), el builder deja de exportarla y la aserción de claves falla.
  - Si el builder vuelve a una lista a mano y el esquema de creación gana una clave, falla primero la comprobación del fixture, que obliga a ampliarlo, y después la de claves exportadas.
  - Si se cuela el `token`, la aserción falla porque las claves esperadas lo filtran.
  - Por último comprueba que el documento pasa `dataExportSchema`.

### Cambio 2: los ajustes con claves extra se descartan
- [x] `drops unknown settings keys`: con `ownerId` y `extra` añadidos a `DEFAULT_USER_SETTINGS`, comprueba que `document.settings` es igual a `DEFAULT_USER_SETTINGS` y que el JSON no contiene `stray` ni `owner-1`. Afirma el resultado concreto.

### Trazabilidad
- R18: [x] lo cubren los tests anteriores (`drops unknown channel config keys` y `never includes a channel token`) y los dos nuevos de arriba.
- Respecto a la primera revisión no hay regresiones en R1–R17.

### Tasks y checkpoints
- T1..T14: [x]
- C1–C7: [x], sin cambios respecto a la primera revisión. El `as DataExportNotificationChannel` sigue ahí y está justificado en `impl_…md`. Ahora lo compensa un test.

### Arnés
- `pnpm harness --full` termina con exit 0. Totales: shared 350 tests, api 856, web 1012, db 3. Mensaje final: «Arnés en verde».

### Avisos (no bloquean)
- Los avisos 1 (lista a mano) y 5 (falta de test de ajustes) de la primera revisión quedan resueltos. El aviso 2 (`as`) queda mitigado por el test nuevo. Los demás siguen igual.

### Cambios requeridos
Ninguno.
