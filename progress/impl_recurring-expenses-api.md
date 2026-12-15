# Implementación — recurring-expenses-api (#120)

Rama `feat/recurring-expenses-api`. Tasks T1–T21 marcadas en `specs/recurring-expenses-api/tasks.md`. Sin commits.

## Cambios por archivo

### Base de datos
- `packages/db/src/schema/expenses.ts`: columnas `recurrenceMonths` (integer), `recurrenceEndDate` y `recurrenceLastDate` (text), nullable y sin default.
- `packages/db/migrations/0018_recurring_expenses.sql` y `meta/0018_snapshot.json`, `meta/_journal.json`: generados con `pnpm db:generate --name recurring_expenses` (tres `ALTER TABLE … ADD`).

### Shared
- `packages/shared/src/domain/recurring-expenses.ts` (nuevo, exportado en `index.ts`): `RECURRENCE_MAX_MONTHS`, `RECURRING_EXPENSES_MAX_PER_RUN`, `RecurrenceRule`, `recurrenceOccurrence`, `nextRecurrenceDate`, `pendingRecurrences`, `recurrenceCutoff`, `resolveRecurrenceWatermark`, `recurringExpenseDedupeKey` y `recurringExpenseNotification`. El bucle empieza en la ocurrencia del mismo mes que la fecha buscada (las anteriores caen en meses anteriores), así no recorre todo el historial.
- `packages/shared/src/enums.ts`: `'expense_recurring_created'` en `NOTIFICATION_TYPES`.
- `packages/shared/src/schemas/expenses.ts`: `expenseFieldsSchema` exportado sin cambios; `recurrenceMonthsSchema` (entero 1–120); `createExpenseSchema = expenseFieldsSchema.extend({ recurrenceMonths?, recurrenceEndDate? })`, `updateExpenseSchema = createExpenseSchema.partial()`; `expenseSchema` con `recurrenceMonths`, `recurrenceEndDate` y `nextRecurrenceDate`.
- `packages/shared/src/schemas/admin.ts`: `'recurring-expenses'` en `JOB_NAMES` y en `notificationJobSummarySchema`.
- `packages/shared/src/schemas/data-export.ts`: `expenseExportSchema = expenseFieldsSchema.required().extend({ id, recurrenceMonths, recurrenceEndDate, recurrenceLastDate (todos .nullable().default(null)), createdAt, updatedAt }).refine(fin ≥ fecha, path recurrenceEndDate)`.
- `packages/shared/src/domain/data-export-builder.ts`: el mapeo explícito añade los tres campos.

### API
- `apps/api/src/db/client.ts`: tipo `Tx` (callback de `db.transaction`).
- `apps/api/src/modules/expenses/service.ts`: `toDto` añade `nextRecurrenceDate` y quita la marca; `create`/`update` calculan fecha, intervalo y fin resultantes, normalizan (sin intervalo → fin null), validan fecha futura y fin ≥ fecha (400 `Validation failed` con `errors[{ path: 'recurrenceEndDate' }]`) y guardan la marca de `resolveRecurrenceWatermark` con `todayIn(settings.timezone)`.
- `apps/api/src/modules/expenses/repository.ts`: `listRecurringForActiveVehicles()`, `findSeries(tx, id)`, `advanceWatermark(tx, id, from, to)` (`UPDATE … WHERE id = ? AND recurrence_months IS NOT NULL AND recurrence_last_date IS ?`, devuelve `changes === 1`) e `insertCopies(tx, rows)`.
- `apps/api/src/modules/notifications/repository.ts`: acepta `Db | Tx`, para guardar las notificaciones en la transacción del job.
- `apps/api/src/jobs/recurring-expenses.job.ts` (nuevo): `RECURRING_EXPENSES_CRON`, `readRecurringExpenses`, `applyRecurringExpenses` (transacción `behavior: 'immediate'`: relectura, pendientes sobre la marca actual, marca condicional, copias y notificaciones), `runRecurringExpenses` (dispatch fuera de la transacción) y `startRecurringExpensesJob`.
- `apps/api/src/jobs/reminders.job.ts`: exporta `atReminderTime`.
- `apps/api/src/jobs/registry.ts`: entrada `'recurring-expenses'`.
- `apps/api/src/server.ts`: import dinámico, arranque con `REMINDERS_ENABLED` y `stop()` al cerrar.
- `apps/api/src/modules/notification-channels/messages.ts`: «Gasto recurrente registrado» / «Recurring expense added».
- `apps/api/src/modules/data-import/service.ts`: `buildPlan` copia los tres campos.

