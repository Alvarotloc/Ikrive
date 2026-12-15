# Design — recurring-expenses-web

## Idea

Solo web y una función pura en `packages/shared`. **Sin cambios en API, BD, migraciones, `DataSource`, contrato HTTP ni OpenAPI**: se usan `POST`/`PATCH /api/vehicles/:id/expenses[/:expenseId]` con `recurrenceMonths`/`recurrenceEndDate` y el DTO con `nextRecurrenceDate` de #120, y `PATCH /api/vehicles/:id/documents/:documentId` de #89. Como todo pasa por `dataSource()`, servidor y modo local comparten la UI sin código por modo.

## Archivos

| Capa | Archivo | Cambio |
|---|---|---|
| shared | `src/domain/documents.ts` (+ `documents.test.ts`) | `expenseCategoryForDocument(type)` |
| web | `features/expenses/form.ts` (+ `form.test.ts`) | campos de recurrencia, refines, `toCreateBody`, `toUpdateBody`, `formErrorFor` con `recurrenceEndDate`; fragmento reutilizable por la renovación |
| web | `features/expenses/recurrence-fields.tsx` (nuevo) | casilla + intervalo (+ fin opcional), compartido por el formulario y la renovación |
| web | `features/expenses/expense-form.tsx` (+ test) | usa `RecurrenceFields`, `toCreateBody`/`toUpdateBody`, error de campo `recurrenceEndDate` |
| web | `features/expenses/expenses-section.tsx` (+ test) | línea de recurrencia en `ExpenseRow` |
| web | `features/documents/form.ts` (+ `form.test.ts`) | `renewFormSchema(current)` con el gasto opcional; `renewDefaults(document, restored?)` |
| web | `features/documents/renew-form.tsx` (+ test) | campos del gasto, segunda llamada, toasts; `RenewableDocument` incluye `type` |
| web | `features/mobile/camera-restore.ts`, `features/documents/documents-section.tsx` (+ `camera-restore-handler.test.tsx`) | `expense?` opcional en el destino `document-renewal` |
| web | `features/mobile/local-mode.test.tsx` | dos tests en modo local |
| web | `i18n/locales/{es,en}.json` | ver i18n |
| spec | `specs/vehicle-documents-web/requirements.md` | nota en R25 (ver decisión 7), ya escrita con este spec |
| docs | `CHANGELOG.md` › `[Unreleased]` › Added; `docs/PLAN.md` fase 10 si cambia estado | |

## Tipos y firmas

```ts
// packages/shared/src/domain/documents.ts
export function expenseCategoryForDocument(type: DocumentType): ExpenseCategory;

// features/expenses/form.ts
/** Text fields of the recurrence, as the form holds them. */
export const recurrenceFormFields = { recurring: z.boolean(), recurrenceMonths: z.string(), recurrenceEndDate: z.string() };
/** superRefine: only when `recurring`, months 1..120 (integerText + recurrenceMonthsSchema) and end ≥ date. */
export function checkRecurrence(value, ctx, options: { withEnd: boolean }): void;
export const expenseFormSchema;  // output: { date, category, title, description, cost, recurrenceMonths: number | null, recurrenceEndDate: string | null }
export function defaultsFrom(expense?: Expense): ExpenseFormInput; // recurring = expense.recurrenceMonths !== null; months '12' al crear
export function toCreateBody(values: ExpenseFormValues): CreateExpenseInput;                 // sin recurrencia → sin las dos claves
export function toUpdateBody(values: ExpenseFormValues, expense: Expense): UpdateExpenseInput; // ninguno es serie → sin las dos claves
export type ExpenseFormError = { field: 'date' | 'recurrenceEndDate' | 'root'; messageKey: string };

// features/expenses/recurrence-fields.tsx
<RecurrenceFields form={…} idPrefix="expense" | "renewal" withEnd={boolean} dateFieldValue={string} />

// features/documents/form.ts
export const renewFormSchema = (current: string) => …; // output: { expiryDate, expense: CreateExpenseInput | null }
export interface RenewExpenseDraft { cost: string; category: ExpenseCategory; title: string; recurring: boolean; recurrenceMonths: string }
export function renewDefaults(document: RenewableDocument, restored?: RestoredRenewal): RenewFormInput;

// features/documents/renew-form.tsx
export type RenewableDocument = Pick<VehicleDocument, 'id' | 'title' | 'type'> & { expiryDate: string };
export interface RestoredRenewal { expiryDate: string; expense?: RenewExpenseDraft; file: File; lostFiles: boolean }

// features/mobile/camera-restore.ts — destino document-renewal
{ kind: 'document-renewal'; vehicleId; documentId; expiryDate: string; expense?: RenewExpenseDraft; pendingCount }
```

