import type { Expense } from '@ikrive/shared';
import { describe, expect, it } from 'vitest';
import i18n from '@/i18n';
import { ApiError } from '@/lib/api-client';
import { todayIso } from '@/lib/format';
import {
  defaultsFrom,
  type ExpenseFormInput,
  type ExpenseFormValues,
  expenseFormSchema,
  formErrorFor,
  toCreateBody,
  toUpdateBody,
} from './form';

const input = (overrides: Partial<ExpenseFormInput> = {}): ExpenseFormInput => ({
  date: '2025-03-10',
  category: 'insurance',
  title: '',
  description: '',
  cost: '420',
  recurring: false,
  recurrenceMonths: '12',
  recurrenceEndDate: '',
  ...overrides,
});

const expense: Expense = {
  id: 'e1',
  vehicleId: 'v1',
  date: '2025-03-10',
  category: 'tax',
  title: 'Impuesto de circulación',
  description: 'Ayuntamiento',
  cost: 98.5,
  recurrenceMonths: null,
  recurrenceEndDate: null,
  nextRecurrenceDate: null,
  createdAt: '2025-03-10T10:00:00.000Z',
  updatedAt: '2025-03-10T10:00:00.000Z',
};

const costError = (cost: string) =>
  expenseFormSchema.safeParse(input({ cost })).error?.issues.map((issue) => issue.path.join('.'));

describe('expense form', () => {
  it('parses Spanish and English amounts', () => {
    expect(expenseFormSchema.parse(input({ cost: '1.234,56' })).cost).toBe(1234.56);
    expect(expenseFormSchema.parse(input({ cost: '1,234.56' })).cost).toBe(1234.56);
    expect(expenseFormSchema.parse(input({ cost: '12' })).cost).toBe(12);
  });

  it('rejects a blank, zero or malformed cost', () => {
    for (const cost of ['', '  ', '0', '0,00', 'mucho', '-5']) expect(costError(cost)).toEqual(['cost']);
    const blank = expenseFormSchema.safeParse(input({ cost: '' }));
    expect(blank.error?.issues[0]?.message).toBe('Este campo es obligatorio.');
  });

  it('rejects a title or description that is too long', () => {
    const result = expenseFormSchema.safeParse(
      input({ title: 'x'.repeat(121), description: 'x'.repeat(2001) }),
    );
    expect(result.error?.issues.map((issue) => issue.path.join('.')).sort()).toEqual([
      'description',
      'title',
    ]);
    expect(expenseFormSchema.safeParse(input({ title: 'x'.repeat(120) })).success).toBe(true);
  });

  it('turns blank texts into null', () => {
    expect(expenseFormSchema.parse(input({ title: '  ', description: '' }))).toEqual({
      date: '2025-03-10',
      category: 'insurance',
      title: null,
      description: null,
      cost: 420,
      recurrenceMonths: null,
      recurrenceEndDate: null,
    });
  });

  it('defaults to today and insurance', () => {
    expect(defaultsFrom()).toEqual({
      date: todayIso(),
      category: 'insurance',
      title: '',
      description: '',
      cost: '',
      recurring: false,
      recurrenceMonths: '12',
      recurrenceEndDate: '',
    });
    expect(defaultsFrom(expense)).toEqual({
      date: '2025-03-10',
      category: 'tax',
      title: 'Impuesto de circulación',
      description: 'Ayuntamiento',
      cost: '98.5',
      recurring: false,
      recurrenceMonths: '12',
      recurrenceEndDate: '',
    });
    expect(expenseFormSchema.parse(defaultsFrom({ ...expense, title: null }))).toMatchObject({
      title: null,
      cost: 98.5,
    });
  });

  it('maps a 400 without errors to the date field', () => {
    const error = new ApiError({ type: 'about:blank', title: 'Bad Request', status: 400, detail: 'future' });

    expect(formErrorFor(error)).toEqual({ field: 'date', messageKey: 'expenses.errors.future' });
  });

  it('maps any other error to the generic message', () => {
    const validation = new ApiError({
      type: 'about:blank',
      title: 'Validation failed',
      status: 400,
      errors: [{ path: 'cost', message: 'Too small' }],
    });
    const notFound = new ApiError({ type: 'about:blank', title: 'Not Found', status: 404 });

    for (const error of [validation, notFound, new TypeError('Failed to fetch'), undefined]) {
      expect(formErrorFor(error)).toEqual({ field: 'root', messageKey: 'common.error' });
    }
  });

  it('maps a 400 on recurrenceEndDate to the end date field', () => {
    const message = 'The recurrence end date cannot be before the expense date';
    const error = new ApiError({
      type: 'about:blank',
      title: 'Validation failed',
      status: 400,
      detail: message,
      errors: [{ path: 'recurrenceEndDate', message }],
    });

    expect(formErrorFor(error)).toEqual({
      field: 'recurrenceEndDate',
      messageKey: 'expenses.errors.recurrenceEnd',
    });
  });
});