### Modo local
- `apps/web/src/lib/data-source/local/expenses.ts`: mismo `toDto`, normalización, marca (`localToday`) y 400 que la API.
- `apps/web/src/lib/data-source/local/recurring-expenses.ts` (nuevo): `generateLocalRecurringExpenses(tx, today, now)`; columnas una a una (plugin del dispositivo); marca condicional por simetría.
- `apps/web/src/lib/data-source/local/notifications.ts`: `generateLocalReminders` llama a la generación dentro de la hora de aviso y guarda copias y notificaciones en una sola `db.transaction`.
- `apps/web/src/lib/data-source/local/vehicles.ts`: el filtro `activeVehicle` se mueve aquí desde `notifications.ts` (lo usan los dos módulos; evita una importación circular).

### Web
- `apps/web/src/i18n/locales/{es,en}.json`: `notifications.types.expense_recurring_created`.
- Fixtures `Expense` en `features/expenses/{expense-form.test.tsx,expenses-section.test.tsx,expenses.test.ts,form.test.ts}`: `recurrenceMonths`, `recurrenceEndDate`, `nextRecurrenceDate` a null.
- `apps/web/src/test/csv-import-dataset.ts`: `storedImportRows` selecciona solo las columnas que escribe el import en `expenses`, para que el snapshot de equivalencia grabado antes (`__snapshots__/csv-import-equivalence.json`, sin tocar) siga valiendo.

### Docs
- `docs/PLAN.md` (modelo de `expenses`, job en la fase 4/10 y línea de la fase 10), `docs/self-hosting.md` (`REMINDERS_ENABLED`, job manual y su resumen), `README.md` (lista de jobs del CLI), `CHANGELOG.md` › Unreleased › Added.

### Cambios de Gate 2 (avisos 1 y 2 del review; R27, R28; T22–T24)

- `apps/api/src/modules/expenses/repository.ts`: `update(id, changes, raiseWatermarkTo?)`; `changes` ya no admite `recurrenceLastDate` y, con `raiseWatermarkTo`, la marca se escribe como `max(coalesce(recurrence_last_date, x), x)` en el mismo UPDATE (nunca baja). `advanceWatermark` añade `EXISTS (vehículo activo y dueño no desactivado)` a su condición.
- `apps/api/src/modules/expenses/service.ts`: `update` solo pasa la marca cuando la resuelta difiere de la leída.
- `apps/api/src/jobs/recurring-expenses.job.ts`: comentario de `applyRecurringExpenses` (la serie se salta si el vehículo o el dueño dejaron de estar activos).
- `apps/web/src/lib/data-source/local/expenses.ts`: la misma regla en `update` (marca solo si cambia, con `max` en el UPDATE). La generación local no cambia: lee las series con `activeVehicle` dentro de la misma transacción en la que escribe, y en local no hay cuentas desactivadas.
- Tests: dos nuevos en `apps/api/test/recurring-expenses.test.ts` (con `expensesServiceWithGap`, el servicio real con un `find` que ejecuta el job justo después de leer) y uno en `local-data-source.test.ts` (base de datos cuyo callback mueve la marca justo después de la lectura del gasto).
- Spec: R27 y R28 en `requirements.md` (citando Gate 2) y T22–T24 en `tasks.md`.

## Trazabilidad

