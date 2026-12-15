# Tasks — recurring-expenses-api

## Shared y base de datos

- [x] T1 — Columnas `recurrenceMonths`, `recurrenceEndDate`, `recurrenceLastDate` en `packages/db/src/schema/expenses.ts` + `pnpm db:generate --name recurring_expenses` (`0018_recurring_expenses.sql`). Cubre: R1, R7.
- [x] T2 — `packages/shared/src/domain/recurring-expenses.ts` (exportado en `index.ts`) con `recurrenceOccurrence`, `nextRecurrenceDate`, `pendingRecurrences`, `recurrenceCutoff`, `resolveRecurrenceWatermark`, `recurringExpenseDedupeKey`, `recurringExpenseNotification` y las constantes de `design.md`. Cubre: R5, R6, R7, R9, R11, R24, R25.
- [x] T3 — Tests en `packages/shared/src/domain/recurring-expenses.test.ts`:
  - `computes occurrences from the anchor without month-end drift`: ancla 2026-01-31 mensual → 2026-02-28, 2026-03-31, 2026-04-30.
  - `returns the next date after the watermark and within the end date`: sin marca → n = 1; con marca → la primera posterior; tras cambiar el intervalo con marca → primera `ancla + n·nuevo` > marca; fin anterior → null; `recurrenceMonths: null` → null.
  - `lists pending occurrences up to today, capped`: marca y fin respetados, nada > today, orden ascendente, 30 pendientes → 24.
  - `builds the recurring expense notification`: tipo, clave `expense_recurring:<id>:<date>`, título con y sin título del gasto, cuerpo y enlace.
  - `computes the cutoff as the last occurrence strictly before today`: hoy 2026-12-15; ancla 2026-11-15 mensual → null (la de hoy no cuenta); ancla 2026-09-15 → 2026-11-15; ancla 2026-12-15 → null; no serie → null.
  - `resolves the watermark on activation without backfilling`: crear → corte; null → valor con marca conservada anterior al corte → corte; con marca conservada posterior al corte → marca conservada; tras resolverla, `pendingRecurrences` no devuelve fechas < hoy y sí la de hoy.
  - `resolves the watermark when the anchor or interval change`: cambio de intervalo o de `date` → `max(marca, corte nuevo)`, nunca baja; cambio solo de fin/coste → marca intacta; quitar la recurrencia → marca intacta.
  Cubre: R5, R6, R9, R11, R24, R25.
- [x] T4 — `'expense_recurring_created'` en `NOTIFICATION_TYPES`; `expenseFieldsSchema` exportado, campos de recurrencia en `createExpenseSchema`/`updateExpenseSchema` y `recurrenceMonths`, `recurrenceEndDate`, `nextRecurrenceDate` en `expenseSchema` (`packages/shared/src/schemas/expenses.ts`); test `validates the recurrence fields` en `packages/shared/src/schemas/expenses.test.ts` (0, 121, 1.5 → error; null y ausentes → válidos). Cubre: R1, R2.
- [x] T5 — `'recurring-expenses'` en `JOB_NAMES` y en `notificationJobSummarySchema` (`packages/shared/src/schemas/admin.ts`). Cubre: R15.

## API

- [x] T6 — `apps/api/src/modules/expenses/service.ts`: `toDto` con `nextRecurrenceDate` (sin la marca), normalización de R4, marca con `resolveRecurrenceWatermark` y la zona del usuario, y 400 `Validation failed` con `errors[{ path: 'recurrenceEndDate' }]` de R3 en `create` y `update`. Cubre: R1, R3, R4, R5, R24, R25.
- [x] T7 — Tests en `apps/api/test/expenses.test.ts` › `describe('recurrence')`:
  - `stores the recurrence and returns the next date`: POST con `recurrenceMonths: 12, recurrenceEndDate` → 201 con los campos y `nextRecurrenceDate`; GET y lista igual; PATCH del intervalo cambia `nextRecurrenceDate`.
  - `rejects an invalid recurrence without writing`: `recurrenceMonths` 0/121/1.5 → 400 con `errors` en `recurrenceMonths`; fin anterior a la fecha en POST, y en PATCH solo de `date` posterior al fin → 400 con `errors` en `recurrenceEndDate`; la lista no cambia.
  - `clears the end date when the recurrence is removed`: PATCH `recurrenceMonths: null` → `recurrenceEndDate: null`, `nextRecurrenceDate: null`.
  - `does not backfill when activating a recurrence`: POST de un gasto de hace 5 meses mensual → `nextRecurrenceDate` = la ocurrencia ≥ hoy y la marca en BD = el corte; PATCH de null a 1 en un gasto antiguo → igual; quitar y reactivar meses después → marca = `max(conservada, corte)`; una ocurrencia que cae hoy queda como `nextRecurrenceDate`.
  - `does not backfill when the anchor or interval change`: PATCH de `date` o `recurrenceMonths` de una serie → `nextRecurrenceDate` ≥ hoy y la marca no baja.
  Cubre: R1, R2, R3, R4, R5, R24, R25.
