# Exploración #121 — formulario y lista de gastos

Informe del agente Explore (HEAD `e9f3657`). Rutas relativas a la raíz.

## Claves
- **La siguiente fecha la da la API.** `nextRecurrenceDate` ya está en el DTO `Expense` en servidor y en local. La web no la calcula (no puede: depende de la marca `recurrenceLastDate`, que no se expone).
- **Las copias generadas no se distinguen** de un gasto normal: no hay `recurrenceSourceId` (rechazado en `specs/recurring-expenses-api/design.md:17` y alternativa 2, l.144: «Si #121 necesita marcar "creado automáticamente", se añade entonces»). Solo se puede marcar la serie (`recurrenceMonths !== null`).
- `nextRecurrenceDate` puede ser null en una serie cuya fecha de fin ya pasó: la UI debe contemplar «recurrente, sin siguiente fecha».

## 1. Formulario
- `apps/web/src/features/expenses/expense-form.tsx`: `ExpenseFormDialog` (l.34) envuelve `ExpenseForm` (l.54), montado solo con el diálogo abierto. Crear/editar según prop `expense?`.
- `apps/web/src/features/expenses/form.ts`: `expenseFormSchema` (l.10-16) toma `date`, `category`, `title`, `description` de `createExpenseSchema.shape` y `cost` como texto. **Sin campos de recurrencia.** `defaultsFrom` (l.24-32). `formErrorFor` (l.40-46): 400 sin `errors` → error de fecha `expenses.errors.future`; resto → root `common.error`.
- **Hueco:** el 400 de fin anterior a la fecha trae `errors: [{ path: 'recurrenceEndDate' }]` (`apps/api/src/modules/expenses/service.ts:58-61`, `apps/web/src/lib/data-source/local/expenses.ts:64-67`) y hoy cae en el error genérico.
- react-hook-form + `zodResolver`; helpers `field(name)` / `input(name)` (l.78-87). Campos l.103-126 (`<Input type="date" max={todayIso()}>`, `Select` nativo, `Textarea`).
- Envío (l.89-100): los valores tal cual a `create.mutateAsync(values)` / `update.mutateAsync({ expenseId, changes: values })`. No hay `toCreateBody`/`toUpdateBody` (precedente: `apps/web/src/features/schedules/form.ts:67-88`).
- Mutaciones `apps/web/src/features/expenses/queries.ts:73-83`; invalidan `queryKeys.vehicles.detail(vehicleId)`.
- Tests: `expense-form.test.tsx` (vitest + Testing Library + user-event, `mockApi`, `renderWithProviders` de `apps/web/src/test/render.tsx`, labels en español). El caso de edición (l.129) comprueba el PATCH con todos los campos y cambiará. `form.test.ts` para schema/defaults/errores. Fixtures ya llevan los campos de recurrencia a null.
- Modo local en tests de componente: patrón de `apps/web/src/features/fuel/fuel-logs-section.test.tsx:341-347` (`openLocalDatabase` → `createLocalDataSource(...)` → `setDataSource(local)`, sin red). DataSource: `local-data-source.test.ts` (`describe('expense recurrence')`, l.639), `local-notifications.test.ts`.

## 2. Lista
- `apps/web/src/features/expenses/expenses-section.tsx`: `ExpensesSection` (l.43, `useSuspenseQuery(expensesQuery(vehicle.id))`), filtros l.82-94, `Pager`. `ExpenseRow` (l.124-169): subgrid `badgeListClassName`, categoría `<Badge variant="stamp">`, `<strong>` con `expenseName`, línea muted `{date} · {money}` (l.150-153), botones editar/borrar.
- Badges: `apps/web/src/components/ui/badge.tsx:66-81` (`status`, `warning`, `danger`, `stamp`).
- Precedente «intervalo + siguiente fecha»: `apps/web/src/features/schedules/schedules-section.tsx:96-128` (`schedules.interval.months` plural, `format.date`).
- Datos: `expensesQuery` (`queries.ts:52-56`), key `queryKeys.vehicles.expenses(vehicleId)`, `dataSource().expenses.list`. Selección servidor/local en `apps/web/src/lib/data-source/index.ts` (`dataSource()`/`setDataSource`); HTTP `http.ts:111-116`; local `local/expenses.ts`. La UI no necesita código por modo.
- Tests: `expenses-section.test.tsx` (factory `expense(overrides)` l.16-30).

## 3. Schema compartido (`packages/shared/src/schemas/expenses.ts`)
- `recurrenceMonthsSchema` int 1..`RECURRENCE_MAX_MONTHS` (120, `packages/shared/src/domain/recurring-expenses.ts:5`), exportados.
- Create: `recurrenceMonths` y `recurrenceEndDate` `.nullable().optional()` (l.20-25). Update = `createExpenseSchema.partial()` (l.29). Respuesta (l.33-47): `recurrenceMonths`, `recurrenceEndDate`, `nextRecurrenceDate`; la marca no se expone.
- La regla fin ≥ fecha no está en zod (la valida el servicio); el formulario debe añadir su refine con mensaje i18n, como `schedules/form.ts:42-45`.
- Semántica: create sin intervalo ⇒ no recurrente y fin forzado a null. PATCH `recurrenceMonths: null` desactiva y anula el fin; undefined conserva. `recurrenceEndDate: null` borra el fin. Desactivar conserva las copias. Activar nunca rellena el pasado; cambiar fecha o intervalo mueve la marca.

## 4. Copias
- Misma categoría, título, descripción, coste, fecha de la ocurrencia y campos de recurrencia a null (API `apps/api/src/jobs/recurring-expenses.job.ts`, local `local/recurring-expenses.ts:62-76`). Una copia puede convertirse en serie dándole intervalo.
- En local las copias se generan al listar la bandeja (`generateLocalReminders`): la lista las verá al refrescarse.

## 5. i18n
- `apps/web/src/i18n/locales/{es,en}.json`, paridad comprobada por `locales.test.ts`. Claves `expenses.*`; etiquetas de campo `expenses.fields.<campo>`. Plurales `_one/_other` (p. ej. `schedules.interval.months_*`). Ya existe `notifications.types.expense_recurring_created`. Mensajes zod en `apps/web/src/i18n/zod.ts`.

## 6. Primitivas UI
- `apps/web/src/components/ui/` (`input`, `select` nativo, `textarea`, `badge`, `dialog`…), `FormField` (`components/form-field.tsx`, con `labelAction`), `InfoPopover`.
- No hay Checkbox/Switch: checkbox nativo dentro de label (`maintenance-form.tsx:222-229`, `fuel-log-form.tsx:213-228`).
- Enteros como texto: `integerText(schema)` en `schedules/form.ts:18-19` con `parseInteger` (`features/vehicles/numbers.ts:11`); campo `<Input inputMode="numeric" autoComplete="off">` (`schedule-form.tsx:110-111`).
