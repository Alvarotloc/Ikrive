import { expenses, vehicles } from '@ikrive/db/schema';
import { type NotificationDraft, pendingRecurrences, recurringExpenseNotification } from '@ikrive/shared';
import { and, asc, eq, isNotNull, isNull, sql } from 'drizzle-orm';
import type { LocalTx } from './database';
import { activeVehicle } from './vehicles';

/**
 * Creates the pending occurrences of every recurring expense of the active vehicles up to `today` (the
 * API's recurring expenses job): a copy per occurrence (same fields, the occurrence date, no
 * recurrence, at most `RECURRING_EXPENSES_MAX_PER_RUN` per series) and the watermark moved to the last
 * one, inside the caller's transaction, so the copies and their notifications are stored together.
 * Resolves to the notification of each copy. Every operation of the local `DataSource` goes through one
 * queue, so nothing else edits a series meanwhile; the watermark is still moved only if it is the one
 * read, as the job does. Columns picked one by one, as in the other local reminders.
 */
export async function generateLocalRecurringExpenses(
  tx: LocalTx,
  today: string,
  now: Date,
): Promise<NotificationDraft[]> {
  const series = await tx
    .select({
      id: expenses.id,
      vehicleId: expenses.vehicleId,
      date: expenses.date,
      category: expenses.category,
      title: expenses.title,
      description: expenses.description,
      cost: expenses.cost,
      recurrenceMonths: expenses.recurrenceMonths,
      recurrenceEndDate: expenses.recurrenceEndDate,
      recurrenceLastDate: expenses.recurrenceLastDate,
      name: vehicles.name,
      make: vehicles.make,
      model: vehicles.model,
    })
    .from(expenses)
    .innerJoin(vehicles, eq(vehicles.id, expenses.vehicleId))
    .where(and(activeVehicle, isNotNull(expenses.recurrenceMonths)))
    .orderBy(asc(expenses.createdAt), asc(sql`${expenses}.rowid`))
    .all();

  const drafts: NotificationDraft[] = [];
  for (const { name, make, model, ...expense } of series) {
    const dates = pendingRecurrences(expense, today);
    const last = dates.at(-1);
    if (last === undefined) continue;
    const from = expense.recurrenceLastDate;
    const moved = await tx
      .update(expenses)
      .set({ recurrenceLastDate: last })
      .where(
        and(
          eq(expenses.id, expense.id),
          from === null ? isNull(expenses.recurrenceLastDate) : eq(expenses.recurrenceLastDate, from),
        ),
      )
      .returning({ id: expenses.id })
      .all();
    if (moved.length === 0) continue;

    await tx.insert(expenses).values(
      dates.map((date) => ({
        vehicleId: expense.vehicleId,
        date,
        category: expense.category,
        title: expense.title,
        description: expense.description,
        cost: expense.cost,
        recurrenceMonths: null,
        recurrenceEndDate: null,
        recurrenceLastDate: null,
        createdAt: now,
        updatedAt: now,
      })),
    );
    const vehicle = { id: expense.vehicleId, name, make, model };
    for (const date of dates) drafts.push(recurringExpenseNotification(expense, vehicle, date));
  }
  return drafts;
}
