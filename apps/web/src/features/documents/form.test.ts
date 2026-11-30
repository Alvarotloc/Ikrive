import type { VehicleDocument } from '@ikrive/shared';
import { describe, expect, it } from 'vitest';
import i18n from '@/i18n';
import { type DocumentFormInput, defaultsFrom, documentFormSchema, renewFormSchema } from './form';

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

describe('renewFormSchema', () => {
  it('requires a renewal date after the current one', () => {
    const schema = renewFormSchema('2026-12-31');
    const message = (expiryDate: string) => schema.safeParse({ expiryDate }).error?.issues[0]?.message;
    expect(message('2026-12-31')).toBe(i18n.t('documents.errors.renewalDate'));
    expect(message('2026-12-30')).toBe(i18n.t('documents.errors.renewalDate'));
    expect(message('')).toEqual(expect.any(String));
    expect(schema.parse({ expiryDate: '2027-01-01' })).toEqual({ expiryDate: '2027-01-01' });
  });
});
