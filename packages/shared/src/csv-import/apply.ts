import type { OdometerPoint } from '../domain/odometer';
import { validateOdometerWrite } from '../domain/odometer-writes';
import type { CsvImportSummary } from '../schemas/csv-import';
import type { CreateExpense, Expense } from '../schemas/expenses';
import type { CreateFuelLog } from '../schemas/fuel-logs';
import type { CreateMaintenanceRecord } from '../schemas/maintenance';
import { csvRowKey } from './keys';
import type { CsvFuelLog, CsvImportResult, CsvRow, CsvSourceUnits } from './types';

/**
 * Decodes the bytes of a CSV as UTF-8 and strips the BOM. Invalid bytes become U+FFFD and set
 * `replaced`, so the caller can warn that the file may not be UTF-8; a U+FFFD written in a valid
 * UTF-8 file does not.
 */
export function decodeCsv(bytes: Uint8Array): { text: string; replaced: boolean } {
  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes), replaced: false };
  } catch {
    return { text: new TextDecoder('utf-8').decode(bytes), replaced: true };
  }
}

/** What the vehicle already has, to deduplicate and validate the rows against it. */
export interface CsvImportExisting {
  readings: readonly (OdometerPoint & { id: string })[];
  fuelLogs: readonly Pick<CreateFuelLog, 'date' | 'odometer' | 'quantity' | 'totalPrice'>[];
  maintenance: readonly Pick<CreateMaintenanceRecord, 'date' | 'odometer' | 'title' | 'cost'>[];
  expenses: readonly Pick<Expense, 'date' | 'title' | 'cost'>[];
}

export interface CsvImportPlan {
  /** Rows to write, in processing order. */
  accepted: CsvRow[];
  duplicates: number;
  rejected: CsvImportSummary['rejected'];
}

type Parsed = Extract<CsvImportResult, { status: 'parsed' }>;

/** Expenses have no odometer: they only check their date and add no reading. */
const rowOdometer = (row: CsvRow) => {
  if (row.kind === 'odometer') return row.data.value;
  return row.kind === 'expense' ? null : row.data.odometer;
};

/** Refuels, maintenance and expenses first, then the loose readings, each group by row number. */
const processingOrder = (a: CsvRow, b: CsvRow) =>
  Number(a.kind === 'odometer') - Number(b.kind === 'odometer') || a.sourceRow - b.sourceRow;

function storedKeys(existing: CsvImportExisting): Set<string> {
  // `csvRowKey` only reads the fields picked in `CsvImportExisting`.
  return new Set([
    ...existing.readings.map(({ date, value }) => csvRowKey({ kind: 'odometer', data: { date, value } })),
    ...existing.fuelLogs.map((log) => csvRowKey({ kind: 'fuel', data: log as CsvFuelLog })),
    ...existing.maintenance.map((record) =>
      csvRowKey({ kind: 'maintenance', data: record as CreateMaintenanceRecord }),
    ),
    ...existing.expenses.map((expense) => csvRowKey({ kind: 'expense', data: expense as CreateExpense })),
  ]);
}

/**
 * Whether some reading contradicts a candidate (`findOdometerConflict` finds one), in O(log n) instead of
 * a scan of every reading: two Fenwick trees over `dates` (every date that can be added or asked), one
 * with the highest value before each date and one with the lowest value after it. Same strict comparisons
 * as `findOdometerConflict`, so both always agree; a value that is not a number never conflicts, there too.
 */
function odometerIndex(dates: Iterable<string>) {
  const sorted = [...new Set(dates)].sort();
  const size = sorted.length;
  const maxBefore = new Array<number>(size + 1).fill(Number.NEGATIVE_INFINITY);
  const minAfter = new Array<number>(size + 1).fill(Number.POSITIVE_INFINITY);
  const position = (date: string) => {
    let low = 0;
    let high = size - 1;
    while (low < high) {
      const middle = (low + high) >> 1;
      if ((sorted[middle] as string) < date) low = middle + 1;
      else high = middle;
    }
    return low;
  };
  return {
    add(date: string, value: number) {
      const index = position(date);
      // `maxBefore` by position from the start, `minAfter` by position from the end (both 1-based).
      for (let node = index + 1; node <= size; node += node & -node) {
        if (value > (maxBefore[node] as number)) maxBefore[node] = value;
      }
      for (let node = size - index; node <= size; node += node & -node) {
        if (value < (minAfter[node] as number)) minAfter[node] = value;
      }
    },
    conflicts(date: string, value: number) {
      const index = position(date);
      for (let node = index; node > 0; node -= node & -node) {
        if ((maxBefore[node] as number) > value) return true;
      }
      for (let node = size - index - 1; node > 0; node -= node & -node) {
        if ((minAfter[node] as number) < value) return true;
      }
      return false;
    },
  };
}

