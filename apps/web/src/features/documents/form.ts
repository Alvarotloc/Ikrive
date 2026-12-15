import {
  type CreateExpenseInput,
  createExpenseSchema,
  createVehicleDocumentSchema,
  type ExpenseCategory,
  expenseCategoryForDocument,
  type VehicleDocument,
} from '@ikrive/shared';
import { z } from 'zod';
import {
  checkRecurrence,
  DEFAULT_RECURRENCE_MONTHS,
  parseRecurrenceMonths,
  recurrenceFormFields,
} from '@/features/expenses/form';
import { parseDecimal } from '@/features/vehicles/numbers';
import i18n from '@/i18n';
import { todayIso } from '@/lib/format';

const shape = createVehicleDocumentSchema.shape;

/**
 * A whole number typed as text; blank → null (required). Stricter than `parseInteger`, which accepts
 * thousands separators ("1.234"): a warning never reaches 1000 days, so a separator here is always an error.
 */
const parseWholeNumber = (text: string) => {
  const digits = text.trim();
  if (digits === '') return null;
  return /^\d+$/.test(digits) ? Number(digits) : Number.NaN;
};

/**
 * The shared create schema, with the expiry date and the warning days typed as text. `unwrap()` drops the
 * defaults: a blank warning is an error, not 30 days.
 */
export const documentFormSchema = z.object({
  type: shape.type,
  title: shape.title,
  expiryDate: z
    .string()
    .transform((value) => value || null)
    .pipe(shape.expiryDate.unwrap()),
  warnDays: z.string().transform(parseWholeNumber).pipe(shape.warnDays.unwrap()),
  notes: shape.notes,
});

export type DocumentFormInput = z.input<typeof documentFormSchema>;
export type DocumentFormValues = z.output<typeof documentFormSchema>;

const expenseShape = createExpenseSchema.shape;
/** The renewal cost as typed ("1.234,56"): a positive amount, as an expense requires. */
const renewalCost = z.string().transform(parseDecimal).pipe(expenseShape.cost);

/** The fields of the renewal expense as the form holds them (also what a camera recovery restores). */
export interface RenewExpenseDraft {
  cost: string;
  category: ExpenseCategory;
  title: string;
  recurring: boolean;
  recurrenceMonths: string;
}

/**
 * A renewal: the new expiry date, required and after the `current` one, and an optional cost. A blank cost
 * means no expense and its other fields are ignored; with text, the cost, the title and (ticked) the interval
 * are checked as an expense, so nothing is sent until all of them are valid. The output `expense` is the body
 * to create, dated today (`null` without a cost).
 */
export const renewFormSchema = (current: string) =>
  z
    .object({
      expiryDate: shape.expiryDate
        .unwrap()
        .unwrap()
        .refine((date) => date > current, { error: () => i18n.t('documents.errors.renewalDate') }),
      cost: z.string(),
      category: expenseShape.category,
      title: z.string(),
      recurring: recurrenceFormFields.recurring,
      recurrenceMonths: recurrenceFormFields.recurrenceMonths,
    })
    .superRefine((value, ctx) => {
      if (value.cost.trim() === '') return;
      for (const [path, schema] of [
        ['cost', renewalCost],
        ['title', expenseShape.title],
      ] as const) {
        const issue = schema.safeParse(value[path]).error?.issues[0];
        if (issue) ctx.addIssue({ code: 'custom', path: [path], message: issue.message });
      }
      checkRecurrence(value, ctx, { withEnd: false });
    })
    .transform(({ expiryDate, cost, category, title, recurring, recurrenceMonths }) => {
      if (cost.trim() === '') return { expiryDate, expense: null };
      const months = parseRecurrenceMonths(recurrenceMonths);
      const expense: CreateExpenseInput = {
        date: todayIso(),
        category,
        title: expenseShape.title.parse(title),
        cost: renewalCost.parse(cost),
        ...(recurring && months.success && { recurrenceMonths: months.data }),
      };
      return { expiryDate, expense };
    });

export type RenewFormInput = z.input<ReturnType<typeof renewFormSchema>>;
export type RenewFormValues = z.output<ReturnType<typeof renewFormSchema>>;

/**
 * Initial values of the renewal of `document`: a blank expiry date and cost, the expense category proposed
 * for its type, its title and not recurring (12 months proposed). A camera recovery brings back what was
 * typed; one saved by a version without the expense fields restores only the expiry date.
 */
export function renewDefaults(
  document: Pick<VehicleDocument, 'type' | 'title'>,
  restored?: { expiryDate: string; expense?: RenewExpenseDraft | undefined },
): RenewFormInput {
  return {
    expiryDate: restored?.expiryDate ?? '',
    ...(restored?.expense ?? {
      cost: '',
      category: expenseCategoryForDocument(document.type),
      title: document.title,
      recurring: false,
      recurrenceMonths: DEFAULT_RECURRENCE_MONTHS,
    }),
  };
}

/** Form values for editing `document`, or the defaults of a new one (insurance, warn 30 days before). */
export function defaultsFrom(document?: VehicleDocument): DocumentFormInput {
  return {
    type: document?.type ?? 'insurance',
    title: document?.title ?? '',
    expiryDate: document?.expiryDate ?? '',
    warnDays: String(document?.warnDays ?? 30),
    notes: document?.notes ?? '',
  };
}
