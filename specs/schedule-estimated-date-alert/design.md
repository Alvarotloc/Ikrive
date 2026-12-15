# Design — schedule-estimated-date-alert

Toda la lógica vive en `computeScheduleDue` (`packages/shared`), la función pura que ya usan la API (DTO, `reminders.job`, feed iCal) y el modo local (DTO y `generateLocalReminders`). Cambiarla ahí cubre servidor y local sin tocar repositorios, jobs, tablas ni tipos de notificación.

## Decisiones a validar en Gate 1

1. **La fecha estimada solo lleva a `due_soon`, nunca a `overdue`** (R2). Una estimación pasada con km sin alcanzar sigue siendo «próximo»: vencido es un hecho (fecha por meses o km reales), no una previsión. Además, si la estimación diera `overdue`, el `overdue` real por km compartiría clave y no avisaría.
2. **Mismo tipo `schedule_due_soon` y misma `reminderDedupeKey`** (`schedule:<id>:due_soon:<lastDoneDate>:<lastDoneOdometer>`). La clave no depende de la causa, así que el aviso por estimación y el posterior por km del mismo periodo son una sola notificación (R8, R10). Si la media baja y el plan vuelve a `ok` y luego a `due_soon`, tampoco se repite. Sin tipo nuevo, sin migración, sin textos nuevos en `messages.ts` ni en `notifications.types`.
3. **La notificación (in-app y canales) no indica la causa**: el título y el cuerpo siguen siendo los de hoy (título de la regla y vehículo). La causa se ve en la ficha del vehículo, a donde enlaza la notificación (R12). El acceptance pide la indicación en «la UI»; se interpreta como la fila del plan.
4. **Campo nuevo `dueSoonByEstimate: boolean`** en `ScheduleDue` y en `maintenanceScheduleSchema`, siempre presente. `true` solo si el umbral por estimación es la única causa del `due_soon`; si también se alcanza el de meses o el de distancia, `false` (la causa «real» prevalece). Nombre elegido frente a `dueSoonReason: 'months' | 'distance' | 'estimate' | null`: hoy la UI solo necesita distinguir la estimación, y un booleano sigue el patrón de `nextDueDateEstimated`.
5. **Mismo `warnDays` para la fecha por meses y la estimada**; no se añade un umbral propio. La alternativa descartada de `maintenance-schedules-api` (design.md:119, «un único umbral en días aplicado también a la estimada») se descartó porque sustituía al umbral por km; aquí se suma a él, así que una regla solo de km sin datos sigue avisando por `warnDistance` (R3).
6. **Aplica a cualquier regla con `nextDueOdometer`**, también las mixtas (meses + km). Si la fecha por meses es anterior a la estimada, su umbral salta antes, así que no cambia nada para ellas.
7. **Texto UI** (`schedules.dueSoonByEstimate`): es «Próximo por la fecha estimada a tu ritmo actual», en «Due soon by the date estimated at your current pace». Sin «km» para no chocar con usuarios en millas. La insignia sigue diciendo «Próximo».
8. **Decisiones previas que se sustituyen**: R22 de `specs/maintenance-schedules-api/requirements.md` y la decisión 3 de su `design.md:125`; «aviso por fecha estimada» fuera de alcance en `specs/in-app-notifications/design.md:151`; la decisión de `docs/PLAN.md:173`. Se deja una nota en cada uno apuntando a este spec (los specs cerrados no se reescriben).

## Lógica (`packages/shared/src/domain/schedules.ts`)

```ts
export interface ScheduleDue {
  nextDueDate: string | null;
  nextDueDateEstimated: boolean;
  nextDueOdometer: number | null;
  status: ScheduleStatus;
  /** True when the status is due_soon only because the estimated date is within `warnDays`. */
  dueSoonByEstimate: boolean;
}
```

En `computeScheduleDue`, tras calcular `estimatedDate` (sin cambios):

```ts
const overdue = (dateByMonths && today >= dateByMonths) || distanceReached(0);
const soonByMonths = dateByMonths && today >= addDays(dateByMonths, -rule.warnDays);
const soonByDistance = distanceReached(rule.warnDistance);
const soonByEstimate = estimatedDate !== null && today >= addDays(estimatedDate, -rule.warnDays);
const status = overdue ? 'overdue' : soonByMonths || soonByDistance || soonByEstimate ? 'due_soon' : 'ok';
const dueSoonByEstimate = status === 'due_soon' && !soonByMonths && !soonByDistance;
```

Se actualiza el JSDoc de `computeScheduleDue` y de `ScheduleDue.status` («the estimated date is informative» deja de ser cierto).

`reminders.ts` no cambia: `scheduleReminderNotification` sigue usando solo `status`.

## Archivos por capa

