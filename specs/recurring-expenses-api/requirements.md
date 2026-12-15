# Requirements — recurring-expenses-api

Términos:

- **Serie**: un gasto con `recurrenceMonths` no null. Su `date` es el **ancla**.
- **Ocurrencia n** (n ≥ 1): `addMonths(ancla, n · recurrenceMonths)`. Siempre desde el ancla, nunca encadenando (31 ene mensual → 28 feb, 31 mar, 30 abr…).
- **Marca**: `recurrenceLastDate`, fecha de la última ocurrencia ya generada de la serie (null si ninguna).
- **Ocurrencia pendiente**: ocurrencia con fecha > marca (o cualquiera con n ≥ 1 si la marca es null), ≤ `recurrenceEndDate` si la hay y ≤ hoy en la zona horaria del usuario. Una ocurrencia con fecha igual a hoy es pendiente.
- **Corte**: la última ocurrencia (n ≥ 1) con fecha estrictamente anterior a hoy en la zona horaria del usuario, según el ancla y el intervalo resultantes; null si no hay ninguna.
- **Hora de aviso**: `isReminderTime` (`packages/shared/src/domain/reminders.ts`) con la zona y `reminderHour` del usuario, la misma de los jobs `reminders` y `odometer-nudge`.
- **Copia**: el gasto que se crea por una ocurrencia.

## Recurrencia en la API

## R1
CUANDO el usuario crea o edita un gasto (`POST`/`PATCH /api/vehicles/:id/expenses[/:expenseId]`) con `recurrenceMonths` (entero de 1 a 120 o null) y `recurrenceEndDate` (fecha `YYYY-MM-DD` o null, ambos opcionales), el sistema DEBE guardarlos y devolverlos en el gasto de la respuesta, también en `GET`.

## R2
SI `recurrenceMonths` no es un entero entre 1 y 120 ENTONCES el sistema DEBE responder 400 `application/problem+json` con `errors` en la ruta `recurrenceMonths` sin guardar nada.

## R3
SI la `recurrenceEndDate` resultante es anterior a la `date` resultante del gasto ENTONCES el sistema DEBE responder 400 con `errors` en la ruta `recurrenceEndDate` sin guardar nada.

## R4
CUANDO el `recurrenceMonths` resultante de crear o editar es null, el sistema DEBE guardar `recurrenceEndDate` null.

## R5
El sistema DEBE devolver en cada gasto `nextRecurrenceDate`: la primera ocurrencia con fecha posterior a la marca (sin marca, la primera, n = 1) que no pasa de `recurrenceEndDate`, o null si el gasto no es una serie o no quedan ocurrencias.

## R6
El sistema DEBE calcular las ocurrencias como `addMonths(ancla, n · recurrenceMonths)` (función pura en `packages/shared`), de modo que un ancla a final de mes no se desplace de un mes al siguiente.

## Activación sin relleno del pasado

## R24
CUANDO el usuario crea un gasto con `recurrenceMonths` no null, o edita un gasto cuyo `recurrenceMonths` guardado es null y le pone un valor (también al reactivar una recurrencia quitada), el sistema DEBE guardar como marca el máximo entre la marca guardada (null al crear) y el corte, de modo que solo queden pendientes las ocurrencias de hoy en adelante.

## R25
CUANDO el usuario cambia la `date` o el `recurrenceMonths` de un gasto que ya es serie (y sigue siéndolo), el sistema DEBE guardar como marca el máximo entre la marca guardada y el corte calculado con el ancla y el intervalo resultantes.

## Generación en el servidor

## R7
CUANDO el job `recurring-expenses` se ejecuta y el dueño de una serie ha pasado su hora de aviso, el sistema DEBE crear una copia por cada ocurrencia pendiente, con el mismo vehículo, categoría, título, descripción y coste que la serie en ese momento, la fecha de la ocurrencia y sin recurrencia (`recurrenceMonths`, `recurrenceEndDate` y `recurrenceLastDate` null), y mover la marca a la última creada.

## R8
CUANDO el job se ejecuta más de una vez para las mismas ocurrencias, el sistema NO DEBE crear de nuevo una copia ya generada, tampoco si el usuario la ha borrado.

## R9
CUANDO una serie acumula varias ocurrencias pendientes porque el job no corrió (servidor caído, cron desactivado) o su vehículo vuelve a estar activo, el sistema DEBE crearlas todas en orden de fecha, como mucho 24 por serie y ejecución; las que sobren se crean en las ejecuciones siguientes.

## R26
SI la marca de una serie ha cambiado entre la lectura del job y su transacción de escritura (otra ejecución en otro proceso, p. ej. `job recurring-expenses` desde el CLI mientras corre el cron del servidor) ENTONCES el sistema NO DEBE crear copias ni notificaciones de esa serie a partir de la lectura desactualizada.

