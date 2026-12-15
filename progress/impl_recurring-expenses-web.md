# Implementación — recurring-expenses-web (#121)

Rama `feat/recurring-expenses-web`, sin commits. Spec: `specs/recurring-expenses-web/` (R1–R28, T1–T16, todas marcadas).

## Cambios por archivo

**packages/shared**
- `src/domain/documents.ts`: `expenseCategoryForDocument(type)` (tabla `insurance→insurance`, `registration→tax`, `inspection→other`, `other→other`, con `satisfies Record<VehicleDocumentType, ExpenseCategory>`).
- `src/domain/documents.test.ts`: test `proposes an expense category for each document type`.

**apps/web — gastos**
- `features/expenses/form.ts`: `recurrenceFormFields`, `parseRecurrenceMonths` (texto → entero 1..120 con el mensaje de zod traducido), `checkRecurrence(value, ctx, { withEnd })`, `expenseFormSchema` con casilla, intervalo y fin (superRefine + transform; desmarcado → ambos `null`), `DEFAULT_RECURRENCE_MONTHS = '12'`, `defaultsFrom` (casilla según `recurrenceMonths`; intervalo propuesto 12), `toCreateBody`, `toUpdateBody` (claves de recurrencia solo si el gasto guardado o el formulario son serie) y `formErrorFor` con el campo `recurrenceEndDate` (400 con `errors[].path === 'recurrenceEndDate'`).
- `features/expenses/recurrence-fields.tsx` (nuevo): casilla nativa dentro de `<label>` y, marcada, intervalo (`inputMode="numeric"`) y fin opcional (`type="date"`, `min` = fecha del gasto), en dos columnas desde `sm`.
- `features/expenses/expense-form.tsx`: usa `RecurrenceFields`, `useWatch` de `recurring` y `date`, `toCreateBody`/`toUpdateBody`.
- `features/expenses/expenses-section.tsx`: en `ExpenseRow`, línea con icono `Repeat` (`aria-hidden`) y «Cada {n} meses · Siguiente: {fecha}» / «… · Sin más repeticiones», solo para series.

**apps/web — renovación**
- `features/documents/form.ts`: `RenewExpenseDraft`; `renewFormSchema(current)` con coste, categoría, título, casilla e intervalo; con el coste en blanco no hay gasto y los demás campos se ignoran; con texto valida coste (`parseDecimal` + `shape.cost`), título (`shape.title`) e intervalo (`checkRecurrence`, sin fin). Salida `{ expiryDate, expense: CreateExpenseInput | null }` con `date: todayIso()` y `recurrenceMonths` solo si está marcada. `renewDefaults(document, restored?)`.
- `features/documents/renew-form.tsx`: `RenewableDocument` con `type`; `RestoredRenewal.expense?`; campo de coste (moneda de los ajustes); con texto, categoría (`Select`), título, `RecurrenceFields` sin fin y el aviso de duplicado; envío: `PATCH` del documento → si hay gasto, `useCreateExpense().mutateAsync` (invalida `vehicles.detail`) → toast `renewedWithExpense` o `renewed` (+ `toast.error(renewal.expenseFailed)` si falla el gasto) → subidas → cierre. `restoreTarget` guarda también `expense`.
- `features/documents/documents-section.tsx`: pasa `expense` del destino recuperado a `openRenewal`.
- `features/mobile/camera-restore.ts`: `expense?: RenewExpenseDraft` opcional en el destino `document-renewal` (tipo y zod), así las capturas pendientes antiguas siguen siendo válidas.

**i18n** (`apps/web/src/i18n/locales/{es,en}.json`): `expenses.fields.{recurring,recurrenceMonths,recurrenceEndDate}`, `expenses.recurrence.{every_one,every_other,next,ended}`, `expenses.errors.recurrenceEnd`, `documents.fields.renewalCost`, `documents.renewal.{expenseHint,expenseFailed}`, `documents.renewedWithExpense`.

**Docs**: `CHANGELOG.md` › Unreleased › Added (entrada de gastos recurrentes actualizada con el formulario y la lista; entrada nueva para renovar con coste). `docs/PLAN.md` sin cambios: la fase 10 sigue «Pendiente» hasta `release-v0-5-0`. La nota de `specs/vehicle-documents-web/requirements.md` R25 ya venía con el spec.

