# Explore: schedule notifications (schedule-estimated-date-alert)

**Key point:** the API and local mode share `scheduleReminderNotification` (`packages/shared/src/domain/reminders.ts`). Changing the logic there covers both.

## 1. Server (apps/api)
- Job: `apps/api/src/jobs/reminders.job.ts`.
  - `REMINDERS_CRON = '0 * * * *'` (:22).
  - `runReminders` (:48-110); schedules at :83-91.
  - `atReminderTime` (:28-40).
  - Readings from `today - AVERAGE_WINDOW_DAYS` (:66-80).
  - `createMany` (:107), then `dispatcher.dispatch(created)` (:108); only inserted rows are sent.
- Wiring: `apps/api/src/server.ts:15,32-34`, `apps/api/src/jobs/registry.ts`.
- Query: `apps/api/src/modules/schedules/repository.ts:25-42` (`listForActiveVehicles`).
- Shared (`packages/shared/src/domain/reminders.ts`):
  - `NotificationDraft` (:10-17).
  - `reminderDedupeKey` (:32-38) = `schedule:${id}:${status}:${lastDoneDate}:${lastDoneOdometer ?? ''}`. It contains neither the due km nor the due date.
  - `scheduleReminderNotification` (:44-60): null when ok; `type: schedule_${status}`.
- Table: `packages/db/src/schema/notifications.ts:11-37`. `type` is a TS enum `NOTIFICATION_TYPES` (no CHECK in the DB). Unique index on `dedupeKey` (:34), global.
- Insert dedupe: `apps/api/src/modules/notifications/repository.ts:49-57` (`onConflictDoNothing` + `returning`).
- Channel texts: `apps/api/src/modules/notification-channels/messages.ts:12-35` (`TEXTS: Record<Locale,…>`); a new type requires an entry here.
- Web labels: `apps/web/src/i18n/locales/{en,es}.json:588-595` (`notifications.types.*`), used by `notification-bell.tsx:110`.

## 2. Local mode
- Capacitor, on-device SQLite (drizzle sqlite-proxy), same `@ikrive/db/schema`, `LOCAL_USER_ID`.
  - `apps/web/src/features/mobile/local-mode.ts`
  - `apps/web/src/lib/data-source/index.ts`
  - `local/database.ts`
- `apps/web/src/lib/data-source/local/notifications.ts`:
  - `scheduleReminders` (:53-94) uses `scheduleReminderNotification` with all readings.
  - `generateLocalReminders` (:155-176) inserts with `onConflictDoNothing` on `dedupeKey`.
  - Triggered lazily on `list()` (:195-196).
- Refresh: `features/notifications/local-reminders-refresh.tsx`. Device push: `device-notifications-sync.tsx` (generates nothing).

## 3. Tests
- `apps/api/test/reminders.test.ts`: runReminders :216, deduplication :395-486, bounded readings :765.
- `apps/web/src/lib/data-source/local/local-notifications.test.ts`: :110, "never stores the same reminder twice" :342.
- `packages/shared/src/domain/reminders.test.ts`: :24-62, dedupe key :64-75.
- Others:
  - `apps/api/test/notifications.test.ts`
  - `notification-channels-dispatch.test.ts`
  - `messages.test.ts`
  - `apps/web/src/i18n/locales.test.ts:57` (every NOTIFICATION_TYPES entry is translated).

## 4. Shared types
- `packages/shared/src/enums.ts:61-62` `SCHEDULE_STATUSES`; `:71-79` `NOTIFICATION_TYPES`.
- `packages/shared/src/schemas/notifications.ts:7` `z.enum(NOTIFICATION_TYPES)`.

## Implication
If the estimated-date alert is emitted as `schedule_due_soon`, it reuses the existing key. The later km due_soon is then deduplicated automatically (API and local), with no new type, i18n entry or migration. Overdue remains a separate notification. A new type would require NOTIFICATION_TYPES, messages.ts, locales and a shared key.
