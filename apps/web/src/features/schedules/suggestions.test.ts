import { createMaintenanceScheduleSchema, suggestedSchedules, type Vehicle } from '@ikrive/shared';
import { describe, expect, it } from 'vitest';
import {
  type SelectedValues,
  type SuggestionsFormInput,
  suggestionDefaults,
  suggestionsFormSchema,
  toSuggestionBody,
} from './suggestions';

const today = '2026-06-30';
const suggestions = suggestedSchedules({ type: 'car', fuelType: 'gasoline' }, 'km');
const schema = suggestionsFormSchema(suggestions, 'km');

type Row = SuggestionsFormInput[string];

/** The initial form with some fields of some suggestions changed. */
function input(changes: Record<string, Partial<Row>>): SuggestionsFormInput {
  const form = suggestionDefaults(suggestions);
  for (const [key, row] of Object.entries(changes)) form[key] = { ...form[key], ...row } as Row;
  return form;
}

const issues = (changes: Record<string, Partial<Row>>) =>
  schema.safeParse(input(changes)).error?.issues.map(({ path, message }) => [path.join('.'), message]) ?? [];

/** Body sent for `key`, selected with `row`, in a vehicle with those readings. */
function body(key: string, row: Partial<Row>, odometer: number | null = 84_000) {
  const suggestion = suggestions.find((item) => item.key === key);
  if (!suggestion) throw new Error(`Not suggested: ${key}`);
  const values = schema.parse(input({ [key]: { ...row, selected: true } }))[key] as SelectedValues;
  const result = toSuggestionBody(suggestion, values, { title: 'Aceite', unit: 'km', odometer, today });
  // Every body is valid for the API.
  expect(createMaintenanceScheduleSchema.parse(result)).toEqual(result);
  return result;
}

describe('suggestions form', () => {
  it('starts with nothing selected and the suggested intervals', () => {
    const form = suggestionDefaults(suggestions);
    expect(Object.values(form).some(({ selected }) => selected)).toBe(false);
    expect(form.oil).toEqual({
      selected: false,
      intervalMonths: '12',
      intervalDistance: '15000',
      lastDoneDate: '',
      lastDoneOdometer: '',
    });
    expect(form.coolant).toMatchObject({ intervalMonths: '48', intervalDistance: '' });
  });

  it('ignores the values of unselected suggestions', () => {
    expect(
      issues({
        oil: { intervalMonths: '', intervalDistance: 'abc', lastDoneOdometer: '-1' },
        brakes: { selected: true },
      }),
    ).toEqual([]);
  });

  it('requires an interval in selected suggestions', () => {
    expect(issues({ oil: { selected: true, intervalMonths: '', intervalDistance: '' } })).toEqual([
      ['oil.intervalMonths', 'Indica un intervalo en meses o en km'],
    ]);
    expect(issues({ oil: { selected: true, intervalMonths: '' } })).toEqual([]);
    expect(issues({ oil: { selected: true, intervalDistance: '' } })).toEqual([]);
    expect(issues({ oil: { selected: true, intervalMonths: '0' } }).map(([path]) => path)).toEqual([
      'oil.intervalMonths',
    ]);
  });

  it('requires the date of the last inspection', () => {
    const message =
      'Indica la fecha de la última inspección. Si aún no ha pasado ninguna, añade su vencimiento en Documentos.';
    // Reported along with the errors of other suggestions.
    expect(
      issues({ oil: { selected: true, intervalDistance: 'abc' }, inspection: { selected: true } }),
    ).toEqual([
      ['oil.intervalDistance', expect.any(String)],
      ['inspection.lastDoneDate', message],
    ]);
    expect(issues({ inspection: { selected: true, lastDoneDate: '2026-02-01' } })).toEqual([]);
    expect(issues({ oil: { selected: true } })).toEqual([]);
  });

  it('sends today and the latest reading when last done is blank', () => {
    expect(body('oil', {})).toEqual({
      title: 'Aceite',
      category: 'oil_change',
      intervalMonths: 12,
      intervalDistance: 15_000,
      warnDays: 30,
      warnDistance: 1_000,
      lastDoneDate: today,
      lastDoneOdometer: 84_000,
    });
  });

  it('sends a null odometer when the vehicle has no readings', () => {
    // The purchase is not even an input: only the latest reading counts.
    const vehicle: Pick<Vehicle, 'purchaseDate' | 'purchaseOdometer' | 'odometer'> = {
      purchaseDate: '2020-01-01',
      purchaseOdometer: 3_000,
      odometer: null,
    };
    expect(body('oil', {}, vehicle.odometer?.value ?? null)).toMatchObject({
      lastDoneDate: today,
      lastDoneOdometer: null,
    });
  });

  it('sends the typed values', () => {
    expect(
      body('oil', {
        intervalMonths: '6',
        intervalDistance: '8.000',
        lastDoneDate: '2026-03-01',
        lastDoneOdometer: '80.500',
      }),
    ).toEqual({
      title: 'Aceite',
      category: 'oil_change',
      intervalMonths: 6,
      intervalDistance: 8_000,
      warnDays: 18,
      warnDistance: 800,
      lastDoneDate: '2026-03-01',
      lastDoneOdometer: 80_500,
    });
    expect(body('oil', { intervalMonths: '' })).toMatchObject({ intervalMonths: null, warnDays: 30 });
  });
});