`renewFormSchema` valida el gasto solo si el coste tiene texto; en ese caso el título reutiliza `createExpenseSchema.shape.title`, el coste `parseDecimal` + `shape.cost` y el intervalo `checkRecurrence(…, { withEnd: false })`. La salida `expense` ya lleva `date: todayIso()` y no lleva `recurrenceMonths` si la casilla está desmarcada.

## Flujos

**Formulario de gastos.** `onSubmit` llama a `create.mutateAsync(toCreateBody(values))` o `update.mutateAsync({ expenseId, changes: toUpdateBody(values, expense) })`. Los campos ocultos al desmarcar conservan su texto en el estado del formulario (volver a marcar lo recupera) pero el schema los ignora. El fin lleva `min={fecha}` además del refine.

**Renovación** (`renew-form.tsx`, dos llamadas del cliente, decisión 3):

1. `handleSubmit` valida caducidad **y** gasto antes de cualquier llamada (R19).
2. `useUpdateDocument().mutateAsync({ documentId, changes: { expiryDate } })`. Si falla: error raíz genérico y fin (R20, igual que hoy).
3. Si `expense`: `useCreateExpense(vehicleId).mutateAsync(expense)`; ya invalida `vehicles.detail(vehicleId)` (R22), que incluye documentos y estadísticas. Si falla: `toast.error(documents.renewal.expenseFailed)` y se sigue (R21).
4. Toast: `documents.renewedWithExpense` si se creó el gasto, si no `documents.renewed` (R23).
5. Subidas pendientes como hoy y cierre.

`busy` (`isSubmitting`) cubre los pasos 2–5, como ya cubre las subidas.

## Contrato HTTP

Sin cambios. Peticiones que hace la web:

| Caso | Peticiones |
|---|---|
| Alta no recurrente | `POST …/expenses` `{date, category, title, description, cost}` (como hoy) |
| Alta recurrente | `POST …/expenses` `{…, recurrenceMonths, recurrenceEndDate}` |
| Editar no-serie sin marcar | `PATCH …/expenses/:id` `{date, category, title, description, cost}` (como hoy) |
| Editar serie | `PATCH …` `{…, recurrenceMonths, recurrenceEndDate}`; desmarcar → `{…, recurrenceMonths: null, recurrenceEndDate: null}` |
| Renovar sin coste | `PATCH …/documents/:id` `{expiryDate}` (como hoy) |
| Renovar con coste | `PATCH …/documents/:id` `{expiryDate}` → `POST …/expenses` `{date: hoy, category, title, cost[, recurrenceMonths]}` |

Errores que la web distingue: 400 sin `errors` → fecha futura (como hoy); 400 con `errors[].path === 'recurrenceEndDate'` → campo fin (R6); el resto → error raíz genérico. En la renovación, cualquier error del `POST` es R21.

## Impacto en UI

- **Formulario:** tras descripción, la casilla nativa dentro de `<label>` (patrón `fuel-log-form.tsx:214-229`, no hay `Checkbox` de marca). Marcada: intervalo (`inputMode="numeric"`, `autoComplete="off"`) y fin (`type="date"`, `min` = fecha) en dos columnas en `sm`, una en móvil. Errores con `FormField`.
- **Lista:** en `ExpenseRow`, bajo `{fecha} · {importe}`, una línea muted con icono `Repeat` (lucide, `aria-hidden`) y el texto de R11/R12. El texto (no solo el icono) distingue la serie. No cambia la cuadrícula ni las acciones; a 375 px es una línea más en la columna del texto.
- **Renovación:** tras «Nueva fecha de vencimiento», el coste (`inputMode="decimal"`); con texto, se despliegan categoría (`Select` con `expenses.categories.*`), título, `RecurrenceFields` sin fin y el aviso de duplicado (texto muted). Después, los archivos. El diálogo ya tiene `max-h-[90dvh] overflow-y-auto`.
- **Estados:** sin estados de carga nuevos; los errores son los de cada campo y los toasts.
- **Modo oscuro:** solo tokens y variantes existentes.
- **`updatedAt`:** la UI de gastos no muestra `updatedAt` ni ordena por él (orden por `date` y `createdAt`, `expenses.ts`), así que el job que lo cambia no produce ningún «editado» visible. Nada que hacer.