- [x] T8 — `listRecurringForActiveVehicles()` en `apps/api/src/modules/expenses/repository.ts`; exportar `atReminderTime` de `reminders.job.ts`; `findSeries` y `advanceWatermark` (condicional); `apps/api/src/jobs/recurring-expenses.job.ts` con `readRecurringExpenses`, `applyRecurringExpenses` (una transacción `immediate` con relectura, marca condicional, copias y notificaciones; se salta la serie si la marca cambió), `runRecurringExpenses` (`dispatch` después) y `startRecurringExpensesJob`. Cubre: R7, R8, R9, R10, R11, R12, R16, R26.
- [x] T9 — Registro en `apps/api/src/jobs/registry.ts`, arranque y parada en `apps/api/src/server.ts` con `REMINDERS_ENABLED`, y textos de `expense_recurring_created` en `apps/api/src/modules/notification-channels/messages.ts`. Cubre: R12, R15, R16.
- [x] T10 — Tests en `apps/api/test/recurring-expenses.test.ts` (nuevo, `NOW` fijo, `createTestDispatcher`, datos por `app.inject`):
  - `creates the due occurrence as a copy and moves the watermark`: copia con mismos campos, fecha de la ocurrencia, sin recurrencia; `nextRecurrenceDate` avanza.
  - `creates each occurrence once across runs, even after deleting a copy`: segunda ejecución → `created: 0`; borrar la copia y ejecutar → `created: 0`.
  - `catches up missed occurrences up to today, capped per run`: simula ejecuciones perdidas retrasando la marca en la BD (o ejecutando con un `now` posterior) → 3 copias ascendentes; 30 pendientes → 24 y luego 6; nada con fecha futura ni posterior al fin.
  - `generates only from today on after activating an old expense`: gasto antiguo al que se pone recurrencia → el job crea solo la ocurrencia de hoy si la hay, ninguna anterior.
  - `does not duplicate occurrences when two runs share a stale read`: `series = readRecurringExpenses(db, NOW)`; `applyRecurringExpenses` dos veces con la misma lista → la primera crea, la segunda `created: 0`; una sola copia y una sola notificación por fecha.
  - `skips a series whose watermark changed between read and write`: lee, mueve la marca en la BD (como otro proceso) y aplica → la serie no crea copias ni notificaciones.
  - `skips sold or archived vehicles, disabled users and owners before their reminder hour`.
  - `notifies each created expense in-app and through the channels`: una notificación por copia con tipo, clave, título (con y sin título), cuerpo y enlace; el canal recibe «Gasto recurrente registrado: …»; si el canal falla, la copia y la notificación quedan guardadas.
  - `stops generating when the recurrence is removed or the series deleted, keeping the copies`.
  - `applies series edits only to future occurrences`: cambiar coste e intervalo tras una copia → la copia no cambia, la siguiente usa el nuevo coste y fecha.
  - `schedules the job hourly only when reminders are enabled`: `startRecurringExpensesJob({ enabled: false })` → null; `true` → patrón `0 * * * *`.
  Cubre: R7, R8, R9, R10, R11, R12, R13, R14, R16, R24, R26.
- [x] T11 — Casos `recurring-expenses` en `apps/api/test/admin-jobs.test.ts` (`runs the recurring expenses job`) y `apps/api/test/job-cli.test.ts` (`runs recurring-expenses from the CLI`): resumen `{ job: 'recurring-expenses', evaluated, created, failed }`. Cubre: R15.

## Export/import

