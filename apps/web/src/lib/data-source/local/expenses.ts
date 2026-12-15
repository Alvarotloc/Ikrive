import { expenses } from '@ikrive/db/schema';
import {
  createExpenseSchema,
  type Expense,
  nextRecurrenceDate,
  resolveRecurrenceWatermark,
  updateExpenseSchema,
} from '@ikrive/shared';
import { and, desc, eq, sql } from 'drizzle-orm';
import type { DataSource } from '../types';
import type { LocalDb } from './database';
import { badRequest, notFound, parseInput, problem } from './problems';
import { localToday } from './settings';
import { requireVehicle } from './vehicles';

export type ExpenseRow = typeof expenses.$inferSelect;

/** The watermark (`recurrenceLastDate`) stays internal, as in the API; the DTO has the next occurrence. */
const toDto = (row: ExpenseRow): Expense => {
  const { createdAt, updatedAt, recurrenceLastDate, ...fields } = row;
  return {
    ...fields,
    nextRecurrenceDate: nextRecurrenceDate(row),
    createdAt: createdAt.toISOString(),
    updatedAt: updatedAt.toISOString(),
  };
};

/** Newest first; on the same day, the last one created first. */
export function listExpenses(db: LocalDb, vehicleId: string): Promise<ExpenseRow[]> {
  return db
    .select()
    .from(expenses)
    .where(eq(expenses.vehicleId, vehicleId))
    .orderBy(desc(expenses.date), desc(expenses.createdAt))
    .all();
}

async function requireExpense(db: LocalDb, vehicleId: string, expenseId: string) {
  await requireVehicle(db, vehicleId);
  const expense = await db
    .select()
    .from(expenses)
    .where(and(eq(expenses.id, expenseId), eq(expenses.vehicleId, vehicleId)))
    .get();
  if (!expense) throw notFound('Expense not found');
  return expense;
}

/** Resulting date and recurrence of a create or an edit: without an interval there is no end date. */
interface ResultingRecurrence {
  date: string;
  recurrenceMonths: number | null;
  recurrenceEndDate: string | null;
}

/**
 * Rejects a resulting date after today or an end date before it, before anything is written, and
 * resolves to the watermark to store (see `resolveRecurrenceWatermark`), as the API's service.
 */
async function validate(db: LocalDb, previous: ExpenseRow | null, next: ResultingRecurrence) {
  const today = await localToday(db);
  if (next.date > today) throw badRequest('The expense date cannot be in the future');
  if (next.recurrenceEndDate !== null && next.recurrenceEndDate < next.date) {
    const message = 'The recurrence end date cannot be before the expense date';
    throw problem(400, 'Validation failed', message, [{ path: 'recurrenceEndDate', message }]);
  }
  return resolveRecurrenceWatermark(previous, next, today);
}

/** `expenses` of the local `DataSource`: the same rules and problems as the API's service. */
export function localExpenses(db: LocalDb): DataSource['expenses'] {
  return {
    async list(vehicleId) {
      await requireVehicle(db, vehicleId);
      return (await listExpenses(db, vehicleId)).map(toDto);
    },

    async create(vehicleId, input) {
      const expense = parseInput(createExpenseSchema, input);
      await requireVehicle(db, vehicleId);
      const recurrenceMonths = expense.recurrenceMonths ?? null;
      const next = {
        date: expense.date,
        recurrenceMonths,
        recurrenceEndDate: recurrenceMonths === null ? null : (expense.recurrenceEndDate ?? null),
      };
      const recurrenceLastDate = await validate(db, null, next);
      return toDto(
        await db
          .insert(expenses)
          .values({ ...expense, ...next, recurrenceLastDate, vehicleId })
          .returning()
          .get(),
      );
    },

    async update(vehicleId, expenseId, input) {
      const changes = parseInput(updateExpenseSchema, input);
      const expense = await requireExpense(db, vehicleId, expenseId);
      const recurrenceMonths =
        changes.recurrenceMonths === undefined ? expense.recurrenceMonths : changes.recurrenceMonths;
      const next = {
        date: changes.date ?? expense.date,
        recurrenceMonths,
        recurrenceEndDate:
          recurrenceMonths === null
            ? null
            : changes.recurrenceEndDate === undefined
              ? expense.recurrenceEndDate
              : changes.recurrenceEndDate,
      };
      const recurrenceLastDate = await validate(db, expense, next);
      // As the API: the watermark is written only when it changes, and only upwards (`max` with the
      // stored value inside the UPDATE), so an edit never moves back one the generation moved.
      const watermark =
        recurrenceLastDate !== null && recurrenceLastDate !== expense.recurrenceLastDate
          ? {
              recurrenceLastDate: sql<string>`max(coalesce(${expenses.recurrenceLastDate}, ${recurrenceLastDate}), ${recurrenceLastDate})`,
            }
          : {};
      return toDto(
        await db
          .update(expenses)
          .set({ ...changes, ...next, ...watermark })
          .where(eq(expenses.id, expense.id))
          .returning()
          .get(),
      );
    },

    async remove(vehicleId, expenseId) {
      const expense = await requireExpense(db, vehicleId, expenseId);
      await db.delete(expenses).where(eq(expenses.id, expense.id));
    },
  };
}
