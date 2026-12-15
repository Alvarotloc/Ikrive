# Requirements — schedule-estimated-date-alert

Términos:

- **Fecha estimada**: la fecha que calcula `computeScheduleDue` (`packages/shared/src/domain/schedules.ts`): `latest.date + ceil(max(0, nextDueOdometer − latest.value) / media)`. Es null sin `nextDueOdometer`, sin lecturas o sin media (`averageDailyDistance` null: menos de 2 lecturas en 90 días, menos de 30 días entre ellas o media ≤ 0).
- **Umbral por meses**: hoy ≥ fecha por meses − `warnDays`.
- **Umbral por distancia**: último valor ≥ `nextDueOdometer` − `warnDistance`.
- **Umbral por estimación**: hoy ≥ fecha estimada − `warnDays`.
- **Vencido**: hoy ≥ fecha por meses, o último valor ≥ `nextDueOdometer` (sin cambios, R20 de `maintenance-schedules-api`).

Este spec sustituye R22 de `specs/maintenance-schedules-api` («sin usar nunca la fecha estimada para el estado») y el «fuera de alcance: aviso por fecha estimada» de `specs/in-app-notifications/design.md`.

## Estado (packages/shared)

## R1
MIENTRAS un plan no está vencido, el sistema DEBE devolver `status: 'due_soon'` cuando se alcanza el umbral por estimación, aunque no se alcancen el umbral por meses ni el umbral por distancia.

## R2
SI la fecha estimada ya ha pasado pero el plan no está vencido ENTONCES el sistema DEBE devolver `status: 'due_soon'` (nunca `overdue` por la fecha estimada).

## R3
MIENTRAS la fecha estimada es null, el sistema DEBE calcular `status` solo con la fecha por meses y el último valor del odómetro, con el mismo resultado que antes de esta feature.

## R4
El sistema DEBE devolver en `computeScheduleDue` el campo `dueSoonByEstimate`, `true` solo cuando `status` es `due_soon` y no se alcanzan ni el umbral por meses ni el umbral por distancia, y `false` en cualquier otro caso.

## R5
El sistema DEBE calcular el mismo resultado de `computeScheduleDue` (incluidos `status` y `dueSoonByEstimate`) con las lecturas acotadas de `listRecentReadingsByVehicles(…, today − 90 días)` que con el historial completo.

## API

## R6
CUANDO el usuario lista, lee, crea o edita reglas (`/api/vehicles/:id/schedules`), el sistema DEBE incluir `dueSoonByEstimate` (booleano) en cada regla de la respuesta, declarado en `maintenanceScheduleSchema`.

## R7
CUANDO `runReminders` evalúa una regla que es `due_soon` solo por el umbral por estimación, el sistema DEBE crear una notificación `schedule_due_soon` con la clave `reminderDedupeKey(id, 'due_soon', lastDone…)`.

## R8
SI una regla ya avisada como próxima por estimación alcanza después el umbral por distancia o por meses sin cambiar su último realizado ENTONCES el sistema NO DEBE crear otra notificación `schedule_due_soon`.

## Modo local

## R9
CUANDO `generateLocalReminders` evalúa una regla que es `due_soon` solo por el umbral por estimación, el sistema DEBE guardar el mismo borrador que `scheduleReminderNotification` (tipo `schedule_due_soon`, misma `dedupeKey`).

## R10
SI en el modo local una regla ya avisada como próxima por estimación alcanza después el umbral por distancia sin cambiar su último realizado ENTONCES el sistema NO DEBE guardar otra notificación.

## R11
CUANDO el modo local lista las reglas de un vehículo, el sistema DEBE incluir `dueSoonByEstimate` calculado con `computeScheduleDue`.

## UI

## R12
MIENTRAS una regla tiene `dueSoonByEstimate: true`, la sección «Próximos mantenimientos» DEBE mostrar en su fila el texto `schedules.dueSoonByEstimate` («Próximo por la fecha estimada a tu ritmo actual» / «Due soon by the date estimated at your current pace»).

## R13
MIENTRAS una regla tiene `dueSoonByEstimate: false`, la sección NO DEBE mostrar el texto `schedules.dueSoonByEstimate` en su fila.

## Cierre

## R14
El sistema DEBE pasar `pnpm harness --full` en verde.

## Acceptance → requirements

| Acceptance (`feature_list.json`) | Requirements |
|---|---|
| Un plan por km cuya fecha estimada cae dentro de warn_days pasa a «próximo» aunque falten más km que warn_distance (tests unitarios en packages/shared) | R1, R2, R4, R5 |
| Sin datos suficientes para estimar el ritmo, el comportamiento es el de hoy | R3 |
| Genera una única notificación (dedupe) y no repite el aviso cuando después llega el de km del mismo vencimiento | R6, R7, R8 |
| El modo local genera el mismo aviso | R9, R10, R11 |
| La UI indica cuándo el aviso se debe a la fecha estimada, en es y en | R12, R13 |
| pnpm harness --full pasa en verde | R14 |
