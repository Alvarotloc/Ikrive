# Design — recurring-expenses-api

## Alcance y frontera con la web

Este spec cubre el modelo, la API, el job, la notificación, el `DataSource` local y export/import. **No hay cambios visibles en la web** salvo la etiqueta del nuevo tipo de notificación en la campana (obligatoria: `locales.test.ts` exige una por tipo). El formulario y la lista de gastos recurrentes son de **`recurring-expenses-web` (#121)**, que ya existe en `feature_list.json` (`pending`, «Va después de #120»), junto con la renovación de documentos con gasto. `cost-forecast` (#123) consumirá `nextRecurrenceDate` y las series.

## Modelo de datos

Tres columnas nuevas en `expenses` (migración `0018_recurring_expenses`, `pnpm db:generate --name recurring_expenses`), todas nullable y sin default, así que las filas existentes quedan como gastos no recurrentes:

| Columna | Tipo | Significado |
|---|---|---|
| `recurrence_months` | integer null | Intervalo en meses (1–120). No null = el gasto es una serie. |
| `recurrence_end_date` | text null | Última fecha posible de una ocurrencia (incluida). |
| `recurrence_last_date` | text null | **Marca**: fecha de la última ocurrencia generada o descartada por la activación. La escriben la activación y los cambios de ancla/intervalo (R24, R25), la generación y el import. |

Sin índice nuevo (las series son pocas y la consulta del job recorre los vehículos activos) ni columna de enlace copia → serie (ver alternativas).

**Decisiones del modelo**

- **La serie es el gasto original.** Solo él lleva la recurrencia; las copias son gastos normales (sin recurrencia). Editar la serie (coste, título, intervalo, ancla, fin) afecta solo a lo que aún no se ha generado; las copias son una foto en su fecha (R14).
- **Marca en vez de buscar copias.** Una ocurrencia se genera si su fecha es > marca. Así, borrar una copia no la regenera (R8) y cambiar el ancla o el intervalo no duplica periodos ya cubiertos: la siguiente es la primera `ancla + n·intervalo` posterior a la marca.
- **Activar no rellena el pasado** (R24). Al crear una serie o pasar `recurrenceMonths` de null a un valor, la marca pasa a `max(marca guardada, corte)`, donde el corte es la última ocurrencia < hoy (zona del usuario). La ocurrencia de **hoy** sí queda pendiente y se crea a la hora de aviso. Ejemplo: hoy 15 dic, gasto del 15 nov mensual → corte null (15 dic no es < hoy), se crea la del 15 dic; gasto del 15 sep mensual → corte 15 nov, se crea la del 15 dic. Como la fecha del gasto nunca es futura, el ancla siempre es ≤ hoy.
- **Cambiar ancla o intervalo de una serie** (R25) aplica la misma regla con los valores resultantes: la marca nunca baja y nunca quedan pendientes fechas anteriores a hoy. Editar solo coste, título, descripción, categoría o fin no toca la marca.
- **El relleno (con tope de 24) queda solo para ejecuciones perdidas**: servidor caído o cron desactivado, app local sin abrir, vehículo reactivado o cuenta reactivada (R9).
- **Quitar la recurrencia** (`recurrenceMonths: null`) pone `recurrenceEndDate` a null y **conserva la marca**; al reactivarla se toma `max(marca conservada, corte)` (R24): ni rellena lo ya generado ni lo ocurrido mientras estuvo quitada.
- **Borrar la serie** no toca las copias (no hay FK entre ellas); el job deja de verla (R13).
- Una copia puede convertirse en serie (se le pone intervalo); es un gasto más.

## Lógica pura — `packages/shared/src/domain/recurring-expenses.ts` (nuevo, exportado en `index.ts`)

```ts
export const RECURRENCE_MAX_MONTHS = 120;
export const RECURRING_EXPENSES_MAX_PER_RUN = 24;

export interface RecurrenceRule {
  date: string;                       // ancla
  recurrenceMonths: number | null;
  recurrenceEndDate: string | null;
  recurrenceLastDate: string | null;  // marca
}
/** Fecha de la ocurrencia n (n ≥ 1): addMonths(date, n · months). */
export function recurrenceOccurrence(rule: RecurrenceRule & { recurrenceMonths: number }, n: number): string;
/** Primera ocurrencia > marca y ≤ fin, o null (también si no es serie). */
export function nextRecurrenceDate(rule: RecurrenceRule): string | null;
/** Ocurrencias pendientes ≤ today, ascendentes, como mucho `limit` (por defecto 24). */
export function pendingRecurrences(rule: RecurrenceRule, today: string, limit?: number): string[];
/** Corte: última ocurrencia (n ≥ 1) < today según ancla e intervalo, ignorando la marca; null si no hay o no es serie. */
export function recurrenceCutoff(rule: Pick<RecurrenceRule, 'date' | 'recurrenceMonths'>, today: string): string | null;
/**
 * Marca a guardar tras crear/editar (R24, R25). `previous` = fila guardada (null al crear).
 * - resultado no recurrente → marca guardada (se conserva).
 * - activación (previous null o sin recurrencia) o cambio de date/recurrenceMonths → max(marca guardada, corte).
 * - resto → marca guardada.
 */
export function resolveRecurrenceWatermark(
  previous: Pick<RecurrenceRule, 'date' | 'recurrenceMonths' | 'recurrenceLastDate'> | null,
  next: Pick<RecurrenceRule, 'date' | 'recurrenceMonths'>,
  today: string,
): string | null;
export function recurringExpenseDedupeKey(expenseId: string, date: string): string; // `expense_recurring:${id}:${date}`
export function recurringExpenseNotification(
  expense: { id: string; title: string | null },
  vehicle: { id: string; name: string | null; make: string; model: string },
  date: string,
): NotificationDraft; // type 'expense_recurring_created', title = expense.title ?? vehicleName(vehicle), body = vehicleName(vehicle)
```

`addMonths` se reutiliza de `domain/schedules.ts`. El bucle avanza n desde 1 y se salta las ocurrencias ≤ marca; está acotado por las fechas (como mucho ~12·años·intervalo iteraciones).

## `packages/shared` — esquemas y enums

- `enums.ts`: `'expense_recurring_created'` en `NOTIFICATION_TYPES` (columna sin CHECK: no requiere migración).
- `schemas/expenses.ts`:
  - `expenseFieldsSchema` se **exporta** y no cambia (es la base del export).
  - `expenseRecurrenceFields = { recurrenceMonths: z.number().int().min(1).max(120).nullable().optional(), recurrenceEndDate: isoDateSchema.nullable().optional() }`.
  - `createExpenseSchema = expenseFieldsSchema.extend(expenseRecurrenceFields)`; `updateExpenseSchema = createExpenseSchema.partial()`. Sin `refine` (R3 depende de valores resultantes, lo comprueba el servicio).
  - `expenseSchema` (DTO) + `recurrenceMonths: z.number().int().nullable()`, `recurrenceEndDate: isoDateSchema.nullable()`, `nextRecurrenceDate: isoDateSchema.nullable()`. La marca no sale en el DTO.
- `schemas/admin.ts`: `'recurring-expenses'` en `JOB_NAMES` y en el `z.enum` de `notificationJobSummarySchema`.
- `schemas/data-export.ts`: `expenseExportSchema = expenseFieldsSchema.required().extend({ id, createdAt, updatedAt, recurrenceMonths: z.number().int().min(1).max(120).nullable().default(null), recurrenceEndDate: isoDateSchema.nullable().default(null), recurrenceLastDate: isoDateSchema.nullable().default(null) }).refine(fin ≥ date, { path: ['recurrenceEndDate'] })`. Los campos van **después** de `.required()` porque este quita los `default` (`specs/data-import-strict-schemas`). `DATA_EXPORT_FORMAT_VERSION` sigue en 1. `checkIntegrity` no cambia (no hay referencias nuevas).
- `domain/data-export-builder.ts`: `DataExportExpenseRow` deja de derivarse del DTO (`Expense` gana `nextRecurrenceDate`, que la fila no tiene) y se declara con las columnas, incluidas las tres de recurrencia; el mapeo explícito las añade.

## API

| Archivo | Cambio |
|---|---|
| `packages/db/src/schema/expenses.ts` | Columnas `recurrenceMonths`, `recurrenceEndDate`, `recurrenceLastDate` |
| `apps/api/src/modules/expenses/service.ts` | `toDto` añade `nextRecurrenceDate` y omite `recurrenceLastDate`; `create`/`update` calculan los valores resultantes, normalizan (R4), fijan la marca con `resolveRecurrenceWatermark(fila guardada, resultado, todayIn(settings.get(userId).timezone))` (R24, R25; el `today` ya se calcula para la fecha futura) y validan fin ≥ fecha con `BadRequestError('Validation failed', [{ path: 'recurrenceEndDate', … }])` (con `errors`, para que `formErrorFor` de la web no lo confunda con la fecha futura) |
| `apps/api/src/modules/expenses/repository.ts` | `listRecurringForActiveVehicles()` (series con vehículo activo, usuario activo, datos del vehículo para el nombre y `timezone`/`reminderHour` del dueño, como `documents.listForActiveVehicles`); `findSeries(tx, id)` (relectura dentro de la tx) y `advanceWatermark(tx, id, from, to): boolean` (`UPDATE … SET recurrence_last_date = to WHERE id = ? AND recurrence_months IS NOT NULL AND recurrence_last_date IS from`, devuelve `changes === 1`) |
| `apps/api/src/jobs/recurring-expenses.job.ts` (nuevo) | `readRecurringExpenses(db, now)` (lectura), `applyRecurringExpenses({ db, now, series })` (escritura), `runRecurringExpenses({ db, now, dispatcher })` que las compone y `startRecurringExpensesJob({ enabled, run, logger })`, `RECURRING_EXPENSES_CRON = '0 * * * *'` |
| `apps/api/src/jobs/reminders.job.ts` | Exporta `atReminderTime` para reutilizarlo |
| `apps/api/src/jobs/registry.ts` | Entrada `'recurring-expenses'` |
| `apps/api/src/server.ts` | Import dinámico, arranque con `config.REMINDERS_ENABLED` y `stop()` en el cierre |
| `apps/api/src/modules/notification-channels/messages.ts` | `expense_recurring_created`: «Gasto recurrente registrado» / «Recurring expense added» |
| `apps/api/src/modules/data-export/repository.ts` | Nada (selecciona todas las columnas); el builder mapea |
| `apps/api/src/modules/data-import/service.ts` | `buildPlan` copia los tres campos |

**Contrato HTTP**: sin rutas nuevas. `POST`/`PATCH /api/vehicles/:id/expenses[/:expenseId]` aceptan `recurrenceMonths?: number | null`, `recurrenceEndDate?: string | null`; todas las respuestas de gasto llevan `recurrenceMonths`, `recurrenceEndDate`, `nextRecurrenceDate`. Errores: 400 validación zod (R2), 400 `Validation failed` con `errors[{ path: 'recurrenceEndDate' }]` (R3), 400 fecha futura y 404 como hoy. `POST /api/admin/jobs/recurring-expenses/run` → 200 `{ job, evaluated, created, failed }`. La especificación OpenAPI recoge los campos sola.

**`runRecurringExpenses`**:

1. **Lectura** (`readRecurringExpenses`): `series = atReminderTime(repo.listRecurringForActiveVehicles(), now)` → `evaluated = series.length`.
2. **Escritura** (`applyRecurringExpenses`), en **una transacción síncrona** `db.transaction(fn, { behavior: 'immediate' })`: toma el bloqueo de escritura al empezar (con `busy_timeout = 5000` ya configurado espera al otro proceso en vez de fallar con `SQLITE_BUSY_SNAPSHOT` al subir de lectura a escritura en WAL). Por serie leída:
   1. `fresh = findSeries(tx, id)`; si ya no existe o no es serie, se salta.
   2. `dates = pendingRecurrences(fresh, serie.today)`; si está vacío, se salta.
   3. `advanceWatermark(tx, id, fresh.recurrenceLastDate, last(dates))`; si devuelve false (0 filas), se salta la serie sin insertar nada (R26).
   4. Inserta una copia por fecha con los campos de `fresh` (`createdAt = now`) y acumula un borrador `recurringExpenseNotification` por copia.
   Al final `notifications.createMany(rows)` con el repositorio sobre la tx.
3. Fuera de la transacción: `dispatcher.dispatch(created)` (las notificaciones quedan guardadas antes de cualquier I/O de red, como en `reminders`).
4. `created` = copias creadas; `failed` = envíos fallidos.

**Idempotencia** (R8, R26). La marca se escribe en la misma transacción que las copias y sus notificaciones. Dentro de un proceso, las transacciones de better-sqlite3 son síncronas y no se intercalan (cron + admin). Entre procesos (CLI `job recurring-expenses` mientras corre el cron del servidor), la lista del paso 1 puede estar desactualizada: la relectura dentro de la transacción inmediata calcula las fechas sobre la marca actual, y la actualización condicional `recurrence_last_date IS <valor releído>` es la segunda barrera: si la marca no es la esperada, la serie no inserta nada. La clave `dedupeKey` de la notificación (`onConflictDoNothing`) no basta sola porque no protege la copia.

**Cambios de Gate 2** (R27, R28):

- Un PATCH nunca baja la marca. `repository.update` no acepta `recurrenceLastDate` en `changes`; la sube con `raiseWatermarkTo` (`max(coalesce(marca, x), x)` en el mismo UPDATE), y solo cuando la marca resuelta difiere de la leída. En local se aplica la misma regla.
- La actualización condicional de la marca en el job (`advanceWatermark`) incluye un `EXISTS` con `activeVehicleFilter` y `activeUserFilter`. Si el vehículo se vendió o archivó, o el usuario se desactivó entre la lectura y la escritura, la serie no inserta nada.

## Modo local (`apps/web/src/lib/data-source/local/`)

| Archivo | Cambio |
|---|---|
| `expenses.ts` | `toDto` con `nextRecurrenceDate`; `create`/`update` con la misma normalización, la marca de `resolveRecurrenceWatermark(…, localToday(db))` y el mismo 400 (R17) |
| `recurring-expenses.ts` (nuevo) | `generateLocalRecurringExpenses(db, today, now): Promise<NotificationDraft[]>`: lee las series de vehículos activos del usuario local, inserta copias y actualiza marcas dentro de `db.transaction(async (tx) => …)`, y devuelve los borradores |
| `notifications.ts` | `generateLocalReminders` la llama dentro de `if (isReminderTime(…))` y guarda sus borradores con los demás (`onConflictDoNothing` por `dedupeKey`). Las copias y sus notificaciones van en la **misma** transacción (el insert de notificaciones se mueve dentro o la función recibe `tx`) |
| `data-export.ts` | Nada: `getTableColumns(expenses)` ya trae las columnas y el builder mapea |

**Concurrencia en local**: no hay otro proceso; todas las operaciones del `DataSource` local pasan por la cola `serialized`, así que la generación y una edición de la serie no se intercalan. No hace falta la actualización condicional de R26 (se puede reutilizar la misma secuencia relectura → condicional por simetría, sin test propio).

Punto de enganche: solo `notifications.list()`, que ya está en la cola `serialized` y se llama al arrancar, en el `resume` (`LocalRemindersRefresh`) y cada 60 s; `DeviceNotificationsSync` muestra cada fila nueva como notificación del teléfono (el «canal» del modo local). El import local sigue en 501.

## Web

- `apps/web/src/i18n/locales/{es,en}.json`: `notifications.types.expense_recurring_created` con los mismos textos que `messages.ts`.
- Fixtures tipados como `Expense` en tests web que dejen de compilar: añadir `recurrenceMonths: null, recurrenceEndDate: null, nextRecurrenceDate: null`. Sin cambios de UI (#121).

## Docs

`docs/PLAN.md` (modelo de datos de `expenses` y Fase 10), `docs/self-hosting.md` (`REMINDERS_ENABLED` y la lista de jobs manuales), README si lista los tipos de aviso o los jobs, y `CHANGELOG.md` › `[Unreleased]` › Added.

## Alternativas descartadas

1. **Tabla aparte `recurring_expenses`** (plantilla + intervalo) de la que salen los gastos. Duplica los campos del gasto, obliga a otro CRUD, otro DataSource y otro array del export, y #121 tendría que crear dos cosas desde un formulario. La recurrencia como columnas del gasto encaja con «un gasto puede marcarse como recurrente».
2. **Enlace copia → serie (`recurrence_source_id`, FK `set null`) con índice único `(source_id, date)`** para la idempotencia. El índice no evita regenerar una copia borrada (deja de existir la fila) y choca con copias cuya fecha el usuario edita; además exige remapear el id y ordenar inserts en el import y una comprobación más en `checkIntegrity`. La marca resuelve la idempotencia sin nada de eso. Si #121 necesita marcar «creado automáticamente», se añade entonces.
3. **Meter la generación en el job `reminders`.** Mezclaría su resumen (`evaluated` cuenta planes y documentos) y su manejo de errores; un job propio da un resumen claro y se lanza a mano por separado.
4. **Rellenar el pasado al activar la recurrencia** (con el tope de 24 por serie y ejecución). Era la decisión 4 del primer borrador: marcar como recurrente un gasto antiguo creaba y notificaba de golpe meses o años de copias que el usuario probablemente ya registró a mano. Descartada en Gate 1: la activación fija la marca en el corte (R24) y el relleno queda para ejecuciones perdidas.
5. **Bloqueo entre procesos** (fichero de lock o fila en una tabla de locks) para que el CLI y el cron no corran a la vez. Añade estado que hay que limpiar si un proceso muere; la transacción inmediata con relectura y actualización condicional consigue lo mismo con SQLite.
6. **Encadenar `addMonths` desde la última copia.** Deriva al final de mes (31 ene → 28 feb → 28 mar); se calcula siempre desde el ancla.
7. **Generar en local también en `expenses.list()`.** Mantiene la lista siempre al día, pero crea notificaciones desde una consulta de lectura de otra pantalla y duplica el enganche; la bandeja ya cubre arranque y primer plano.

## Riesgos

- **Relleno tras una caída larga**: si el job no corre en meses, la primera ejecución crea y notifica hasta 24 por serie; el tope evita picos.
- **Ocurrencia de hoy ya registrada a mano**: al activar una serie cuya ocurrencia cae hoy, se crea esa copia aunque el usuario la hubiera apuntado; la borra y no vuelve (R8).
- **Cambiar ancla o intervalo durante una caída del job** descarta las ocurrencias perdidas anteriores a hoy (R25 las pone tras el corte). Se acepta: el usuario está editando la serie y ve `nextRecurrenceDate`.
- **Transacción inmediata**: si el otro proceso tiene el bloqueo más de 5 s (`busy_timeout`), la ejecución falla con `SQLITE_BUSY` y no escribe nada; la siguiente lo recupera. Las transacciones del job son cortas.
- **Lista de gastos desactualizada** hasta su siguiente refetch tras una generación (servidor y local): React Query la refresca al volver a la pantalla o al foco.
- El export gana campos con `default(null)`: un zip nuevo importado en una versión anterior falla por la validación estricta (ya era así con cualquier campo nuevo; la importación entre versiones solo se garantiza hacia delante).
- Cambiar el `Expense` DTO rompe la compilación de fixtures web; mecánico.

## Fuera de alcance

- UI de recurrencia y renovación de documentos con gasto (#121).
- Recurrencia por días/semanas o por km; recurrencias en repostajes o mantenimientos.
- Importar un zip en el modo local (sigue en 501).

## Decisiones a validar (Gate 1)

1. **Sin enlace copia → serie** (alternativa 2). Las copias son gastos normales; no se puede saber cuáles generó una serie.
2. **Generación a la hora de aviso del usuario** (`reminderHour`, como `reminders`), no a medianoche: el gasto y su aviso llegan a una hora razonable. Antes de esa hora `nextRecurrenceDate` puede ser hoy.
3. **El job se programa con `REMINDERS_ENABLED`** (no hay variable nueva). Con `false` no se generan gastos automáticamente salvo lanzando el job a mano; se documenta.
4. **Activar no rellena el pasado** (aprobado en Gate 1): marca = `max(marca guardada, última ocurrencia < hoy)`. **La ocurrencia de hoy se genera** (es pendiente). El relleno con tope de 24 por serie y ejecución queda solo para ejecuciones perdidas y vehículos/cuentas reactivados.
5. **Vehículo vendido/archivado o usuario desactivado**: no se genera; si el vehículo vuelve a estar activo, se crean las ocurrencias pendientes (con el tope).
6. **Notificación**: título = título del gasto o, sin título, nombre del vehículo; cuerpo = nombre del vehículo. Una por copia, también en el relleno.
7. **Intervalo máximo 120 meses** (los planes de mantenimiento admiten 240; diez años basta para un gasto).
8. **Cambiar ancla o intervalo de una serie** aplica la misma regla que la activación (R25): la marca nunca baja y no se generan fechas anteriores a hoy.
9. **Idempotencia entre procesos** con transacción `immediate`, relectura de la serie y actualización condicional de la marca (R26). En local basta la cola `serialized`.
10. **El import restaura la marca tal cual** (R20), sin aplicar R24: un zip exportado por esta versión ya trae la marca fijada en la activación.