| Capa | Archivo | Cambio |
|---|---|---|
| shared | `packages/shared/src/domain/schedules.ts` | `dueSoonByEstimate` y umbral por estimación (arriba). |
| shared | `packages/shared/src/schemas/schedules.ts` | `dueSoonByEstimate: z.boolean()` en `maintenanceScheduleSchema` (OpenAPI lo recoge solo). |
| api | — | Sin cambios de código: `schedules/service.ts` (`toDto`), `reminders.job.ts` y `calendar/service.ts` ya esparcen o consumen `computeScheduleDue`. |
| web local | — | Sin cambios de código: `data-source/local/schedules.ts` (`toDto`) y `local/notifications.ts` (`scheduleReminders`) ídem. |
| web UI | `apps/web/src/features/schedules/schedules-section.tsx` | En `ScheduleRow`, con `schedule.dueSoonByEstimate`, una línea `text-sm text-muted-foreground` bajo la de vencimiento con `t('schedules.dueSoonByEstimate')`. |
| i18n | `apps/web/src/i18n/locales/{es,en}.json` | Clave `schedules.dueSoonByEstimate`. |
| docs | `docs/PLAN.md`, `specs/maintenance-schedules-api/requirements.md` (R22), `specs/maintenance-schedules-api/design.md`, `specs/in-app-notifications/design.md`, `CHANGELOG.md` | Notas de sustitución y entrada `Changed`. |

Sin cambios de BD ni migración.

## Contrato HTTP

Sin rutas nuevas ni errores nuevos. `MaintenanceSchedule` gana `dueSoonByEstimate: boolean` en las respuestas de `GET/POST/PATCH /api/vehicles/:id/schedules[/:scheduleId]`. Clientes de terceros (tokens de API) reciben un campo más; no se quita ninguno. `status` puede valer `due_soon` en reglas que antes eran `ok`.

## Lecturas acotadas (R5)

`reminders.job` y el feed iCal cargan `listRecentReadingsByVehicles(ids, today − 90)`: lecturas de la ventana más todas las de la última fecha de cada vehículo. La estimación usa solo `averageDailyDistance` (ventana de 90 días) y `latestOdometerReading`, ambas incluidas, así que el resultado es el mismo que con todo el historial. No se cambia la consulta; el test `bounded readings give the same due status as the full history` se amplía con una regla `due_soon` solo por estimación (su `toEqual(full)` ya compara el objeto entero, `dueSoonByEstimate` incluido). El feed iCal solo usa fechas, no `status`: no cambia.

## Tests existentes que cambian

- `packages/shared/src/domain/schedules.test.ts` › `ignores the estimated date for the status`: se reescribe como `warns by an estimated date that has passed but never marks it overdue` (mismo fixture: 100 km/día, estimada 2026-05-21 pasada, 13 000 de 15 000 → `due_soon`, `dueSoonByEstimate: true`).
- Los `toEqual` de `computeScheduleDue` en ese archivo añaden `dueSoonByEstimate: false`.
- `apps/api/test/schedules.test.ts` › `returns the computed due fields`: la regla con estimada `today + 30` y `warnDays` 30 pasa de `ok` a `due_soon` con `dueSoonByEstimate: true`; tras `warnDistance: 4000` sigue `due_soon` con `dueSoonByEstimate: false`.
- Fixtures web que construyen `MaintenanceSchedule` (`schedules-section.test.tsx`, `schedules.test.ts`, `schedule-form.test.tsx`, `form.test.ts`, `add-to-calendar.test.tsx`, `maintenance-form.test.tsx`) y `packages/shared/src/domain/calendar.test.ts` si lo construye: añaden `dueSoonByEstimate: false` para que compile.

## Impacto en UI

- Fila del plan: insignia «Próximo» igual; línea extra «Próximo por la fecha estimada a tu ritmo actual» solo con `dueSoonByEstimate`. La línea de vencimiento ya muestra la fecha con «(estimada)».
- Sin estados nuevos de carga/vacío/error. La línea es texto que se ajusta (`break-words`), válida en móvil y en modo oscuro (`text-muted-foreground`).
- El orden de `sortSchedules` no cambia (por `status` y fecha).

## Alternativas descartadas

- **Tipo de notificación nuevo `schedule_due_soon_estimated`**: necesita entrada en `NOTIFICATION_TYPES`, `messages.ts` y los locales, y una clave de dedupe compartida a propósito con `due_soon` para no repetir el aviso al llegar el de km; más superficie para el mismo resultado.
- **Estado nuevo `due_soon_estimated` en `SCHEDULE_STATUSES`**: rompe el contrato de `status`, el orden, las insignias y `schedule_${status}`.
- **La estimación también da `overdue`**: falsa alarma con km sin alcanzar, y el `overdue` real por km quedaría deduplicado (decisión 1).
- **`dueSoonReason` enumerado**: ver decisión 4.

## Riesgos

- Reglas que hoy están `ok` pasan a `due_soon` en cuanto se despliega: el primer `reminders.job` creará esos avisos (una vez por regla y periodo). Es el comportamiento pedido; se menciona en el CHANGELOG.
- La estimación oscila con la media: una regla puede pasar de `due_soon` a `ok` y volver. La clave evita avisos repetidos, pero la insignia puede cambiar de un día a otro.

## Fuera de alcance

- Indicar la causa en el texto de la notificación o de los canales.
- Un umbral en días distinto para la estimación.
- Cambios en el feed iCal o en los eventos del calendario nativo.
