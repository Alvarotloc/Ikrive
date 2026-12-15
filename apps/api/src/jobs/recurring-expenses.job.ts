import { pendingRecurrences, recurringExpenseNotification } from '@ikrive/shared';
import { Cron } from 'croner';
import type { FastifyBaseLogger } from 'fastify';
import type { Db } from '../db/client';
import { createExpensesRepository, type NewExpenseRow } from '../modules/expenses/repository';
import type { NotificationDispatcher } from '../modules/notification-channels/dispatcher';
import {
  createNotificationsRepository,
  type NewNotificationRow,
  type NotificationRow,
} from '../modules/notifications/repository';
import { atReminderTime } from './reminders.job';

/** Every hour on the hour: each series is generated in the first run from its owner's reminder hour. */
export const RECURRING_EXPENSES_CRON = '0 * * * *';

/** A series of an active vehicle whose owner is past their reminder hour, with the owner's «today». */
export type RecurringSeries = ReturnType<typeof readRecurringExpenses>[number];

/** Read step: the series to evaluate now (active vehicles and users, past the owner's reminder hour). */
export function readRecurringExpenses(db: Db, now: Date) {
  return atReminderTime(createExpensesRepository(db).listRecurringForActiveVehicles(), now);
}

/**
 * Write step, in one immediate transaction (it takes the write lock first, so a run in another
 * process waits instead of interleaving). Each series is read again, its pending occurrences are
 * computed from the current watermark and the watermark is moved only if it is still the one read and
 * the vehicle and its owner are still active; if another run moved it, or the vehicle was sold or
 * archived or the owner disabled after the read, the series is skipped. Then a copy per occurrence (same fields, the
 * occurrence date, no recurrence) and its notification are stored together.
 */
export function applyRecurringExpenses({
  db,
  now,
  series,
}: {
  db: Db;
  now: Date;
  series: readonly RecurringSeries[];
}): { created: number; notifications: NotificationRow[] } {
  const expenses = createExpensesRepository(db);
  return db.transaction(
    (tx) => {
      let created = 0;
      const rows: NewNotificationRow[] = [];
      for (const read of series) {
        const fresh = expenses.findSeries(tx, read.id);
        if (!fresh || fresh.recurrenceMonths === null) continue;
        const dates = pendingRecurrences(fresh, read.today);
        const last = dates.at(-1);
        if (last === undefined) continue;
        if (!expenses.advanceWatermark(tx, fresh.id, fresh.recurrenceLastDate, last)) continue;

        const vehicle = {
          id: fresh.vehicleId,
          name: read.vehicleName,
          make: read.vehicleMake,
          model: read.vehicleModel,
        };
        const copies: NewExpenseRow[] = dates.map((date) => ({
          vehicleId: fresh.vehicleId,
          date,
          category: fresh.category,
          title: fresh.title,
          description: fresh.description,
          cost: fresh.cost,
          recurrenceMonths: null,
          recurrenceEndDate: null,
          recurrenceLastDate: null,
          createdAt: now,
          updatedAt: now,
        }));
        expenses.insertCopies(tx, copies);
        created += copies.length;
        for (const date of dates) {
          rows.push({
            ...recurringExpenseNotification(fresh, vehicle, date),
            userId: read.ownerId,
            createdAt: now,
          });
        }
      }
      return { created, notifications: createNotificationsRepository(tx).createMany(rows) };
    },
    { behavior: 'immediate' },
  );
}

/**
 * Creates a copy of every recurring expense for each of its pending occurrences (up to today, at most
 * `RECURRING_EXPENSES_MAX_PER_RUN` per series and run) when its owner is past their reminder hour,
 * with an in-app notification each, then sends those through the owners' enabled channels. `created`
 * counts the copies. Callable without the scheduler (tests, admin trigger, CLI).
 */
export async function runRecurringExpenses({
  db,
  now = new Date(),
  dispatcher,
}: {
  db: Db;
  now?: Date;
  dispatcher: NotificationDispatcher;
}): Promise<{ evaluated: number; created: number; failed: number }> {
  const series = readRecurringExpenses(db, now);
  if (series.length === 0) return { evaluated: 0, created: 0, failed: 0 };
  const { created, notifications } = applyRecurringExpenses({ db, now, series });
  // The copies and their notifications are stored before any network I/O: a channel cannot undo them.
  const { failed } = await dispatcher.dispatch(notifications);
  return { evaluated: series.length, created, failed };
}

/** Schedules `run` every hour, or nothing when disabled. Overlapping runs are skipped. */
export function startRecurringExpensesJob({
  enabled,
  run,
  logger,
}: {
  enabled: boolean;
  run: () => Promise<unknown>;
  logger: FastifyBaseLogger;
}): Cron | null {
  if (!enabled) return null;
  // Awaiting `run` lets `protect` skip a run while the previous one is still sending.
  return new Cron(
    RECURRING_EXPENSES_CRON,
    { protect: true, catch: (error) => logger.error(error) },
    async () => {
      await run();
    },
  );
}
