# Tasks — recurring-expenses-web

## Shared

- [x] T1 — `expenseCategoryForDocument(type)` en `packages/shared/src/domain/documents.ts` y test `proposes an expense category for each document type` (los cuatro `DOCUMENT_TYPES`) en `packages/shared/src/domain/documents.test.ts`. Cubre: R16.

## Formulario y lista de gastos

- [x] T2 — `features/expenses/form.ts`: `recurrenceFormFields`, `checkRecurrence`, `expenseFormSchema` con recurrencia, `defaultsFrom` (casilla según `recurrenceMonths`, intervalo `'12'` al crear), `toCreateBody`, `toUpdateBody` y `formErrorFor` con el campo `recurrenceEndDate`. Cubre: R1, R2, R3, R4, R5, R6, R7, R8, R9, R10.
- [x] T3 — Tests en `features/expenses/form.test.ts`: `ignores the recurrence fields while not recurring`, `rejects a blank or out-of-range interval when recurring`, `rejects an end date before the expense date`, `takes the recurrence of a series when editing`, `builds the create body without recurrence keys when not recurring`, `builds the update body without recurrence keys for a non-series`, `sends null to stop a series`, `maps a 400 on recurrenceEndDate to the end date field`. Cubre: R2, R3, R4, R5, R6, R7, R8, R9, R10.
- [x] T4 — `features/expenses/recurrence-fields.tsx` (casilla nativa, intervalo y fin opcional) y su uso en `expense-form.tsx` con `toCreateBody`/`toUpdateBody` y el error de campo `recurrenceEndDate`. Cubre: R1, R2, R5, R6, R7, R8, R9, R10.
- [x] T5 — Tests en `features/expenses/expense-form.test.tsx`: `shows the interval and end date only while recurring`, `creates a recurring expense with its interval and end date`, `creates a non-recurring expense without recurrence fields` (cuerpo exacto), `shows interval and end date errors without calling the API`, `shows the end date error on a 400 on recurrenceEndDate`, `prefills a series and sends its recurrence with PATCH`, `stops a series with recurrenceMonths null`; el test existente `prefills the form and sends every field with PATCH when editing` conserva su cuerpo exacto (R10). Cubre: R1, R2, R3, R4, R5, R6, R7, R8, R9, R10.
- [x] T6 — Línea de recurrencia (icono `Repeat` + texto) en `ExpenseRow` de `features/expenses/expenses-section.tsx`. Cubre: R11, R12, R13.
- [x] T7 — Tests en `features/expenses/expenses-section.test.tsx`: `shows the interval and next date of a recurring expense`, `shows a series without a next date as ended`, `shows no recurrence on a non-recurring expense`. Cubre: R11, R12, R13.

## Renovación con coste

- [x] T8 — `features/documents/form.ts`: `renewFormSchema(current)` con coste opcional, categoría, título, casilla e intervalo (salida `expense: CreateExpenseInput | null` con `date` = hoy) y `renewDefaults`; tests en `features/documents/form.test.ts`: `has no expense when the cost is blank`, `builds the expense with today, the category, the title and the cost`, `adds the interval only when recurring`, `rejects an invalid cost, long title or interval when there is a cost`, `proposes the category of the document type and its title`. Cubre: R15, R16, R17, R18, R19.
- [x] T9 — `features/documents/renew-form.tsx`: `RenewableDocument` con `type`, campo de coste, campos del gasto y aviso de duplicado mientras el coste tiene texto, segunda llamada con `useCreateExpense`, toasts `renewedWithExpense` / `renewal.expenseFailed`, `expense` en `restoreTarget` y `RestoredRenewal`. Cubre: R14, R15, R17, R18, R20, R21, R22, R23, R24.
- [x] T10 — Tests en `features/documents/renew-form.test.tsx` (fixture con `type`): `shows an empty optional cost`, `shows the expense fields with the proposed category and title only with a cost`, `renews and then creates the expense with today's date` (orden y cuerpos exactos, toast «Documento renovado y gasto añadido»), `creates a recurring expense when ticked`, `rejects an invalid cost without calling the API`, `creates no expense when renewing fails`, `keeps the renewal and points to Expenses when the expense fails` (sube los archivos y cierra), `refreshes the vehicle after creating the expense` (invalidación de `vehicles.detail`); el test existente `sends only the new expiry date and keeps the previous files` sigue igual. Cubre: R14, R15, R17, R18, R19, R20, R21, R22, R23.
- [x] T11 — `expense?` opcional en el destino `document-renewal` de `features/mobile/camera-restore.ts` (tipo y zod) y su paso a `openRenewal` en `features/documents/documents-section.tsx`. Cubre: R24.
- [x] T12 — Tests en `features/mobile/camera-restore-handler.test.tsx`: `restores a renewal with its expense fields without saving it` y `restores an older renewal capture without expense fields with a blank cost`. Cubre: R24.

## Modo local, textos y cierre

- [x] T13 — Tests en `features/mobile/local-mode.test.tsx`: `vehicle page adds a recurring expense on the device and shows its next date` y `vehicle page renews a document with its cost as an expense on the device` (gasto en `local.expenses.list`, caducidad nueva en `local.documents.list`, `fetchMock` sin llamadas). Cubre: R25, R26.
- [x] T14 — Textos de `design.md` › i18n en `apps/web/src/i18n/locales/{es,en}.json` (paridad en `locales.test.ts`). Cubre: R27.
- [x] T15 — `CHANGELOG.md` › `[Unreleased]` › Added (gastos recurrentes en la web, renovación con coste) y estado de la fase 10 en `docs/PLAN.md` si procede. Cubre: R27.
- [x] T16 — Ejecutar `pnpm harness --full` y documentar trazabilidad en `progress/impl_recurring-expenses-web.md`. Cubre: R28.