## Tests añadidos o cambiados

- `packages/shared/src/domain/documents.test.ts` (SD).
- `apps/web/src/features/expenses/form.test.ts` (EF): los ocho de T3; `defaults to today and insurance` y `turns blank texts into null` ampliados con los campos nuevos.
- `apps/web/src/features/expenses/expense-form.test.tsx` (EFD): los siete de T5; el test existente `prefills the form and sends every field with PATCH when editing` conserva su cuerpo exacto.
- `apps/web/src/features/expenses/expenses-section.test.tsx` (ES): los tres de T7.
- `apps/web/src/features/documents/form.test.ts` (DF): los cinco de T8 más `restores what was typed before the camera, or only the expiry date`; `requires a renewal date after the current one` adaptado a la entrada completa.
- `apps/web/src/features/documents/renew-form.test.tsx` (RF): fixture con `type: 'registration'`; los ocho de T10. `sends only the new expiry date and keeps the previous files` sin cambios.
- `apps/web/src/features/mobile/camera-restore-handler.test.tsx` (CR): nuevo `restores a renewal with its expense fields without saving it`; el existente `restores a renewal with its date without saving it` pasa a llamarse `restores an older renewal capture without expense fields with a blank cost` y además comprueba el coste vacío (su captura no trae `expense`, como las de la versión anterior).
- `apps/web/src/features/mobile/local-mode.test.tsx` (LM): los dos de T13.

## Trazabilidad

| R | Tests |
|---|---|
| R1 | EFD › shows the interval and end date only while recurring · EF › takes the recurrence of a series when editing |
| R2 | EFD › creates a recurring expense with its interval and end date · EF › builds the create body without recurrence keys when not recurring |
| R3 | EFD › creates a non-recurring expense without recurrence fields · EF › builds the create body without recurrence keys when not recurring · EF › ignores the recurrence fields while not recurring |
| R4 | EFD › shows interval and end date errors without calling the API · EF › rejects a blank or out-of-range interval when recurring |
| R5 | EFD › shows interval and end date errors without calling the API · EF › rejects an end date before the expense date |
| R6 | EFD › shows the end date error on a 400 on recurrenceEndDate · EF › maps a 400 on recurrenceEndDate to the end date field |
| R7 | EFD › prefills a series and sends its recurrence with PATCH · EF › takes the recurrence of a series when editing |
| R8 | EFD › prefills a series and sends its recurrence with PATCH · EF › sends null to stop a series |
| R9 | EFD › stops a series with recurrenceMonths null · EF › sends null to stop a series |
| R10 | EFD › prefills the form and sends every field with PATCH when editing (cuerpo exacto) · EF › builds the update body without recurrence keys for a non-series |
| R11 | ES › shows the interval and next date of a recurring expense · LM › vehicle page adds a recurring expense on the device and shows its next date |
| R12 | ES › shows a series without a next date as ended |
| R13 | ES › shows no recurrence on a non-recurring expense |
| R14 | RF › shows an empty optional cost |
| R15 | RF › shows the expense fields with the proposed category and title only with a cost · DF › proposes the category of the document type and its title |
| R16 | SD › proposes an expense category for each document type · DF › proposes the category of the document type and its title |
| R17 | RF › renews and then creates the expense with today's date · RF › creates a recurring expense when ticked · DF › builds the expense with today, the category, the title and the cost · DF › adds the interval only when recurring |
| R18 | RF › sends only the new expiry date and keeps the previous files · DF › has no expense when the cost is blank |
| R19 | RF › rejects an invalid cost without calling the API · DF › rejects an invalid cost, long title or interval when there is a cost |
| R20 | RF › creates no expense when renewing fails |
| R21 | RF › keeps the renewal and points to Expenses when the expense fails |
| R22 | RF › refreshes the vehicle after creating the expense |
| R23 | RF › renews and then creates the expense with today's date |
| R24 | CR › restores a renewal with its expense fields without saving it · CR › restores an older renewal capture without expense fields with a blank cost · DF › restores what was typed before the camera, or only the expiry date |
| R25 | LM › vehicle page adds a recurring expense on the device and shows its next date |
| R26 | LM › vehicle page renews a document with its cost as an expense on the device |
| R27 | `src/i18n/locales.test.ts` (paridad es/en) · textos esperados en español en todos los tests de arriba |
| R28 | `pnpm harness --full` (abajo) |

