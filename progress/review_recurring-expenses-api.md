# Review — #120 recurring-expenses-api

**Veredicto:** APPROVED

Revisado: `git diff main...HEAD` (solo el spec y `feature_list.json`), `git diff` y los archivos sin trackear (`recurring-expenses.job.ts`, `local/recurring-expenses.ts`, `domain/recurring-expenses.ts` y su test, `apps/api/test/recurring-expenses.test.ts`, migración `0018` y su snapshot). `pnpm harness --full` ejecutado por el reviewer: verde (shared 386, db 3, api 953, web 1089 tests; lint y typecheck OK).

## Trazabilidad requirements ↔ tests

- R1: [x] `apps/api/test/expenses.test.ts` › recurrence › `stores the recurrence and returns the next date`. Comprueba el 201 con los campos y `nextRecurrenceDate`, la fila en BD, que GET y la lista devuelven lo mismo y que un PATCH los mantiene o los cambia. Además, `packages/shared/src/schemas/expenses.test.ts` › `validates the recurrence fields`.
- R2: [x] `expenses.test.ts` › `rejects an invalid recurrence without writing`. Con 0, 121 y 1.5, en POST y en PATCH, responde 400 `application/problem+json` con `errors[{path:'recurrenceMonths'}]` y la BD sigue vacía o sin cambios.
- R3: [x] mismo test. El fin anterior a la fecha en POST, y en PATCH solo de `date` o solo de `recurrenceEndDate`, responde 400 `Validation failed` con `errors[{path:'recurrenceEndDate'}]` y la lista no cambia.
- R4: [x] `expenses.test.ts` › `clears the end date when the recurrence is removed`. Cubre el PATCH a null, un POST con fin y sin intervalo, y un PATCH de solo el fin sobre un gasto no recurrente, y lo comprueba también en la BD.
- R5: [x] `packages/shared/src/domain/recurring-expenses.test.ts` › `returns the next date after the watermark and within the end date` (sin marca, con marca, con el intervalo cambiado, con el fin y sin serie), más los valores de la API en los tests de R1 y R24.
- R6: [x] `recurring-expenses.test.ts` (shared) › `computes occurrences from the anchor without month-end drift`: 31 ene → 28 feb, 31 mar, 30 abr y 31 may, y 29 feb anual → 28 feb y 29 feb en 2028.
- R7: [x] `apps/api/test/recurring-expenses.test.ts` › `creates the due occurrence as a copy and moves the watermark`. Compara la fila completa de la copia (mismos campos, fecha de la ocurrencia, recurrencia a null, `createdAt = now`), la marca y que `nextRecurrenceDate` avanza.
- R8: [x] `creates each occurrence once across runs, even after deleting a copy`: la segunda ejecución da `created: 0`, la copia borrada no vuelve y la ocurrencia del mes siguiente se crea una sola vez.
- R9: [x] `catches up missed occurrences up to today, capped per run`: 3 ascendentes, 30 que se reparten en 24 + 6, nada después de hoy ni del fin. La reactivación del vehículo o de la cuenta está en `skips sold or archived…`, y la función pura en `lists pending occurrences up to today, capped`.
- R10: [x] `skips sold or archived vehicles, disabled users and owners before their reminder hour`: `evaluated: 0` y ninguna copia ni notificación, después solo Carol a su hora, y el vehículo vendido sigue sin copias.
- R11: [x] `notifies each created expense in-app and through the channels`: compara las filas completas (tipo, clave `expense_recurring:<id>:<fecha>`, título con y sin título del gasto, cuerpo y enlace).
- R12: [x] mismo test. El webhook recibe «Gasto recurrente registrado: …» (es) y «Recurring expense added: …» (en). Con el canal fallando, `failed: 2` y las copias y notificaciones siguen guardadas.
- R13: [x] `stops generating when the recurrence is removed or the series deleted, keeping the copies`.
- R14: [x] `applies series edits only to future occurrences`: la copia anterior conserva el coste y el título, la nueva usa los nuevos, y `nextRecurrenceDate` tiene en cuenta el nuevo intervalo.
- R15: [x] `apps/api/test/admin-jobs.test.ts` › `runs the recurring expenses job` y `apps/api/test/job-cli.test.ts` › `runs recurring-expenses from the CLI`. Los dos comprueban el resumen exacto, la copia y la notificación.
- R16: [x] `schedules the job hourly only when reminders are enabled`: con `enabled: false` devuelve null y con `true`, el patrón `0 * * * *`. Arranque y parada en `server.ts`.
- R17: [x] `local-data-source.test.ts` › expense recurrence, sus 3 tests. Tienen los mismos casos que la API, comparan el problema 400 completo con `toEqual` y comprueban `writes()` vacío.
- R18: [x] `local-notifications.test.ts` › recurring expenses, sus 3 tests. Comprueban la fila de la copia, la marca, la notificación igual a `recurringExpenseNotification`, que no se repite, que la copia borrada no vuelve, el tope 24 + 6, los vehículos inactivos y la hora de aviso.
- R19: [x] `apps/api/test/data-export.test.ts` › `exports the expense recurrence`, `data-export-builder.test.ts` › `exports the expense recurrence` y `local-export.test.ts` › `exports the expense recurrence`. Los tres comprueban los tres campos y que `nextRecurrenceDate` no sale en el export.
- R20: [x] `data-import.test.ts` › `imports the expense recurrence without regenerating past occurrences`: se restaura la marca y el job solo crea en B la copia de `2026-12-15`.
- R21: [x] `data-import.test.ts` › `imports a v1 zip without recurrence fields`. Quita las claves (`not.toContain('"recurrence')`), comprueba `formatVersion` 1, el 201 y las filas con los tres campos a null. También `data-export.test.ts` (shared) › `defaults the expense recurrence to null in a v1 document`.
- R22: [x] `data-import.test.ts` › `rejects an expense recurrence ending before its date`, que cubre el fin anterior a la fecha y también `recurrenceMonths: 121`. Usa `expectRejected` (400 y BD y disco sin cambios) y comprueba las rutas de `errors`.
- R23: [x] `pnpm harness --full` en verde, ejecutado por el reviewer.
- R24: [x] `expenses.test.ts` › `does not backfill when activating a recurrence`. Cubre el POST de hace 5 meses (marca = corte, `nextRecurrenceDate` = hoy), el PATCH de null a 1, quitarla y reactivarla con la marca conservada antes y después del corte, y una ocurrencia de hoy (marca null). En el job, `generates only from today on after activating an old expense` crea solo hoy y el 20, nada anterior. En local, `does not backfill when activating or changing a recurrence`. En shared, `computes the cutoff…` y `resolves the watermark on activation without backfilling`.
- R25: [x] `expenses.test.ts` › `does not backfill when the anchor or interval change`: el coste o el fin no tocan la marca, el intervalo y el ancla la suben al corte nuevo y un corte anterior no la baja. Tiene su equivalente en local y en shared (`resolves the watermark when the anchor or interval change`).
- R26: [x] `recurring-expenses.test.ts` › `does not duplicate occurrences when two runs share a stale read`: la misma lectura aplicada dos veces da una sola copia y una sola notificación. `skips a series whose watermark changed between read and write`: mueve la marca entre la lectura y la escritura, y no se crean copias ni notificaciones. También prueba `advanceWatermark` directamente con una marca inesperada (null y una anterior), con la correcta y sobre un gasto que ya no es serie.