## i18n (es / en)

- `expenses.fields.recurring` «Gasto recurrente» / «Recurring expense»; `expenses.fields.recurrenceMonths` «Repetir cada (meses)» / «Repeat every (months)»; `expenses.fields.recurrenceEndDate` «Hasta (opcional)» / «Until (optional)».
- `expenses.recurrence.every_one/_other` «Cada {{count}} mes(es)» / «Every {{count}} month(s)»; `expenses.recurrence.next` «Siguiente: {{date}}» / «Next: {{date}}»; `expenses.recurrence.ended` «Sin más repeticiones» / «No more repeats».
- `expenses.errors.recurrenceEnd` «La fecha de fin no puede ser anterior a la del gasto.» / «The end date cannot be before the expense date.».
- `documents.fields.renewalCost` «Coste de la renovación ({{currency}})» / «Renewal cost ({{currency}})».
- `documents.renewal.expenseHint` «Se añadirá a Otros gastos con fecha de hoy. Si ya tienes un gasto recurrente de este documento, deja el coste vacío para no duplicarlo.» / equivalente en.
- `documents.renewal.expenseFailed` «Documento renovado, pero no se pudo añadir el gasto. Añádelo desde Otros gastos.» / equivalente en.
- `documents.renewedWithExpense` «Documento renovado y gasto añadido» / «Document renewed and expense added».
- Categoría y título del gasto en la renovación reutilizan `expenses.fields.category`/`title` y `expenses.categories.*`.

## Decisiones

