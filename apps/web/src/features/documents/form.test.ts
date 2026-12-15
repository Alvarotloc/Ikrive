import type { VehicleDocument } from '@ikrive/shared';
import { describe, expect, it } from 'vitest';
import i18n from '@/i18n';
import { todayIso } from '@/lib/format';
import {
  type DocumentFormInput,
  defaultsFrom,
  documentFormSchema,
  type RenewFormInput,
  renewDefaults,
  renewFormSchema,
} from './form';

const values = (overrides: Partial<DocumentFormInput> = {}): DocumentFormInput => ({
  type: 'inspection',
  title: 'ITV',
  expiryDate: '2027-03-01',
  warnDays: '15',
  notes: 'Estación de Getafe',
  ...overrides,
});

/** Error messages of `field`, as the form shows them. */
const errorsOf = (field: keyof DocumentFormInput, overrides: Partial<DocumentFormInput>) =>
  documentFormSchema
    .safeParse(values(overrides))
    .error?.issues.filter((issue) => issue.path[0] === field)
    .map((issue) => issue.message) ?? [];

const document: VehicleDocument = {
  id: 'd1',
  vehicleId: 'v1',
  type: 'registration',
  title: 'Permiso',
  expiryDate: null,
  warnDays: 0,
  notes: null,
  status: 'valid',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

describe('defaultsFrom', () => {
  it('defaults to insurance and 30 days', () => {
    expect(defaultsFrom()).toEqual({
      type: 'insurance',
      title: '',
      expiryDate: '',
      warnDays: '30',
      notes: '',
    });
  });

  it('takes the values of the document when editing', () => {
    expect(defaultsFrom(document)).toEqual({
      type: 'registration',
      title: 'Permiso',
      expiryDate: '',
      warnDays: '0',
      notes: '',
    });
    expect(defaultsFrom({ ...document, expiryDate: '2027-03-01', warnDays: 60, notes: 'Copia' })).toEqual({
      type: 'registration',
      title: 'Permiso',
      expiryDate: '2027-03-01',
      warnDays: '60',
      notes: 'Copia',
    });
  });
});

describe('documentFormSchema', () => {
  it('turns a blank expiry date and notes into null', () => {
    expect(documentFormSchema.parse(values({ expiryDate: '', notes: '   ' }))).toEqual({
      type: 'inspection',
      title: 'ITV',
      expiryDate: null,
      warnDays: 15,
      notes: null,
    });
    expect(documentFormSchema.parse(values())).toEqual({
      type: 'inspection',
      title: 'ITV',
      expiryDate: '2027-03-01',
      warnDays: 15,
      notes: 'Estación de Getafe',
    });
  });

  it('rejects a blank or long title', () => {
    expect(errorsOf('title', { title: '   ' })).toEqual(['Este campo es obligatorio.']);
    expect(errorsOf('title', { title: 'x'.repeat(121) })).toEqual(['No puede superar los 120 caracteres.']);
    expect(errorsOf('title', { title: 'x'.repeat(120) })).toEqual([]);
  });

  it('rejects blank, decimal, negative or too large warning days', () => {
    for (const warnDays of ['', '  ', '1.5', '1,5', '-1', 'mucho', '366']) {
      expect(errorsOf('warnDays', { warnDays }), warnDays).toHaveLength(1);
    }
    expect(errorsOf('warnDays', { warnDays: '' })).toEqual(['Este campo es obligatorio.']);
    expect(errorsOf('warnDays', { warnDays: '1.5' })).toEqual(['Introduce un número válido.']);
    for (const warnDays of ['0', '365', ' 30 ']) expect(errorsOf('warnDays', { warnDays })).toEqual([]);
  });

  it('rejects long notes', () => {
    expect(errorsOf('notes', { notes: 'x'.repeat(2001) })).toHaveLength(1);
    expect(errorsOf('notes', { notes: 'x'.repeat(2000) })).toEqual([]);
  });
});

const renewal = (overrides: Partial<RenewFormInput> = {}): RenewFormInput => ({
  expiryDate: '2027-01-01',
  cost: '',
  category: 'insurance',
  title: 'Póliza',
  recurring: false,
  recurrenceMonths: '12',
  ...overrides,
});

/** Paths of the issues of a renewal with `overrides`, with the message of each. */
const renewalIssues = (overrides: Partial<RenewFormInput>) =>
  renewFormSchema('2026-12-31')
    .safeParse(renewal(overrides))
    .error?.issues.map((issue) => [issue.path.join('.'), issue.message]) ?? [];

describe('renewFormSchema', () => {
  it('requires a renewal date after the current one', () => {
    const schema = renewFormSchema('2026-12-31');
    const message = (expiryDate: string) =>
      schema.safeParse(renewal({ expiryDate })).error?.issues[0]?.message;
    expect(message('2026-12-31')).toBe(i18n.t('documents.errors.renewalDate'));
    expect(message('2026-12-30')).toBe(i18n.t('documents.errors.renewalDate'));
    expect(message('')).toEqual(expect.any(String));
    expect(schema.parse(renewal()).expiryDate).toBe('2027-01-01');
  });

  it('has no expense when the cost is blank', () => {
    const schema = renewFormSchema('2026-12-31');
    expect(schema.parse(renewal())).toEqual({ expiryDate: '2027-01-01', expense: null });
    // The other expense fields are ignored, even if invalid.
    expect(
      schema.parse(renewal({ cost: '  ', title: 'x'.repeat(121), recurring: true, recurrenceMonths: '0' })),
    ).toEqual({ expiryDate: '2027-01-01', expense: null });
  });

  it('builds the expense with today, the category, the title and the cost', () => {
    const schema = renewFormSchema('2026-12-31');
    expect(schema.parse(renewal({ cost: '1.234,56', category: 'tax', title: ' Póliza 2027 ' }))).toEqual({
      expiryDate: '2027-01-01',
      expense: { date: todayIso(), category: 'tax', title: 'Póliza 2027', cost: 1234.56 },
    });
    expect(schema.parse(renewal({ cost: '420', title: '' })).expense).toEqual({
      date: todayIso(),
      category: 'insurance',
      title: null,
      cost: 420,
    });
  });

  it('adds the interval only when recurring', () => {
    const schema = renewFormSchema('2026-12-31');
    expect(schema.parse(renewal({ cost: '420', recurring: true, recurrenceMonths: '6' })).expense).toEqual({
      date: todayIso(),
      category: 'insurance',
      title: 'Póliza',
      cost: 420,
      recurrenceMonths: 6,
    });
    expect(schema.parse(renewal({ cost: '420', recurrenceMonths: 'nunca' })).expense).not.toHaveProperty(
      'recurrenceMonths',
    );
  });

  it('rejects an invalid cost, long title or interval when there is a cost', () => {
    for (const cost of ['0', 'mucho', '-5']) {
      expect(renewalIssues({ cost }).map(([path]) => path)).toEqual(['cost']);
    }
    expect(renewalIssues({ cost: '420', title: 'x'.repeat(121) })).toEqual([
      ['title', 'No puede superar los 120 caracteres.'],
    ]);
    expect(renewalIssues({ cost: '420', recurring: true, recurrenceMonths: '' })).toEqual([
      ['recurrenceMonths', 'Este campo es obligatorio.'],
    ]);
    expect(renewalIssues({ cost: '420', recurring: true, recurrenceMonths: '121' })).toEqual([
      ['recurrenceMonths', i18n.t('validation.max', { max: 120 })],
    ]);
  });
});

describe('renewDefaults', () => {
  it('proposes the category of the document type and its title', () => {
    expect(renewDefaults({ type: 'registration', title: 'Permiso' })).toEqual({
      expiryDate: '',
      cost: '',
      category: 'tax',
      title: 'Permiso',
      recurring: false,
      recurrenceMonths: '12',
    });
    expect(renewDefaults({ type: 'insurance', title: 'Póliza' }).category).toBe('insurance');
    expect(renewDefaults({ type: 'inspection', title: 'ITV' }).category).toBe('other');
  });

  it('restores what was typed before the camera, or only the expiry date', () => {
    const expense = {
      cost: '420',
      category: 'other' as const,
      title: 'Seguro',
      recurring: true,
      recurrenceMonths: '6',
    };
    expect(
      renewDefaults({ type: 'insurance', title: 'Póliza' }, { expiryDate: '2027-12-31', expense }),
    ).toEqual({ expiryDate: '2027-12-31', ...expense });
    expect(renewDefaults({ type: 'insurance', title: 'Póliza' }, { expiryDate: '2027-12-31' })).toEqual({
      expiryDate: '2027-12-31',
      cost: '',
      category: 'insurance',
      title: 'Póliza',
      recurring: false,
      recurrenceMonths: '12',
    });
  });
});