## Tasks

- T1..T21: [x] (ninguna `[ ]` en `tasks.md`)

## Checkpoints

- C1: [x] harness con código 0, una sola feature activa (#120 `in_progress`) y rama `feat/recurring-expenses-api`.
- C2: [x] están los tres ficheros del spec, los requirements en EARS con su tabla de acceptance, las tasks `[x]` y cada R tiene un test leído y concreto.
- C3: [x] el diff se ciñe a `design.md`. Las desviaciones están juzgadas abajo y no hay cambios de otras features.
- C4: [x] los módulos siguen `routes/service/repository`, los esquemas vienen de `@ikrive/shared` y la propiedad sigue con 404 (`requireExpense` y `requireVehicle` no cambian). Los errores son `AppError`. La migración se generó con drizzle-kit y está incluida. Las etiquetas existen en `es.json` y `en.json`, y la lógica pura está en shared con tests.
- C5: [x] sin `any`, `@ts-ignore`, `console.log` ni TODOs nuevos. Las fechas van como `YYYY-MM-DD`. No hay ficheros subidos.
- C6: [x] harness verde y tests con SQLite en memoria (o en fichero en el CLI), sin mocks de BD. No hay UI nueva (solo la etiqueta del tipo), así que no hacen falta capturas.
- C7: [x] `impl_recurring-expenses-api.md` incluye los archivos, el mapa R → test y la salida. `current.md` está actualizado y `docs/PLAN.md` refleja el modelo y el job.

## Puntos pedidos por el leader

- **R24/R25 (la marca no rellena el pasado).** En la API, `service.ts` calcula los valores resultantes y llama a `resolveRecurrenceWatermark(previous, next, todayIn(tz))` tanto en `create` (previous null) como en `update`. Local hace lo mismo con `localToday`. La función pura usa `max(stored, cutoff)` solo al activar o al cambiar `date` o `recurrenceMonths`. En cualquier otro caso, y también al quitar la recurrencia, conserva la marca. `recurrenceCutoff` devuelve la última ocurrencia estrictamente anterior a hoy, de modo que la de hoy queda pendiente. Lo he revisado a mano, incluido el arranque de `firstIndexFrom` (empieza en el mes de la fecha buscada, lo cual es correcto porque `addMonths` recorta el día y nunca cambia de mes). Correcto en API y en local.
- **R26.** `applyRecurringExpenses` abre `db.transaction(fn, { behavior: 'immediate' })`, vuelve a leer con `findSeries(tx)`, calcula las pendientes sobre la marca actual y llama a `advanceWatermark` con `WHERE id = ? AND recurrence_months IS NOT NULL AND recurrence_last_date IS ?`. El `IS` con un parámetro null funciona en SQLite, y si `changes !== 1` se salta la serie antes de insertar. Correcto.
- **Zips v1 antiguos.** En `expenseExportSchema` los tres campos van después de `.required()`, con `.nullable().default(null)`. Lo prueban un test de shared y otro de la API con las claves eliminadas.
- **Notificaciones en la misma transacción que las copias y antes del envío.** `createNotificationsRepository(tx).createMany(rows)` va dentro de la transacción y `dispatcher.dispatch` se llama fuera, después del commit. En local, copias y notificaciones van en un solo `db.transaction`. Correcto.

## Desviaciones del implementer

1. **R3 con `AppError(400, 'Validation failed', …)`: aceptada.** `BadRequestError('Validation failed', …)` habría dado `title: 'Bad Request'` y `detail: 'Validation failed'`, en contra del contrato HTTP del design («400 `Validation failed` con `errors[...]`»). La versión implementada cumple el contrato y sigue el precedente de `fuel-logs/service.ts:82`.
2. **`DataExportExpenseRow` sin redeclarar: aceptada.** He comprobado que en `data-export-builder.ts:22` el `Expense` es `DataExportVehicle['expenses'][number]`, el tipo del export, no el DTO. Gana los campos con el esquema y no arrastra `nextRecurrenceDate`.
3. **`insertCopies` y `createNotificationsRepository(db: Db | Tx)`: aceptada.** Mantienen las escrituras en el repositorio y son lo que pedía «el repositorio sobre la tx».
4. **Local con `tx` y `activeVehicle` movido a `local/vehicles.ts`: aceptada.** El design permitía expresamente que la función recibiera `tx`. Mover `activeVehicle` es un movimiento mínimo que evita un import circular.
5. **Snapshot de equivalencia CSV sin regenerar: aceptada.** El snapshot es la línea base grabada antes de `local-csv-import-speed`, y regenerarlo le quitaría valor. Reducir `storedImportRows` a las columnas que escribe el import lo conserva, y las columnas nuevas no tienen default ni las escribe el import (el test de la API sí comprueba que quedan a null). Ver el aviso 3.
6. (nota 6) **`updatedAt` de la serie al mover la marca:** no la prohíbe el spec. Va a avisos.

## Hallazgos

Ninguno bloqueante.

## Avisos para el humano (no bloquean)

1. `apps/api/src/modules/expenses/service.ts` (`update`): cualquier PATCH de un gasto reescribe `recurrenceLastDate` con el valor resuelto a partir de la fila leída, fuera de una transacción. Si el CLI `job recurring-expenses` (otro proceso) mueve la marca entre la lectura y la escritura del PATCH, este la devuelve al valor anterior y la siguiente ejecución duplicaría la copia, aunque no la notificación, que se deduplica por clave. La ventana es de microsegundos y R26 solo cubre job contra job, así que no viola el spec. Si se quiere cerrar, basta con escribir la marca solo cuando cambia, o hacer la escritura condicional.
2. `applyRecurringExpenses` no vuelve a comprobar dentro de la transacción que el vehículo y el usuario sigan activos. Si se archiva el vehículo entre la lectura y la escritura, se crearían sus copias pendientes. Ventana mínima.
3. `apps/web/src/test/csv-import-dataset.ts`: `storedImportRows` ya no compara columnas de `expenses` que se añadan en el futuro. Si alguna vez el import escribe una, hay que añadirla allí.
4. En local, a partir de la hora de aviso, cada `notifications.list()` (cada 60 s) abre una transacción de escritura aunque no haya nada pendiente. Es barato, pero se puede evitar si la consulta de series se hace antes de abrir la transacción.
5. Mover la marca actualiza `updatedAt` de la serie (`$onUpdateFn`). Si #121 ordena o muestra «editado» por `updatedAt`, cambiará cuando corra el job.

## Cambios requeridos

Ninguno.

## Re-revisión tras Gate 2

**Veredicto:** APPROVED

Alcance: avisos 1 y 2 de esta review, que el humano pidió corregir en Gate 2 («Notas del humano» en `progress/current.md`). Revisado el `git diff HEAD` de `apps/api/src/modules/expenses/{repository,service}.ts`, `apps/api/src/jobs/recurring-expenses.job.ts`, `apps/web/src/lib/data-source/local/expenses.ts`, los tests nuevos, `requirements.md` (R27, R28), `tasks.md` (T22–T24) y `progress/impl_recurring-expenses-api.md`. `pnpm harness --full` lo ejecutó el leader y salió en verde (api 955, web 1090). No lo he vuelto a ejecutar ni he lanzado pruebas de carga.

### Aviso 1: un PATCH no devuelve la marca a un valor anterior (R27)
- `repository.update` ya no acepta `recurrenceLastDate` en `changes` (lo impide el tipo). Con `raiseWatermarkTo`, el mismo UPDATE escribe `max(coalesce(marca, x), x)`, así que la marca nunca baja aunque el job la haya movido después de la lectura.
- `service.update` solo pasa la marca cuando la resuelta difiere de la leída. `resolveRecurrenceWatermark` siempre devuelve un valor mayor o igual que la marca guardada, así que con una marca no nula nunca sale null. Por eso no escribir el null no pierde ningún caso: quitar la recurrencia conserva la marca, como ya hacía antes según R24 y R25.
- En local se aplica la misma regla, con `max` en el UPDATE.
- Tests: `apps/api/test/recurring-expenses.test.ts` › `does not move back a watermark the job moved while an edit was in flight` usa el servicio real con un `find` que ejecuta el job entre la lectura y la escritura. Prueba dos casos: un PATCH que no cambia la marca y otro que la sube por debajo de la del job. En los dos la marca queda en `2026-12-15`, la siguiente ejecución da `created: 0`, no hay copias duplicadas y cada copia tiene una sola notificación. Además hay un caso de control sin el job en medio, en el que la marca sube al corte. Con el código anterior los dos casos habrían fallado: escribía `2026-09-15` y `2026-12-01` respectivamente. `local-data-source.test.ts` › `does not move back a watermark moved while an edit was in flight` mete la escritura justo después del SELECT del gasto y comprueba con `between === null` que de verdad se ejecutó. [x]

### Aviso 2: la transacción del job vuelve a comprobar que el vehículo y el usuario siguen activos (R28)
- `advanceWatermark` añade un `EXISTS` correlacionado (`vehicles.id = expenses.vehicle_id` con `activeVehicleFilter` y `activeUserFilter`). Si la marca no se mueve, `applyRecurringExpenses` salta la serie antes de insertar copias o notificaciones, todo dentro de la transacción `immediate`.
- Test: `skips a series whose vehicle or owner stopped being active between read and write`. Después de la lectura se archiva un vehículo, se vende otro y se desactiva el usuario. Resultado: `created: 0`, sin copias ni notificaciones y con las tres marcas en null. Al desarchivar, se crea la ocurrencia pendiente. Con el código anterior habría creado copias. [x]
- En local no cambia nada, y la justificación de T23 es válida: la lectura con `activeVehicle` va en la misma transacción que la escritura, y en local no hay cuentas desactivadas.

### Trazabilidad, tasks y regresiones
- R27 y R28: [x] (tests citados arriba, con aserciones concretas).
- T22–T24: [x]. No queda ninguna tarea `[ ]` en `tasks.md`.
- Los tests anteriores de R24, R25 y R26 siguen ahí, sin cambios en sus aserciones, y el harness está en verde. No veo cambios fuera de lo que piden los dos avisos.
- Checkpoints C1–C7: se mantienen [x].

### Avisos para el humano (no bloquean)
1. `specs/recurring-expenses-api/design.md` no menciona R27 ni R28. El detalle del diseño está en T22, T23 y en `impl_*.md`. Si se quiere que el diseño refleje el código, basta con añadir dos líneas en «Idempotencia».
2. Los avisos 3, 4 y 5 de la review original siguen abiertos. Son informativos.

### Cambios requeridos
Ninguno.
