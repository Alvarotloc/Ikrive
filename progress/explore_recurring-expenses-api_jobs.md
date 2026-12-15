# Explore: jobs, notifications and local generation (recurring-expenses-api)

## 1. Server jobs (`apps/api/src/jobs/`)
- reminders.job.ts, odometer-nudge.job.ts, backup.job.ts, registry.ts, cli.ts.
- **There is no daily job**: reminders and odometer-nudge run hourly (`'0 * * * *'`). The "daily" behaviour = per-user gating at the reminder hour + dedupe.
- `atReminderTime()` (reminders.job.ts:28-40):
  - Falls back to `DEFAULT_USER_SETTINGS`.
  - `isReminderTime` (local hour ≥ reminderHour until midnight) + `today = todayIn(tz, now)`.
  - Repos join the owner's tz/reminderHour (`schedules.listForActiveVehicles`, `documents.listForActiveVehicles`).
- `runReminders({db, now, dispatcher})` (:48-110):
  - Drafts → `notifications.createMany(rows)` (:107, only new rows) → `dispatcher.dispatch(created)` (:108).
  - Returns `{evaluated, created, failed}`.
- `startRemindersJob` (:113-127): croner `protect: true`; null when disabled.
- odometer-nudge.job.ts:31-73 follows the same shape.
- Registry (registry.ts):
  - `JobDeps {db, dispatcher, backup, now?}` :9-15; `JOBS` typed by `JobName` :18-22; `runJob` :32.
  - `JOB_NAMES` in `packages/shared/src/schemas/admin.ts:5`.
  - `notificationJobSummarySchema` (:12-17) has a hardcoded `job: z.enum(['reminders','odometer-nudge'])`. A new job must be added there or get its own schema in the `jobRunSummarySchema` union (:34-37).
- `apps/api/src/server.ts`: dynamic imports :10-24, dispatcher :31, starts :32-47 (`REMINDERS_ENABLED`), stops :52-54.
- Admin: `POST /api/admin/jobs/:name/run` (`modules/admin/routes.ts:22-33`). CLI: `job <name>` (cli.ts:22-44). Tests: `admin-jobs.test.ts`, `job-cli.test.ts`.
- Tests (`apps/api/test/reminders.test.ts`):
  - `NOW` fixed :28.
  - Data created via `app.inject`; job called directly with `createTestDispatcher(db)` (helpers.ts:57).
  - Scheduler :174-213.
  - Idempotency: run twice → created 0 (~:357).
  - Timezone/hour boundaries (~:569-602).

## 2. New notification type
- `NOTIFICATION_TYPES`: `packages/shared/src/enums.ts:71-79`.
- `NotificationDraft`: `packages/shared/src/domain/reminders.ts:10-17`.
- Key convention `<kind>:<entityId>:<state…>`:
  - `schedule:...` (reminders.ts:32-38)
  - `odometer_nudge:${userId}:${isoWeek}`
  - `document:${id}:${status}:${expiryDate}` (domain/documents.ts:23)
  - `backup_failed:${userId}:${date}` (backup.job.ts:13-15)
- Table `packages/db/src/schema/notifications.ts:11-37`:
  - `type` is a TS enum (no CHECK, so no migration needed).
  - `vehicleId` nullable, cascade.
  - **Global unique dedupeKey** (:34).
- `createMany` with `onConflictDoNothing().returning()`: `apps/api/src/modules/notifications/repository.ts:49-57`.
- Checklist:
  1. Add to `NOTIFICATION_TYPES`.
  2. Draft builder + key in shared/domain, with tests.
  3. Texts in `apps/api/src/modules/notification-channels/messages.ts:12-35` (compilation fails until added; title is "<label>: <title>", body is `body ?? title`).
  4. `notifications.types.*` in `apps/web/src/i18n/locales/{en,es}.json:589-596` (bell: `notification-bell.tsx:110`).
  5. `locales.test.ts:60-69` checks every type has a label.
  6. Optionally update docs that list the types (README, self-hosting, PLAN).

## 3. Local mode
- `generateLocalReminders(db, now)` (`apps/web/src/lib/data-source/local/notifications.ts:155-176`):
  - Uses `settingsRow`, `isReminderTime`/`isOdometerNudgeTime`.
  - Builds drafts from `scheduleReminders` :53, `documentReminders` :100, `odometerNudge` :127.
  - Inserts with `onConflictDoNothing`.
- **Only runs in `localNotifications().list()`** (:195-196). Triggers:
  - Bell polling every 60 s (`features/notifications/queries.ts:9`, also covers app start).
  - `LocalRemindersRefresh` on `onAppResume` (`local-reminders-refresh.tsx:11-39`, mounted in `_app.tsx:40`, native + local only).
  - `DeviceNotificationsSync` (`device-notifications-sync.tsx:20-62`): phone notifications with `item.title`. One row = one phone notification.
- Hook point: `generateLocalRecurringExpenses(db, now)` called from `list()` before/inside `generateLocalReminders`. Alternative: also from the expense list. Every group is wrapped in `serialized(queue, …)` (`local/index.ts:38-82`); outside the wrapped methods it needs `queue.run`.
- Transactions: `db.transaction(async tx => …)` works (`LocalTx` database.ts:13-14; examples in vehicles.ts, maintenance.ts, fuel-logs.ts, documents.ts, csv-import.ts). Single connection, plain BEGIN/COMMIT, serial queue (serial.ts). The API uses synchronous better-sqlite3 transactions (e.g. fuel-logs/repository.ts:41).

## 4. Idempotency of generated rows
- notifications: global unique dedupeKey + `onConflictDoNothing().returning()`.
- `data_imports`: unique (userId, dataSha256).
- 1:1 links: unique `odometer_reading_id` on maintenance/fuel.
- Upserts: userSettings, calendarFeeds.
- **expenses: no unique index** (only the vehicleId+date index).
- Suggested pattern:
  - Unique index `(recurringId/sourceId, occurrenceDate)` on expenses + `onConflictDoNothing().returning()`; catch-up inserts only the missing occurrences.
  - Notification key `recurring_expense:<id>:<date>`.
  - Insert expense + notification in a single transaction before `dispatch`.
