import {
  type CreateExpense,
  type Expense,
  nextRecurrenceDate,
  resolveRecurrenceWatermark,
  todayIn,
  type UpdateExpense,
} from '@ikrive/shared';
import { AppError, BadRequestError, NotFoundError } from '../../lib/errors';
import type { SettingsService } from '../settings/service';
import type { VehiclesRepository } from '../vehicles/repository';
import type { ExpenseRow, ExpensesRepository } from './repository';

interface ExpensesServiceDeps {
  repo: ExpensesRepository;
  vehicles: VehiclesRepository;
  settings: SettingsService;
}

/** The watermark (`recurrenceLastDate`) stays internal; clients get the next occurrence instead. */
const toDto = (row: ExpenseRow): Expense => {
  const { createdAt, updatedAt, recurrenceLastDate, ...fields } = row;
  return {
    ...fields,
    nextRecurrenceDate: nextRecurrenceDate(row),
    createdAt: createdAt.toISOString(),
    updatedAt: updatedAt.toISOString(),
  };
};

/** Resulting date and recurrence of a create or an edit: without an interval there is no end date. */
interface ResultingRecurrence {
  date: string;
  recurrenceMonths: number | null;
  recurrenceEndDate: string | null;
}

export function createExpensesService({ repo, vehicles, settings }: ExpensesServiceDeps) {
  /** Ownership check: other users' vehicles are reported as missing so their ids are not disclosed. */
  const requireVehicle = (userId: string, vehicleId: string) => {
    if (!vehicles.findOwned(userId, vehicleId)) throw new NotFoundError('Vehicle not found');
  };

  const requireExpense = (userId: string, vehicleId: string, expenseId: string) => {
    requireVehicle(userId, vehicleId);
    const expense = repo.find(vehicleId, expenseId);
    if (!expense) throw new NotFoundError('Expense not found');
    return expense;
  };

  /**
   * Rejects a resulting date after the user's today or an end date before it, before anything is
   * written, and returns the watermark to store (see `resolveRecurrenceWatermark`).
   */
  const validate = (userId: string, previous: ExpenseRow | null, next: ResultingRecurrence) => {
    const today = todayIn(settings.get(userId).timezone);
    if (next.date > today) throw new BadRequestError('The expense date cannot be in the future');
    if (next.recurrenceEndDate !== null && next.recurrenceEndDate < next.date) {
      const message = 'The recurrence end date cannot be before the expense date';
      throw new AppError(400, 'Validation failed', message, [{ path: 'recurrenceEndDate', message }]);
    }
    return resolveRecurrenceWatermark(previous, next, today);
  };

  return {
    list(userId: string, vehicleId: string): Expense[] {
      requireVehicle(userId, vehicleId);
      return repo.listByVehicle(vehicleId).map(toDto);
    },

    get(userId: string, vehicleId: string, expenseId: string): Expense {
      return toDto(requireExpense(userId, vehicleId, expenseId));
    },

    create(userId: string, vehicleId: string, input: CreateExpense): Expense {
      requireVehicle(userId, vehicleId);
      const recurrenceMonths = input.recurrenceMonths ?? null;
      const next = {
        date: input.date,
        recurrenceMonths,
        recurrenceEndDate: recurrenceMonths === null ? null : (input.recurrenceEndDate ?? null),
      };
      const recurrenceLastDate = validate(userId, null, next);
      return toDto(repo.create({ ...input, ...next, recurrenceLastDate, vehicleId }));
    },

    update(userId: string, vehicleId: string, expenseId: string, input: UpdateExpense): Expense {
      const expense = requireExpense(userId, vehicleId, expenseId);
      const recurrenceMonths =
        input.recurrenceMonths === undefined ? expense.recurrenceMonths : input.recurrenceMonths;
      const next = {
        date: input.date ?? expense.date,
        recurrenceMonths,
        recurrenceEndDate:
          recurrenceMonths === null
            ? null
            : input.recurrenceEndDate === undefined
              ? expense.recurrenceEndDate
              : input.recurrenceEndDate,
      };
      const recurrenceLastDate = validate(userId, expense, next);
      // The watermark is written only when it changes, and only upwards: the job (maybe another
      // process) may have moved it after this read, and moving it back would duplicate copies.
      const raise =
        recurrenceLastDate !== null && recurrenceLastDate !== expense.recurrenceLastDate
          ? recurrenceLastDate
          : undefined;
      return toDto(repo.update(expense.id, { ...input, ...next }, raise));
    },

    remove(userId: string, vehicleId: string, expenseId: string) {
      repo.delete(requireExpense(userId, vehicleId, expenseId).id);
    },
  };
}

export type ExpensesService = ReturnType<typeof createExpensesService>;