- [x] T12 — `expenseExportSchema` con los tres campos tras `.required()` y `refine` del fin (`packages/shared/src/schemas/data-export.ts`); `DataExportExpenseRow` y mapeo en `packages/shared/src/domain/data-export-builder.ts`; `buildPlan` en `apps/api/src/modules/data-import/service.ts`. Cubre: R19, R20, R21, R22.
- [x] T13 — Tests en `packages/shared/src/schemas/data-export.test.ts`: `defaults the expense recurrence to null in a v1 document` y `rejects an expense recurrence out of range or ending before its date`; en `packages/shared/src/domain/data-export-builder.test.ts`: `exports the expense recurrence`. Cubre: R19, R21, R22.
- [x] T14 — Tests en `apps/api/test/data-export.test.ts` (`exports the expense recurrence`) y `apps/api/test/data-import.test.ts`: `imports the expense recurrence without regenerating past occurrences` (export → import en otro usuario → `runRecurringExpenses` → `created: 0` para lo anterior a la marca), `imports a v1 zip without recurrence fields` (claves borradas, `formatVersion` 1, gastos con `recurrenceMonths: null`) y `rejects an expense recurrence ending before its date` (400, nada importado). Cubre: R19, R20, R21, R22.

## Modo local

- [x] T15 — `apps/web/src/lib/data-source/local/expenses.ts` con `nextRecurrenceDate`, normalización, marca con `resolveRecurrenceWatermark` y `localToday` y el mismo 400; `local/recurring-expenses.ts` con `generateLocalRecurringExpenses`; llamada desde `generateLocalReminders` en `local/notifications.ts` dentro de la hora de aviso y en la misma transacción que sus notificaciones. Cubre: R17, R18.
- [x] T16 — Tests en `apps/web/src/lib/data-source/local/local-data-source.test.ts`: `stores the expense recurrence like the API` (campos, `nextRecurrenceDate`, `expenseSchema.parse`, normalización), `rejects an invalid expense recurrence without writing` (mismos 400 que T7) y `does not backfill when activating or changing a recurrence` (mismos casos que T7). Cubre: R17, R24, R25.
- [x] T17 — Tests en `apps/web/src/lib/data-source/local/local-notifications.test.ts` › `describe('recurring expenses')`: `creates the due copies and notifies them once when listing the inbox` (copias, marca, notificación con la misma clave que `recurringExpenseNotification`; segunda `list()` → nada nuevo; borrar una copia no la regenera), `catches up missed occurrences capped per run` (marca retrasada en la BD, no ancla antigua), `skips inactive vehicles and the time before the reminder hour`. Cubre: R18.
- [x] T18 — Test `exports the expense recurrence` en `apps/web/src/lib/data-source/local/local-export.test.ts`. Cubre: R19.

## Web y docs

- [x] T19 — `notifications.types.expense_recurring_created` en `apps/web/src/i18n/locales/{es,en}.json`; actualizar los fixtures `Expense` de los tests web que no compilen. Cubre: R12, R17.
- [x] T20 — Docs: `docs/PLAN.md` (modelo de `expenses` y Fase 10), `docs/self-hosting.md` (`REMINDERS_ENABLED` y job `recurring-expenses` manual), README si lista jobs o avisos, `CHANGELOG.md` › `[Unreleased]` › Added. Cubre: R15, R16.
- [x] T21 — Ejecutar `pnpm harness --full` y documentar trazabilidad en `progress/impl_recurring-expenses-api.md`. Cubre: R23.

## Cambios de Gate 2

- [x] T22 — `update` de `apps/api/src/modules/expenses/repository.ts` sin `recurrenceLastDate` en `changes` y con `raiseWatermarkTo` opcional (`max(coalesce(marca, x), x)` en el mismo UPDATE); `update` de `service.ts` solo lo pasa cuando la marca resuelta difiere de la leída. Lo mismo en `apps/web/src/lib/data-source/local/expenses.ts`. Tests: `apps/api/test/recurring-expenses.test.ts` › `does not move back a watermark the job moved while an edit was in flight` (servicio con el job ejecutado entre la lectura y la escritura; la marca no baja y la siguiente ejecución da `created: 0`) y `local-data-source.test.ts` › `does not move back a watermark moved while an edit was in flight`. Cubre: R27.
- [x] T23 — `advanceWatermark` exige con `EXISTS` que el vehículo siga activo y el dueño no esté desactivado; `applyRecurringExpenses` se salta la serie si no se mueve. Test `skips a series whose vehicle or owner stopped being active between read and write` en `apps/api/test/recurring-expenses.test.ts`. En local la lectura de series ya va dentro de la misma transacción con `activeVehicle` (y no hay cuentas desactivadas), así que no cambia. Cubre: R28.
- [x] T24 — `pnpm harness --full` y trazabilidad de R27 y R28 en `progress/impl_recurring-expenses-api.md`. Cubre: R23.