/**
 * Decides which parsed rows are written: a row whose key is already stored or was already seen in the
 * file is a duplicate; a row whose date is in the future or whose odometer contradicts the stored
 * readings, or those of the rows accepted before it, is rejected; the rest are accepted.
 */
export function planCsvImport(
  rows: readonly CsvRow[],
  existing: CsvImportExisting,
  today: string,
): CsvImportPlan {
  const seen = storedKeys(existing);
  const readings = [...existing.readings];
  const index = odometerIndex([...readings.map(({ date }) => date), ...rows.map((row) => row.data.date)]);
  for (const { date, value } of readings) index.add(date, value);
  const plan: CsvImportPlan = { accepted: [], duplicates: 0, rejected: [] };
  for (const row of [...rows].sort(processingOrder)) {
    if (seen.has(row.key)) {
      plan.duplicates += 1;
      continue;
    }
    seen.add(row.key);
    const { date } = row.data;
    const odometer = rowOdometer(row);
    // Only a row that fails scans the readings, to report the same conflict as a single write: the first
    // one in `readings` (the stored ones in their order, then the accepted rows in processing order).
    const fails = date > today || (odometer != null && index.conflicts(date, odometer));
    const error = fails ? validateOdometerWrite({ readings, date, odometer, today }) : null;
    if (error) {
      plan.rejected.push({
        row: row.sourceRow,
        kind: row.kind,
        reason: error.kind === 'future_date' ? 'future_date' : 'odometer_conflict',
        conflict:
          error.kind === 'conflict' ? { date: error.conflict.date, value: error.conflict.value } : null,
      });
      continue;
    }
    plan.accepted.push(row);
    if (odometer != null) {
      readings.push({ id: `csv:${row.sourceRow}`, date, value: odometer });
      index.add(date, odometer);
      seen.add(csvRowKey({ kind: 'odometer', data: { date, value: odometer } }));
    }
  }
  return plan;
}

/** Response of the import, from the parser result and the plan. */
export function csvImportSummary(
  parsed: Parsed,
  plan: CsvImportPlan,
  flags: { dryRun: boolean; encodingReplaced: boolean },
): CsvImportSummary {
  const created = { odometer: 0, fuel: 0, maintenance: 0, expense: 0 };
  for (const row of plan.accepted) created[row.kind] += 1;
  return {
    dryRun: flags.dryRun,
    format: parsed.format,
    created,
    duplicates: plan.duplicates,
    rejected: plan.rejected,
    errors: parsed.errors,
    skipped: parsed.skipped,
    droppedFuelFields: parsed.droppedFuelFields,
    encodingReplaced: flags.encodingReplaced,
  };
}

const formatUnits = (units: CsvSourceUnits) =>
  [units.distance, units.quantity].filter((unit) => unit !== null).join(', ');

/** `errors` of the 400 for a result that is not `parsed`: which file or option to change. */
export function csvImportProblemErrors(
  result: Exclude<CsvImportResult, { status: 'parsed' }>,
): { path: string; message: string }[] {
  if (result.status === 'unknown') return [{ path: 'file', message: 'Unrecognized CSV format' }];
  if (result.status === 'needs_options') {
    return result.missing.map((option) => ({
      path: option.startsWith('columns.') ? `mapping.${option}` : option,
      message: 'Required',
    }));
  }
  return [
    {
      path: 'sourceUnits',
      message: `The file units (${formatUnits(result.source)}) differ from the vehicle units (${formatUnits(result.target)})`,
    },
  ];
}
