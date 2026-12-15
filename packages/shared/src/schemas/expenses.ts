import { z } from 'zod';
import { RECURRENCE_MAX_MONTHS } from '../domain/recurring-expenses';
import { EXPENSE_CATEGORIES } from '../enums';
import { moneySchema, optionalText } from './common';
import { isoDateSchema } from './vehicles';

/** Fields of an expense without its recurrence (also the base of the export). */
export const expenseFieldsSchema = z.object({
  date: isoDateSchema,
  category: z.enum(EXPENSE_CATEGORIES),
  title: optionalText(120),
  description: optionalText(2000),
  /** Decimal amount in the user's currency; an expense always costs something. */
  cost: moneySchema.positive(),
});

/** Interval in months (null = not recurring) and optional last date of the occurrences. */
export const recurrenceMonthsSchema = z.number().int().min(1).max(RECURRENCE_MAX_MONTHS);

const expenseRecurrenceFields = {
  recurrenceMonths: recurrenceMonthsSchema.nullable().optional(),
  recurrenceEndDate: isoDateSchema.nullable().optional(),
};

export const createExpenseSchema = expenseFieldsSchema.extend(expenseRecurrenceFields);
export type CreateExpense = z.infer<typeof createExpenseSchema>;
export type CreateExpenseInput = z.input<typeof createExpenseSchema>;

export const updateExpenseSchema = createExpenseSchema.partial();
export type UpdateExpense = z.infer<typeof updateExpenseSchema>;
export type UpdateExpenseInput = z.input<typeof updateExpenseSchema>;

export const expenseSchema = z.object({
  id: z.string(),
  vehicleId: z.string(),
  date: isoDateSchema,
  category: z.enum(EXPENSE_CATEGORIES),
  title: z.string().nullable(),
  description: z.string().nullable(),
  cost: z.number(),
  recurrenceMonths: z.number().int().nullable(),
  recurrenceEndDate: isoDateSchema.nullable(),
  /** Next occurrence not generated yet (within the end date), or null. */
  nextRecurrenceDate: isoDateSchema.nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type Expense = z.infer<typeof expenseSchema>;

export const expenseParamsSchema = z.object({ id: z.string().min(1), expenseId: z.string().min(1) });