/** Paths of the issues of `overrides`, with the message of each. */
const issues = (overrides: Partial<ExpenseFormInput>) =>
  expenseFormSchema
    .safeParse(input(overrides))
    .error?.issues.map((issue) => [issue.path.join('.'), issue.message]) ?? [];

const values = (overrides: Partial<ExpenseFormValues> = {}): ExpenseFormValues => ({
  date: '2025-03-10',
  category: 'insurance',
  title: null,
  description: null,
  cost: 420,
  recurrenceMonths: null,
  recurrenceEndDate: null,
  ...overrides,
});

describe('expense form recurrence', () => {
  it('ignores the recurrence fields while not recurring', () => {
    const parsed = expenseFormSchema.parse(
      input({ recurring: false, recurrenceMonths: 'nunca', recurrenceEndDate: '2020-01-01' }),
    );

    expect(parsed).toMatchObject({ recurrenceMonths: null, recurrenceEndDate: null });
    expect(
      expenseFormSchema.parse(input({ recurring: true, recurrenceMonths: '6', recurrenceEndDate: '' })),
    ).toMatchObject({ recurrenceMonths: 6, recurrenceEndDate: null });
    expect(
      expenseFormSchema.parse(
        input({ recurring: true, recurrenceMonths: '120', recurrenceEndDate: '2025-03-10' }),
      ),
    ).toMatchObject({ recurrenceMonths: 120, recurrenceEndDate: '2025-03-10' });
  });

  it('rejects a blank or out-of-range interval when recurring', () => {
    expect(issues({ recurring: true, recurrenceMonths: '' })).toEqual([
      ['recurrenceMonths', 'Este campo es obligatorio.'],
    ]);
    for (const recurrenceMonths of ['0', '121', '1,5', 'doce', '-3']) {
      expect(issues({ recurring: true, recurrenceMonths }).map(([path]) => path)).toEqual([
        'recurrenceMonths',
      ]);
    }
    expect(issues({ recurring: true, recurrenceMonths: '121' })).toEqual([
      ['recurrenceMonths', i18n.t('validation.max', { max: 120 })],
    ]);
  });

  it('rejects an end date before the expense date', () => {
    expect(issues({ recurring: true, recurrenceEndDate: '2025-03-09' })).toEqual([
      ['recurrenceEndDate', 'La fecha de fin no puede ser anterior a la del gasto.'],
    ]);
    expect(issues({ recurring: true, recurrenceEndDate: '2025-03-10' })).toEqual([]);
  });

  it('takes the recurrence of a series when editing', () => {
    const series: Expense = { ...expense, recurrenceMonths: 6, recurrenceEndDate: '2027-12-31' };

    expect(defaultsFrom(series)).toMatchObject({
      recurring: true,
      recurrenceMonths: '6',
      recurrenceEndDate: '2027-12-31',
    });
    expect(defaultsFrom({ ...series, recurrenceEndDate: null })).toMatchObject({
      recurring: true,
      recurrenceMonths: '6',
      recurrenceEndDate: '',
    });
  });

  it('builds the create body without recurrence keys when not recurring', () => {
    expect(toCreateBody(values())).toEqual({
      date: '2025-03-10',
      category: 'insurance',
      title: null,
      description: null,
      cost: 420,
    });
    expect(toCreateBody(values({ recurrenceMonths: 12 }))).toEqual({
      date: '2025-03-10',
      category: 'insurance',
      title: null,
      description: null,
      cost: 420,
      recurrenceMonths: 12,
      recurrenceEndDate: null,
    });
  });

  it('builds the update body without recurrence keys for a non-series', () => {
    expect(toUpdateBody(values(), expense)).toEqual({
      date: '2025-03-10',
      category: 'insurance',
      title: null,
      description: null,
      cost: 420,
    });
    // Making a plain expense a series sends its recurrence.
    expect(toUpdateBody(values({ recurrenceMonths: 3, recurrenceEndDate: '2026-01-01' }), expense)).toEqual({
      date: '2025-03-10',
      category: 'insurance',
      title: null,
      description: null,
      cost: 420,
      recurrenceMonths: 3,
      recurrenceEndDate: '2026-01-01',
    });
  });

  it('sends null to stop a series', () => {
    const series: Expense = { ...expense, recurrenceMonths: 12, recurrenceEndDate: '2027-12-31' };

    expect(toUpdateBody(values(), series)).toMatchObject({ recurrenceMonths: null, recurrenceEndDate: null });
    // A series still ticked sends its recurrence, a blank end date as null.
    expect(toUpdateBody(values({ recurrenceMonths: 12 }), series)).toMatchObject({
      recurrenceMonths: 12,
      recurrenceEndDate: null,
    });
  });
});