1. **La siguiente fecha solo se muestra** (`nextRecurrenceDate` del DTO); la web no la calcula porque depende de la marca, que no se expone. Una serie sin siguiente fecha (fin pasado) muestra «Sin más repeticiones» (R12).
2. **Solo se marca la serie.** Las copias no tienen enlace a su serie (#120, alternativa 2) y no se añade columna: esta feature es solo web y el acceptance pide distinguir «los gastos recurrentes», que son las series. Una copia se ve como un gasto normal (R13).
3. **Renovación con gasto en dos llamadas del cliente** (PATCH del documento, luego POST del gasto), validando todo en cliente antes de la primera. Mismo patrón que «renovar y luego subir archivos» y cero cambios en API, `DataSource`, local y OpenAPI. El único fallo parcial posible (documento renovado, gasto no) se avisa con un toast que remite a «Otros gastos» y se conserva la renovación (R21): es recuperable a mano en segundos y la renovación es lo importante (rearma el aviso).
4. **Fecha del gasto = hoy, sin campo editable.** La renovación no tiene fecha propia, la nueva caducidad es futura y los gastos no admiten fechas futuras; hoy es cuando el usuario paga o registra el pago. Si pagó otro día, edita la fecha del gasto en «Otros gastos». El aviso del gasto lo dice («con fecha de hoy»).
5. **Categoría propuesta** (R16): `insurance → insurance` (evidente); `registration → tax`, porque un permiso con caducidad es el que se renueva pagando una tasa o impuesto anual (p. ej. impuesto de circulación, registration fee), y `tax` es la categoría más cercana; `inspection → other`, porque la ITV es un servicio y no hay categoría de taller entre `EXPENSE_CATEGORIES`; `other → other`. Siempre editable.
6. **PATCH mínimo** (R10): `toUpdateBody` omite las dos claves de recurrencia si ni el gasto guardado ni el formulario son serie; el test existente `prefills the form and sends every field with PATCH when editing` conserva su cuerpo exacto como prueba de R10. Para una serie se envían siempre las dos (el fin vacío se envía `null`, que lo borra); enviar el mismo `recurrenceMonths` no mueve la marca (`resolveRecurrenceWatermark` compara con el valor guardado). Desmarcar envía `recurrenceMonths: null` y `recurrenceEndDate: null`; la API ya anula el fin y conserva las copias.
7. **«Solo `expiryDate`» de `vehicle-documents-web` R25 se mantiene para el PATCH**: con coste se añade un `POST` aparte. Se anota en ese requirement que #121 lo amplía; el test `sends only the new expiry date and keeps the previous files` sigue igual y prueba R18.
8. **Intervalo propuesto 12 meses** al marcar la casilla (alta y renovación): seguro, impuesto y la mayoría de renovaciones son anuales. En la renovación no se pide fin (se edita después en «Otros gastos»), para que el diálogo siga corto.
9. **Doble gasto** si una renovación anterior creó una serie y el usuario vuelve a renovar con coste: no se puede detectar (no hay enlace gasto → documento). Se resuelve con un texto fijo junto al coste (R15) y la casilla desmarcada por defecto.
10. **Recuperación de cámara** (R24): los campos del gasto se guardan en el destino `document-renewal` como `expense?` **opcional**, así una captura pendiente escrita por la versión anterior sigue siendo válida y se reabre con el coste vacío. Sin esto, Android mataría la app y el coste y la categoría tecleados se perderían sin aviso, el problema que resolvió #81.

## Alternativas descartadas

- **Renovación atómica** (ampliar el PATCH del documento o `POST …/documents/:id/renew` con `expense?`). Una transacción evita el fallo parcial, pero obliga a cablear el repositorio de gastos y la zona horaria en el servicio de documentos, duplicar la validación de gastos, un método nuevo en `DataSource` (HTTP y local) y cambiar OpenAPI y `documents.test.ts`; todo para un fallo raro y recuperable. Si en el futuro hace falta, se puede añadir sin cambiar la UI.
- **Campo de fecha del gasto en la renovación** (por defecto hoy, `max` hoy). Más fiel si se pagó otro día, pero alarga el diálogo y confunde con la nueva caducidad, que está justo encima.
- **Casilla «Registrar el coste como gasto»** que despliega el coste. Un clic más; el coste vacío ya expresa «sin gasto».
- **Intervalo vacío = no recurrente** (sin casilla). Menos controles, pero «marcar uno como recurrente» es más claro con una casilla, y un intervalo borrado por error desactivaría la serie en silencio.
- **Proponer el intervalo a partir de la diferencia entre caducidades** (31/12/2026 → 31/12/2027 = 12). Acierta más con seguros semestrales, pero añade otra función y falla en la primera renovación tras un hueco; 12 basta y es editable.
- **Enviar siempre las claves de recurrencia en el PATCH** (`null` en los no recurrentes). Inofensivo en la API, pero cambia el cuerpo de todas las ediciones y el test existente sin necesidad.
- **Marcar también las copias** con una columna `recurrence_source_id`. Cambia BD, export/import y API (#120 lo descartó) para un dato que el acceptance no pide.

## Decisiones a validar (Gate 1)

1. Dos llamadas del cliente para renovar con coste, con aviso si falla el gasto (decisión 3).
2. Fecha del gasto = hoy, sin campo editable (decisión 4).
3. Mapeo de categorías, en especial `registration → tax` e `inspection → other` (decisión 5).
4. Intervalo propuesto 12 y sin fecha de fin en la renovación (decisión 8).
5. Doble gasto: solo un texto de aviso (decisión 9).
6. Los campos del gasto sobreviven a la recuperación de cámara (decisión 10).
7. Solo se distinguen las series; las copias generadas se ven como gastos normales (decisión 2).

## Riesgos

- **Fallo parcial** en la renovación (decisión 3): documento renovado sin gasto; el toast lo dice y no hay estado inconsistente en BD.
- **Hoy del navegador frente a hoy del usuario**: `todayIso()` es la fecha local del dispositivo y la API compara con la zona de los ajustes. Si difieren cerca de medianoche, el `POST` puede dar 400 de fecha futura y cae en R21. El formulario de gastos ya tiene el mismo comportamiento con su valor por defecto.
- **Lista desactualizada** tras una generación del job hasta el siguiente refetch (riesgo ya aceptado en #120).
- **Fixtures**: los tests de `renew-form` y `documents-section` pasan a necesitar `type` en `RenewableDocument` (la sección ya pasa el documento completo).
- **Doble gasto** si el usuario ignora el aviso: se borra a mano.

## Fuera de alcance

- API, BD, `DataSource`, OpenAPI y export/import.
- Enlace gasto → documento o copia → serie; historial de renovaciones.
- Fecha de fin y fecha del gasto en la renovación (se editan en «Otros gastos»).
- Mostrar la siguiente fecha dentro del formulario; filtro por recurrentes; previsión de costes (#123).
- E2E nuevos (los cubren los tests de componente y `local-mode.test.tsx`).