## `pnpm harness --full`

```
[OK]    131 features: 120 done, 10 pending, 0 spec_ready, 0 blocked
[OK]    Feature activa: #121 recurring-expenses-web (in_progress)
[OK]    Rama actual: feat/recurring-expenses-web
[OK]    pnpm lint
[OK]    pnpm typecheck
packages/shared  Test Files 47 passed · Tests 387 passed
packages/db      Test Files 1 passed  · Tests 3 passed
apps/api         Test Files 62 passed · Tests 955 passed
apps/web         Test Files 138 passed · Tests 1125 passed
apps/mobile      tests 45 · pass 45
[OK]    pnpm test
[OK]    Arnés en verde.
```

## Revisión visual

Stack aislado (no he tocado el `pnpm dev` del humano): SPA compilada con `vite build --outDir` en el scratchpad y la API desde el código (`tsx src/server.ts`) en `127.0.0.1:3437`, con `DATA_DIR` en el scratchpad. Datos sembrados por la API: una serie anual de hoy, una mensual ya terminada, un gasto normal y un permiso de circulación con caducidad. Capturas con playwright-core contra `/usr/bin/google-chrome`, `es-ES`, en claro y oscuro a 1280 px y a 375 px (claro y oscuro): la sección de gastos, el formulario con la casilla marcada y el error de fin, y la renovación con coste y casilla marcada. Sin errores en consola ni desbordamiento horizontal del diálogo de renovación. Servidor parado por PID; el puerto 3437 está libre.

Capturas en `/tmp/claude-1000/s/403932482221/scratchpad/visual-iBa9fF/shots/`: `{light,dark,mobile,mobile-dark}-{section,form,renew}.png`.

## Desviaciones del spec

1. **Props de `RecurrenceFields`.** El design la esboza como `<RecurrenceFields form={…} idPrefix withEnd dateFieldValue />`. Los tipos de `useForm` del formulario de gastos y del de renovación no son compatibles entre sí: recibir el `form` obligaría a hacer un cast de los nombres de campo. Por eso recibe lo ya registrado: `recurring`, `checkbox`, `months: { registration, error }` y, en lugar de `withEnd`/`dateFieldValue`, `end?: { registration, error, min }`. Hace lo mismo y no cambia ningún comportamiento.
2. **Nombre del tipo.** El design usa `expenseCategoryForDocument(type: DocumentType)`, pero en `@ikrive/shared` el tipo se llama `VehicleDocumentType`. Uso ese.
3. **`renewDefaults`** tipa sus parámetros por estructura (`Pick<VehicleDocument, 'type' | 'title'>` y `{ expiryDate; expense? }`) en vez de importar `RenewableDocument`/`RestoredRenewal` de `renew-form.tsx`. Así evito un ciclo `form.ts ↔ renew-form.tsx`; los tipos que se pasan son compatibles.
4. **Test de cámara renombrado** (ver Tests): el caso «captura sin `expense`» ya estaba cubierto por el test existente, así que en vez de duplicarlo lo amplío y le pongo el nombre de T12.
5. **Toasts cuando falla el gasto** (R21): sigo el design al pie de la letra (paso 3, `toast.error(expenseFailed)`; paso 4, `renewed` si no se creó el gasto). El usuario ve las dos notificaciones: «Documento renovado» y el aviso que remite a «Otros gastos».

## Notas

- Las comprobaciones de recurrencia y del gasto de la renovación están en un `superRefine` del objeto, como en `fuel/form.ts` y `schedules/form.ts`. Zod no lo ejecuta mientras otro campo tenga un error (p. ej. sin la nueva caducidad o sin importe). Esos errores salen en el siguiente intento de guardar, una vez corregidos los primeros. En ningún caso se llama a la API.
- Para el plural uso `every_one` («Cada 1 mes») y `every_other` («Cada {{count}} meses»), en lugar del texto «mes(es)» del design.
