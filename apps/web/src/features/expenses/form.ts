import {
  type CreateExpenseInput,
  createExpenseSchema,
  type Expense,
  isoDateSchema,
  recurrenceMonthsSchema,
  type UpdateExpenseInput,
} from '@ikrive/shared';
import { z } from 'zod';
import { parseDecimal, parseInteger } from '@/features/vehicles/numbers';
import i18n from '@/i18n';
import { ApiError } from '@/lib/api-client';
import { todayIso } from '@/lib/format';

const shape = createExpenseSchema.shape;

/**
 * Fields of the recurrence as the form holds them: the box and the texts of the interval and the end date.
 * They keep their text while the box is unticked (ticking it again brings it back); the schemas ignore them.
 */
export const recurrenceFormFields = {
  recurring: z.boolean(),
  recurrenceMonths: z.string(),
  recurrenceEndDate: z.string(),
};

/** Interval in months typed as text ("12"): a whole number from 1 to 120, or the issue to show. */
export function parseRecurrenceMonths(
  text: string,
): { success: true; data: number } | { success: false; message: string } {
  const parsed = recurrenceMonthsSchema.safeParse(parseInteger(text));
  if (parsed.success) return parsed;
  return { success: false, message: parsed.error.issues[0]?.message ?? i18n.t('validation.invalid') };
}

interface RecurrenceValues {
  date?: string;
  recurring: boolean;
  recurrenceMonths: string;
  recurrenceEndDate?: string;
}

/**
 * superRefine of the recurrence, only while `recurring`: the interval is a whole number from 1 to 120 and,
 * `withEnd`, a non-blank end date is a date not before the expense date (the API rule, with its own message).
 */
export function checkRecurrence(
  value: RecurrenceValues,
  ctx: z.RefinementCtx,
  { withEnd }: { withEnd: boolean },
): void {
  if (!value.recurring) return;
  const months = parseRecurrenceMonths(value.recurrenceMonths);
  if (!months.success) ctx.addIssue({ code: 'custom', path: ['recurrenceMonths'], message: months.message });
  const end = value.recurrenceEndDate ?? '';
  if (!withEnd || end === '') return;
  if (!isoDateSchema.safeParse(end).success) {
    ctx.addIssue({ code: 'custom', path: ['recurrenceEndDate'], message: i18n.t('validation.date') });
  } else if (value.date !== undefined && end < value.date) {
    ctx.addIssue({
      code: 'custom',
      path: ['recurrenceEndDate'],
      message: i18n.t('expenses.errors.recurrenceEnd'),
    });
  }
}

/**
 * The shared create schema, with the amount typed as text ("1.234,56"; blank → null → required) and the
 * recurrence as the box and its texts. Unticked, the output has no recurrence (both null).
 */
export const expenseFormSchema = z
  .object({
    date: shape.date,
    category: shape.category,
    title: shape.title,
    description: shape.description,
    cost: z.string().transform(parseDecimal).pipe(shape.cost),
    ...recurrenceFormFields,
  })
  .superRefine((value, ctx) => checkRecurrence(value, ctx, { withEnd: true }))
  .transform(({ recurring, recurrenceMonths, recurrenceEndDate, ...values }) => ({
    ...values,
    recurrenceMonths: recurring ? parseInteger(recurrenceMonths) : null,
    recurrenceEndDate: recurring && recurrenceEndDate !== '' ? recurrenceEndDate : null,
  }));

export type ExpenseFormInput = z.input<typeof expenseFormSchema>;
export type ExpenseFormValues = z.output<typeof expenseFormSchema>;

const toText = (value: number | string | null | undefined) => (value == null ? '' : String(value));

/** Interval proposed when ticking the box: insurance, taxes and most renewals are yearly. */
export const DEFAULT_RECURRENCE_MONTHS = '12';

/**
 * Form values for editing `expense`, or the defaults of a new one (today, insurance, blank texts, not
 * recurring with 12 months proposed).
 */
export function defaultsFrom(expense?: Expense): ExpenseFormInput {
  return {
    date: expense?.date ?? todayIso(),
    category: expense?.category ?? 'insurance',
    title: toText(expense?.title),
    description: toText(expense?.description),
    cost: toText(expense?.cost),
    recurring: expense != null && expense.recurrenceMonths !== null,
    recurrenceMonths: toText(expense?.recurrenceMonths ?? DEFAULT_RECURRENCE_MONTHS),
    recurrenceEndDate: toText(expense?.recurrenceEndDate),
  };
}

/** Body of `POST`: without a recurrence, the same as before recurring expenses (no recurrence keys). */
export function toCreateBody({
  recurrenceMonths,
  recurrenceEndDate,
  ...values
}: ExpenseFormValues): CreateExpenseInput {
  return recurrenceMonths === null ? values : { ...values, recurrenceMonths, recurrenceEndDate };
}

/**
 * Body of `PATCH`: every field. The recurrence keys only when the saved expense or the form is a series
 * (null stops it and clears its end date), so editing a plain expense sends the same body as before.
 */
export function toUpdateBody(values: ExpenseFormValues, expense: Expense): UpdateExpenseInput {
  const { recurrenceMonths, recurrenceEndDate, ...fields } = values;
  if (recurrenceMonths === null && expense.recurrenceMonths === null) return fields;
  return { ...fields, recurrenceMonths, recurrenceEndDate };
}

export type ExpenseFormError = { field: 'date' | 'recurrenceEndDate' | 'root'; messageKey: string };

/**
 * Where to show an error returned by the API when saving.
 * The API has no machine-readable codes: a 400 without validation `errors` is the future-date rule, and
 * one on `recurrenceEndDate` is an end date before the expense date.
 */
export function formErrorFor(error: unknown): ExpenseFormError {
  if (error instanceof ApiError) {
    const { status, errors } = error.problem;
    if (status === 400 && !errors) return { field: 'date', messageKey: 'expenses.errors.future' };
    if (status === 400 && errors?.some((issue) => issue.path === 'recurrenceEndDate')) {
      return { field: 'recurrenceEndDate', messageKey: 'expenses.errors.recurrenceEnd' };
    }
  }
  return { field: 'root', messageKey: 'common.error' };
}
