# Explore: schedule status and estimated date (schedule-estimated-date-alert)

## 1. Pure logic in packages/shared
`packages/shared/src/domain/schedules.ts`
- `AVERAGE_WINDOW_DAYS = 90` (:5), `MIN_AVERAGE_SPAN_DAYS = 30` (:7); `addDays` (:14), `addMonths` (:22, clamps to the end of the month).
- `averageDailyDistance(readings, today): number | null` (:34): uses readings in [today-90d, today]. Returns null with fewer than 2 readings, a span under 30 days, or an average ≤ 0. Formula: (last-first)/days.
- `ScheduleRule` (:49): `{ intervalMonths, intervalDistance, warnDays, warnDistance, lastDoneDate, lastDoneOdometer }`.
- `ScheduleDue` (:58): `{ nextDueDate, nextDueDateEstimated, nextDueOdometer, status }`.
- `computeScheduleDue(rule, readings, today)` (:71-106):
  - `latest` comes from `latestOdometerReading` (odometer.ts:29).
  - `dateByMonths = addMonths(lastDoneDate, intervalMonths)`; `nextDueOdometer = lastDoneOdometer + intervalDistance`.
  - Estimate (:84-87) = `addDays(latest.date, ceil(max(0, nextDueOdometer - latest.value) / average))`. Null without nextDueOdometer, average or latest.
  - `nextDueDate` = whichever is earlier, the estimate or dateByMonths. `nextDueDateEstimated` is true when the estimate wins.
  - Status (:93-103):
    - overdue: today >= dateByMonths or latest km >= nextDueOdometer.
    - due_soon: today >= dateByMonths - warnDays or km >= nextDueOdometer - warnDistance.
    - ok otherwise.
  - **The estimate is never used for the status** (comment :67-70). This is the spot to change.
- `SCHEDULE_STATUSES` in `packages/shared/src/enums.ts:61`.
- DTO `maintenanceScheduleSchema` in `packages/shared/src/schemas/schedules.ts:51-69`.
- `packages/shared/src/domain/reminders.ts`:
  - `scheduleReminderNotification` (:45-61) returns null when status is ok; the type is `schedule_${status}`.
  - `reminderDedupeKey` (:32-38) = `schedule:${id}:${status}:${lastDoneDate}:${lastDoneOdometer}`. It does not depend on the trigger, so a due_soon by estimate and a later one by km share the key.
- `packages/shared/src/domain/calendar.ts` builds events from nextDueDate.

## 2. Tests
- `packages/shared/src/domain/schedules.test.ts`:
  - averageDailyDistance (:48-99), computeScheduleDue (:101-198).
  - "ignores the estimated date for the status" (:181) **must be rewritten**.
- `packages/shared/src/domain/reminders.test.ts`
- `apps/api/test/schedules.test.ts`
- `apps/api/test/reminders.test.ts` (:810: full vs. 90-day bounded readings give the same result)
- `apps/api/test/calendar.test.ts`
- Web:
  - `apps/web/src/features/schedules/schedules.test.ts`
  - `schedules-section.test.tsx`
  - `apps/web/src/lib/data-source/local/local-data-source.test.ts`
  - `apps/web/src/features/mobile/local-mode.test.tsx`

## 3. Callers
API:
- `apps/api/src/modules/schedules/service.ts:31` (toDto).
- `apps/api/src/modules/calendar/service.ts:85` (90-day readings).
- `apps/api/src/jobs/reminders.job.ts:84` (scheduleReminderNotification).
- `apps/api/src/modules/vehicles/repository.ts:99` (bounded query).

Web, local mode:
- `apps/web/src/lib/data-source/local/schedules.ts:29`.
- `apps/web/src/lib/data-source/local/notifications.ts:50-96` (scheduleReminders, :84).

Web UI:
- `apps/web/src/features/schedules/schedules.ts` (sorting).
- `schedules-section.tsx`:
  - :78 maps status to a badge.
  - :82 renders `t('schedules.status.${status}')`.
  - :96-114 builds the due line (`schedules.estimated`, `schedules.nextDue`, `schedules.noData`).

## 4. i18n
- Files: `apps/web/src/i18n/locales/{es,en}.json`. The `schedules` block starts around line 475.
- `schedules.nextDue` (494), `schedules.estimated` (495), `schedules.status.*` (498-500).
- `notifications.*.schedule_due_soon/overdue` (589-590).
- Server notification texts: `apps/api/src/modules/notification-channels/messages.ts:16,27`.

## 5. Prior decisions to revise
- `docs/PLAN.md`:
  - :173: status uses only months and actual km. "Idea a futuro: avisar también por la fecha estimada".
  - :288: this feature.
- `specs/maintenance-schedules-api/requirements.md:71`: "sin usar nunca la fecha estimada para el estado" (to be overridden).
- `specs/maintenance-schedules-api/design.md`:
  - :119 rejected alternative: a single day threshold applied to the estimate.
  - :125: the estimate does not affect the status.
- `specs/in-app-notifications/design.md`:
  - :144: nextDueDate is not valid as a dedupe key (the estimate changes daily).
  - :151: estimated-date alerts are out of scope.
