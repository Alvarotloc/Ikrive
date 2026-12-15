import { expenses, fuelLogs, maintenanceRecords, odometerReadings } from '@ikrive/db/schema';
import type { LocalDb } from '@/lib/data-source/local';
import type { DataSource } from '@/lib/data-source/types';

/**
 * Deterministic CSV files for the speed measurement of the local CSV import (`csv-import.perf.ts`) and its
 * equivalence tests (`local-csv-import.test.ts`): no `Math.random`, no current date, every date before 2026
 * except the ones meant to be in the future.
 */

const DAY_MS = 86_400_000;

/** `YYYY-MM-DD` of `start` plus `days`. */
const dayOf = (start: string, days: number) =>
  new Date(Date.parse(`${start}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

const quoted = (fields: readonly (string | number)[]) => fields.map((field) => `"${field}"`).join(',');

const FUELIO_LOG_HEADER = quoted([
  'Data',
  'Odo (km)',
  'Fuel (litres)',
  'Full',
  'Price (optional)',
  'l/100km (optional)',
  'latitude (optional)',
  'longitude (optional)',
  'City (optional)',
  'Notes (optional)',
  'Missed',
  'TankNumber',
  'FuelType',
  'VolumePrice',
  'StationID (optional)',
  'ExcludeDistance',
  'UniqueId',
  'TankCalc',
]);

const FUELIO_COSTS_HEADER = quoted([
  'CostTitle',
  'Date',
  'Odo',
  'CostTypeID',
  'Notes',
  'Cost',
  'flag',
  'idR',
  'read',
  'RemindOdo',
  'RemindDate',
  'isTemplate',
  'RepeatOdo',
  'RepeatMonths',
  'isIncome',
  'UniqueId',
]);

/** Cost categories of the generated files: oil and ITV are maintenance, insurance and tolls are expenses. */
const FUELIO_CATEGORIES = { oil: 1, insurance: 2, itv: 3, tolls: 4 } as const;

interface Refuel {
  date: string;
  /** A string to write an invalid number on purpose. */
  odometer: number | string;
  quantity: number | string;
  price: number;
  id: number;
}

const refuelLine = ({ date, odometer, quantity, price, id }: Refuel) =>
  quoted([
    `${date} 08:30`,
    odometer,
    quantity,
    1,
    price.toFixed(2),
    '',
    '',
    '',
    '',
    '',
    0,
    1,
    110,
    '',
    0,
    0,
    id,
    0,
  ]);

interface Cost {
  title: string;
  date: string;
  /** 0: not recorded. */
  odometer: number;
  category: number;
  cost: number | string;
  template?: boolean;
  income?: boolean;
  id: number;
}

const costLine = ({ title, date, odometer, category, cost, template, income, id }: Cost) =>
  quoted([
    title,
    date,
    odometer,
    category,
    '',
    typeof cost === 'number' ? cost.toFixed(2) : cost,
    0,
    0,
    1,
    0,
    '',
    template ? 1 : 0,
    0,
    0,
    income ? 1 : 0,
    id,
  ]);

/** A Fuelio export (same sections as `packages/shared/src/csv-import/fixtures/fuelio.csv`). */
function fuelioFile(refuels: readonly string[], costs: readonly string[]): string {
  const lines = [
    '"## Vehicle"',
    quoted(['Name', 'DistUnit', 'FuelUnit', 'ImportCSVDateFormat']),
    quoted(['Coche de prueba', 0, 0, 'dd.MM.yyyy']),
    '"## Log"',
    FUELIO_LOG_HEADER,
    ...refuels,
  ];
  if (costs.length > 0) {
    lines.push(
      '"## CostCategories"',
      quoted(['CostTypeID', 'Name', 'priority']),
      quoted([FUELIO_CATEGORIES.oil, 'Cambio de aceite', 0]),
      quoted([FUELIO_CATEGORIES.insurance, 'Seguro', 0]),
      quoted([FUELIO_CATEGORIES.itv, 'ITV', 0]),
      quoted([FUELIO_CATEGORIES.tolls, 'Peajes', 0]),
      '"## Costs"',
      FUELIO_COSTS_HEADER,
      ...costs,
    );
  }
  return `${lines.join('\n')}\n`;
}

const quantityOf = (index: number) => 30 + (index % 17) * 0.5;
const priceOf = (index: number) => Number((quantityOf(index) * 1.45).toFixed(2));

/**
 * A Fuelio file with `count` refuels, one per day from 2016-01-01 with a growing odometer. Every 100 rows,
 * one repeats the row before it (a duplicate), one has an invalid quantity (an error) and one goes back on
 * the odometer (a conflict), so the result has created, skipped and failed rows.
 */
export function fuelioRefuels(count: number): string {
  const lines: string[] = [];
  for (let index = 0; index < count; index += 1) {
    const refuel: Refuel = {
      date: dayOf('2016-01-01', index),
      odometer: 10_000 + 37 * index,
      quantity: quantityOf(index),
      price: priceOf(index),
      id: 1000 + index,
    };
    const step = index % 100;
    const previous = lines[lines.length - 1];
    if (step === 97 && previous) lines.push(previous);
    else if (step === 98) lines.push(refuelLine({ ...refuel, quantity: 'abc' }));
    else if (step === 99) lines.push(refuelLine({ ...refuel, odometer: 10_000 + 37 * index - 1000 }));
    else lines.push(refuelLine(refuel));
  }
  return fuelioFile(lines, []);
}

/** Refuels of the equivalence dataset: one per day from 2019-01-01. */
const EQUIVALENCE_START = '2019-01-01';
const EQUIVALENCE_REFUELS = 800;
const EQUIVALENCE_COSTS = 200;
const equivalenceOdometer = (day: number) => 50_000 + 40 * day;

/**
 * The equivalence dataset of the local CSV import (design › Datos of `specs/local-csv-import-speed`):
 * - `seed`: what the vehicle has before importing: manual readings (two of them contradict later rows of
 *   the file, the newest one must be the reported conflict), a refuel and an expense equal to rows of the
 *   file.
 * - `fuelio`: ~1000 rows of refuels and costs (maintenance with and without odometer, expenses, a template
 *   and an income), with duplicates in the file and against the seed, conflicts against the seed and
 *   against rows accepted before, dates in 2099 and invalid numbers.
 * - `odometer`: a LubeLogger odometer file imported afterwards, with readings equal to imported refuels,
 *   conflicts, new readings and one in the future.
 */
export function equivalenceDataset(): {
  seed: (local: DataSource, vehicleId: string) => Promise<void>;
  fuelio: string;
  odometer: string;
} {
  const refuels: string[] = [];
  for (let day = 0; day < EQUIVALENCE_REFUELS; day += 1) {
    const refuel: Refuel = {
      date: dayOf(EQUIVALENCE_START, day),
      odometer: equivalenceOdometer(day),
      quantity: quantityOf(day),
      price: priceOf(day),
      id: 5000 + day,
    };
    const previous = refuels[refuels.length - 1];
    if (day % 50 === 10 && previous) refuels.push(previous);
    else if (day % 50 === 20) refuels.push(refuelLine({ ...refuel, quantity: 'abc' }));
    else if (day % 50 === 30)
      refuels.push(refuelLine({ ...refuel, odometer: equivalenceOdometer(day) - 900 }));
    else if (day % 100 === 45) refuels.push(refuelLine({ ...refuel, date: dayOf('2099-01-01', day) }));
    else refuels.push(refuelLine(refuel));
  }

  const costs: string[] = [];
  for (let index = 0; index < EQUIVALENCE_COSTS; index += 1) {
    const day = 4 * index + 2;
    const date = dayOf(EQUIVALENCE_START, day);
    const kind = index % 4;
    const cost: Cost =
      kind === 0
        ? {
            title: `Aceite ${index}`,
            date,
            odometer: equivalenceOdometer(day) + 5,
            category: FUELIO_CATEGORIES.oil,
            cost: 80 + index,
            id: 9000 + index,
          }
        : kind === 1
          ? {
              title: `ITV ${index}`,
              date,
              odometer: 0,
              category: FUELIO_CATEGORIES.itv,
              cost: 45.5,
              id: 9000 + index,
            }
          : kind === 2
            ? {
                title: `Seguro ${index}`,
                date,
                odometer: 0,
                category: FUELIO_CATEGORIES.insurance,
                cost: 300 + index,
                id: 9000 + index,
              }
            : {
                title: '',
                date,
                odometer: 0,
                category: FUELIO_CATEGORIES.tolls,
                cost: 4.35,
                id: 9000 + index,
              };
    const previous = costs[costs.length - 1];
    if (index % 40 === 8) costs.push(costLine({ ...cost, odometer: equivalenceOdometer(day) - 2000 }));
    else if (index % 40 === 21 && previous) costs.push(previous);
    else if (index % 40 === 30) costs.push(costLine({ ...cost, cost: 'n/a' }));
    else if (index === 151) costs.push(costLine({ ...cost, date: '2099-06-01' }));
    else if (index === 65) costs.push(costLine({ ...cost, template: true }));
    else if (index === 66) costs.push(costLine({ ...cost, income: true }));
    else costs.push(costLine(cost));
  }

  const odometer = ['Date,InitialOdometer,Odometer'];
  // Equal to the readings of imported refuels (duplicates), and one day whose refuel was a duplicate row.
  for (let day = 0; day < 20; day += 1) {
    odometer.push(`${dayOf(EQUIVALENCE_START, day)},0,${equivalenceOdometer(day)}`);
  }
  // Conflicts with the refuels around them.
  for (let day = 700; day < 720; day += 1) odometer.push(`${dayOf(EQUIVALENCE_START, day)},0,1000`);
  // New readings after the last refuel, the first one repeated, and one in the future.
  for (let index = 0; index < 20; index += 1) {
    odometer.push(`${dayOf('2021-06-01', 7 * index)},0,${100_000 + 300 * index}`);
  }
  odometer.push(`${dayOf('2021-06-01', 0)},0,100000`, '2099-01-01,0,200000');

  const seededRefuel = 400;
  const seededExpense = 50;
  const seed = async (local: DataSource, vehicleId: string) => {
    await local.odometer.add(vehicleId, { date: dayOf(EQUIVALENCE_START, 5), value: equivalenceOdometer(5) });
    await local.odometer.add(vehicleId, {
      date: dayOf(EQUIVALENCE_START, 100),
      value: equivalenceOdometer(100) + 10,
    });
    // Rows after day 600 with a lower odometer conflict with these; after day 610, with both.
    await local.odometer.add(vehicleId, {
      date: dayOf(EQUIVALENCE_START, 600),
      value: equivalenceOdometer(600) + 3000,
    });
    await local.odometer.add(vehicleId, {
      date: dayOf(EQUIVALENCE_START, 610),
      value: equivalenceOdometer(610) + 3500,
    });
    await local.fuelLogs.create(vehicleId, {
      date: dayOf(EQUIVALENCE_START, seededRefuel),
      odometer: equivalenceOdometer(seededRefuel),
      quantity: quantityOf(seededRefuel),
      totalPrice: priceOf(seededRefuel),
    });
    const day = 4 * seededExpense + 2;
    await local.expenses.create(vehicleId, {
      date: dayOf(EQUIVALENCE_START, day),
      category: 'insurance',
      title: `Seguro ${seededExpense}`,
      cost: 300 + seededExpense,
    });
  };

  return { seed, fuelio: fuelioFile(refuels, costs), odometer: `${odometer.join('\n')}\n` };
}

/** A sort that only depends on the content of the rows. */
const stable = <T>(rows: T[]) =>
  rows
    .map((row) => ({ row, key: JSON.stringify(row) }))
    .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
    .map(({ row }) => row);

/**
 * The rows of the import tables without ids, foreign keys nor timestamps, in a stable order: every refuel
 * and maintenance record carries the `{date, value, source}` of its linked reading instead of its id.
 */
export async function storedImportRows(db: LocalDb) {
  const readings = await db.select().from(odometerReadings).all();
  const linked = new Map(readings.map(({ id, date, value, source }) => [id, { date, value, source }]));
  const reading = (id: string | null) => (id === null ? null : (linked.get(id) ?? 'missing'));
  return {
    readings: stable(readings.map(({ date, value, source }) => ({ date, value, source }))),
    fuelLogs: stable(
      (await db.select().from(fuelLogs).all()).map(
        ({ id: _id, vehicleId: _v, createdAt: _c, updatedAt: _u, odometerReadingId, ...log }) => ({
          ...log,
          reading: reading(odometerReadingId),
        }),
      ),
    ),
    maintenance: stable(
      (await db.select().from(maintenanceRecords).all()).map(
        ({ id: _id, vehicleId: _v, createdAt: _c, updatedAt: _u, odometerReadingId, ...record }) => ({
          ...record,
          reading: reading(odometerReadingId),
        }),
      ),
    ),
    // The columns the import writes: the recurrence ones (added later, always null for an imported
    // expense) are left out so the snapshot recorded before them still applies.
    expenses: stable(
      (await db.select().from(expenses).all()).map(({ date, category, title, description, cost }) => ({
        date,
        category,
        title,
        description,
        cost,
      })),
    ),
  };
}