## R27
SI el job (u otra ejecución en otro proceso) ha movido la marca de una serie entre la lectura y la escritura de un PATCH del gasto ENTONCES el sistema NO DEBE devolver la marca a un valor anterior: el PATCH solo escribe la marca cuando el valor resuelto (R24, R25) difiere del leído, y en ese caso guarda el máximo entre el valor guardado en ese momento y el resuelto, en la misma sentencia. El modo local (R17) sigue la misma regla. *(Añadido en Gate 2, aviso 1 de `progress/review_recurring-expenses-api.md`.)*

## R28
SI el vehículo de una serie se ha vendido o archivado, o su dueño se ha desactivado, entre la lectura del job y su transacción de escritura ENTONCES el sistema NO DEBE crear copias ni notificaciones de esa serie ni mover su marca; la comprobación se hace dentro de la transacción, en la misma escritura condicional de la marca. *(Añadido en Gate 2, aviso 2 de `progress/review_recurring-expenses-api.md`.)*

## R10
MIENTRAS el usuario no ha llegado a su hora de aviso, su vehículo está vendido o archivado, o su cuenta está desactivada, el sistema NO DEBE crear copias de sus series.

## R11
CUANDO el job crea una copia, el sistema DEBE guardar en la misma transacción una notificación `expense_recurring_created` del dueño con la clave `expense_recurring:<id de la serie>:<fecha>`, título = título del gasto o, sin título, nombre del vehículo, cuerpo = nombre del vehículo y enlace `/vehicles/<vehicleId>`.

## R12
CUANDO el job termina de guardar, el sistema DEBE enviar cada notificación nueva por los canales activos del dueño, con la etiqueta del tipo traducida en es y en.

## R13
CUANDO el usuario quita la recurrencia (`recurrenceMonths: null`) o borra la serie, el sistema DEBE conservar las copias ya creadas y NO DEBE crear más.

## R14
CUANDO el usuario edita el coste, el título, el intervalo o el ancla de una serie, el sistema DEBE aplicar el cambio solo a las copias que se creen después, sin modificar las existentes.

## R15
CUANDO un admin lanza el job a mano (`POST /api/admin/jobs/recurring-expenses/run` o `job recurring-expenses`), el sistema DEBE ejecutarlo con las mismas reglas y devolver `{ job: 'recurring-expenses', evaluated, created, failed }`.

## R16
DONDE `REMINDERS_ENABLED` es true, el sistema DEBE programar el job `recurring-expenses` cada hora (`0 * * * *`), y no programarlo si es false.

## Modo local

## R17
El `DataSource` local DEBE aceptar, validar (mismos 400 que R2 y R3), normalizar (R4), fijar la marca como R24 y R25 y devolver los campos de recurrencia y `nextRecurrenceDate` igual que la API.

## R18
CUANDO el modo local lista la bandeja de notificaciones (arranque, vuelta a primer plano y consulta de la campana), el sistema DEBE crear las copias y las notificaciones `expense_recurring_created` con las mismas reglas que R7–R11, en una transacción.

## Export/import

## R19
CUANDO se exporta (API y modo local), el sistema DEBE incluir en cada gasto `recurrenceMonths`, `recurrenceEndDate` y `recurrenceLastDate` con `formatVersion` 1.

## R20
CUANDO se importa un zip con gastos recurrentes, el sistema DEBE restaurar los tres campos, de modo que una ejecución posterior del job no vuelva a crear las ocurrencias anteriores a la marca.

## R21
CUANDO se importa un zip v1 cuyos gastos no tienen los campos de recurrencia, el sistema DEBE importarlos como gastos no recurrentes.

## R22
SI un gasto del zip tiene `recurrenceMonths` fuera de 1–120, o `recurrenceEndDate` anterior a su `date` ENTONCES el sistema DEBE rechazar el import con 400 sin importar nada.

## Cierre

## R23
El sistema DEBE pasar `pnpm harness --full` en verde.

## Acceptance → requirements

| Acceptance (`feature_list.json`) | Requirements |
|---|---|
| Un gasto puede llevar un intervalo en meses (y fecha de fin opcional) y la API devuelve la fecha de la siguiente vez | R1, R2, R3, R4, R5, R6, R24, R25, R27 |
| Al llegar esa fecha se crea un gasto igual con la fecha nueva, una sola vez aunque el job corra varias veces o haya pasado tiempo sin ejecutarse (crea las que falten) | R7, R8, R9, R10, R15, R16, R24, R26, R27, R28 |
| Se notifica al usuario cada gasto creado automáticamente, por la app y sus canales | R11, R12 |
| Quitar la recurrencia o borrar el gasto deja de generar más; los ya creados se conservan | R13, R14 |
| El DataSource local ofrece lo mismo y genera los gastos al abrir la app o volver a primer plano | R17, R18 |
| El zip de export/import conserva la recurrencia y un zip antiguo se sigue importando | R19, R20, R21, R22 |
| pnpm harness --full pasa en verde | R23 |