| R | Archivo › test |
|---|---|
| R1 | `apps/api/test/expenses.test.ts` › recurrence › stores the recurrence and returns the next date; `packages/shared/src/schemas/expenses.test.ts` › validates the recurrence fields |
| R2 | `apps/api/test/expenses.test.ts` › rejects an invalid recurrence without writing; `packages/shared/src/schemas/expenses.test.ts` › validates the recurrence fields |
| R3 | `apps/api/test/expenses.test.ts` › rejects an invalid recurrence without writing |
| R4 | `apps/api/test/expenses.test.ts` › clears the end date when the recurrence is removed |
| R5 | `packages/shared/src/domain/recurring-expenses.test.ts` › returns the next date after the watermark and within the end date; `apps/api/test/expenses.test.ts` › stores the recurrence and returns the next date |
| R6 | `packages/shared/src/domain/recurring-expenses.test.ts` › computes occurrences from the anchor without month-end drift |
| R7 | `apps/api/test/recurring-expenses.test.ts` › creates the due occurrence as a copy and moves the watermark |
| R8 | `apps/api/test/recurring-expenses.test.ts` › creates each occurrence once across runs, even after deleting a copy |
| R9 | `apps/api/test/recurring-expenses.test.ts` › catches up missed occurrences up to today, capped per run (y reactivación en › skips sold or archived vehicles…); `packages/shared/src/domain/recurring-expenses.test.ts` › lists pending occurrences up to today, capped |
| R10 | `apps/api/test/recurring-expenses.test.ts` › skips sold or archived vehicles, disabled users and owners before their reminder hour |
| R11 | `apps/api/test/recurring-expenses.test.ts` › notifies each created expense in-app and through the channels; `packages/shared/src/domain/recurring-expenses.test.ts` › builds the recurring expense notification |
| R12 | `apps/api/test/recurring-expenses.test.ts` › notifies each created expense in-app and through the channels (es/en y canal que falla) |
| R13 | `apps/api/test/recurring-expenses.test.ts` › stops generating when the recurrence is removed or the series deleted, keeping the copies |
| R14 | `apps/api/test/recurring-expenses.test.ts` › applies series edits only to future occurrences |
| R15 | `apps/api/test/admin-jobs.test.ts` › runs the recurring expenses job; `apps/api/test/job-cli.test.ts` › runs recurring-expenses from the CLI |
| R16 | `apps/api/test/recurring-expenses.test.ts` › schedules the job hourly only when reminders are enabled |
| R17 | `apps/web/src/lib/data-source/local/local-data-source.test.ts` › expense recurrence › stores the expense recurrence like the API / rejects an invalid expense recurrence without writing / does not backfill when activating or changing a recurrence |
| R18 | `apps/web/src/lib/data-source/local/local-notifications.test.ts` › recurring expenses › creates the due copies and notifies them once when listing the inbox / catches up missed occurrences capped per run / skips inactive vehicles and the time before the reminder hour |
| R19 | `apps/api/test/data-export.test.ts` › exports the expense recurrence; `packages/shared/src/domain/data-export-builder.test.ts` › exports the expense recurrence; `apps/web/src/lib/data-source/local/local-export.test.ts` › exports the expense recurrence |
| R20 | `apps/api/test/data-import.test.ts` › imports the expense recurrence without regenerating past occurrences |
| R21 | `apps/api/test/data-import.test.ts` › imports a v1 zip without recurrence fields; `packages/shared/src/schemas/data-export.test.ts` › defaults the expense recurrence to null in a v1 document |
| R22 | `apps/api/test/data-import.test.ts` › rejects an expense recurrence ending before its date; `packages/shared/src/schemas/data-export.test.ts` › rejects an expense recurrence out of range or ending before its date |
| R23 | `pnpm harness --full` (abajo) |
| R24 | `packages/shared/src/domain/recurring-expenses.test.ts` › computes the cutoff… / resolves the watermark on activation without backfilling; `apps/api/test/expenses.test.ts` › does not backfill when activating a recurrence; `apps/api/test/recurring-expenses.test.ts` › generates only from today on after activating an old expense |
| R25 | `packages/shared/src/domain/recurring-expenses.test.ts` › resolves the watermark when the anchor or interval change; `apps/api/test/expenses.test.ts` › does not backfill when the anchor or interval change |
| R26 | `apps/api/test/recurring-expenses.test.ts` › does not duplicate occurrences when two runs share a stale read / skips a series whose watermark changed between read and write (incluye `advanceWatermark` con una marca no esperada → false) |
| R27 | `apps/api/test/recurring-expenses.test.ts` › does not move back a watermark the job moved while an edit was in flight (el job corre entre la lectura y la escritura del PATCH: con un PATCH que no cambia la marca y con uno que la sube por debajo de la del job; la marca queda en la del job y la siguiente ejecución da `created: 0`, sin copias duplicadas); `apps/web/src/lib/data-source/local/local-data-source.test.ts` › does not move back a watermark moved while an edit was in flight |
| R28 | `apps/api/test/recurring-expenses.test.ts` › skips a series whose vehicle or owner stopped being active between read and write (vehículo archivado, vendido y dueño desactivado tras la lectura → ninguna copia ni notificación y marcas intactas; al desarchivar se crea la pendiente) |

## `pnpm harness --full`

```
[OK]    131 features: 119 done, 11 pending, 0 spec_ready, 0 blocked
[OK]    Feature activa: #120 recurring-expenses-api (in_progress)
[OK]    Rama actual: feat/recurring-expenses-api
[OK]    pnpm lint
[OK]    pnpm typecheck
packages/shared  Test Files 47 passed — Tests 386 passed
packages/db      Test Files 1 passed  — Tests 3 passed
apps/api         Test Files 62 passed — Tests 955 passed
apps/web         Test Files 138 passed — Tests 1090 passed
[OK]    pnpm test
[OK]    Arnés en verde.
```

Sin capturas: el spec no cambia la UI (solo la etiqueta del tipo de notificación). Sin E2E ni pruebas de carga.

## Desviaciones y notas

1. **Error de R3**: se lanza como `AppError(400, 'Validation failed', <mensaje>, [{ path: 'recurrenceEndDate', message }])`, igual que el error calculado de `fuel-logs`, en lugar de `BadRequestError('Validation failed', [...])` literal del design. Así el `title` es `Validation failed` (como el contrato HTTP del design y los 400 de zod) y el `detail` es el mensaje; en local, `problem(400, 'Validation failed', …)` idéntico. Mismo status, mismo `errors`.
2. **`DataExportExpenseRow`** no se derivaba del DTO `Expense` sino del tipo del export (`DataExportVehicle['expenses'][number]`), así que no hizo falta redeclararlo: gana los tres campos al cambiar `expenseExportSchema`. Solo se añadió el mapeo.
3. **Repositorio**: además de `findSeries` y `advanceWatermark` hay `insertCopies(tx, rows)` para no escribir en `expenses` desde el job. `createNotificationsRepository` acepta `Db | Tx` (lo pedía «el repositorio sobre la tx»).
4. **Local**: `generateLocalRecurringExpenses` recibe la `tx` (la abre `generateLocalReminders`) en vez de `db`, que es la alternativa que el design permitía para que copias y notificaciones vayan en la misma transacción. `activeVehicle` se movió a `local/vehicles.ts`.
5. **Snapshot del import CSV local**: no se regeneró; `storedImportRows` deja fuera las columnas de recurrencia (siempre null en un gasto importado). El test de la API (`csv-import.test.ts`) sí afirma que quedan a null.
6. Mover la marca de una serie actualiza su `updatedAt` (el `$onUpdateFn` de la columna), como cualquier `UPDATE` de la tabla. No lo pide ni lo prohíbe el spec; lo señalo por si el reviewer prefiere conservarlo.
7. `RECURRENCE_MAX_MONTHS` vive en `domain/recurring-expenses.ts` (como dice el design) y el esquema lo importa de ahí.
