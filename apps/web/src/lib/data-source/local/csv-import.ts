import { expenses, fuelLogs, maintenanceRecords, odometerReadings } from '@ikrive/db/schema';
import { CSV_IMPORT_MAX_BYTES, csvImportRequestSchema, fuelQuantityUnit, todayIn } from '@ikrive/shared';
import {
  type CsvRow,
  csvImportProblemErrors,
  csvImportSummary,
  decodeCsv,
  parseCsvImport,
  planCsvImport,
} from '@ikrive/shared/csv-import';
import { getTableColumns, type Table } from 'drizzle-orm';
import type { DataSource } from '../types';
import type { LocalDb, LocalTx } from './database';
import { listExpenses } from './expenses';
import { fileBytes } from './files';
import { listFuelLogs } from './fuel-logs';
import { listMaintenanceRecords } from './maintenance';
import { parseInput, problem } from './problems';
import { settingsRow } from './settings';
import { listReadings, requireVehicle } from './vehicles';

/** `SQLITE_MAX_VARIABLE_NUMBER` of older SQLite builds: no multi-row insert may bind more parameters. */
const MAX_PARAMS = 999;

/** `rows` inserted in as few statements as `table` allows within `MAX_PARAMS`, in order. */
async function insertInBatches<T>(
  table: Table,
  rows: readonly T[],
  insert: (batch: T[]) => Promise<unknown>,
): Promise<void> {
  const size = Math.floor(MAX_PARAMS / Object.keys(getTableColumns(table)).length);
  for (let start = 0; start < rows.length; start += size) await insert(rows.slice(start, start + size));
}

/**
 * The same rows as the API's `csv-import/repository.ts`, inside the import's transaction. Every call to the
 * device's plugin is a trip over the Capacitor bridge, so the rows go in multi-row inserts per table (the
 * readings first, for the foreign keys of the refuels and maintenance records), with their ids generated
 * here instead of read back with `RETURNING`.
 */
async function applyRows(tx: LocalTx, vehicleId: string, rows: readonly CsvRow[]): Promise<void> {
  const readings: (typeof odometerReadings.$inferInsert)[] = [];
  const logs: (typeof fuelLogs.$inferInsert)[] = [];
  const records: (typeof maintenanceRecords.$inferInsert)[] = [];
  const costs: (typeof expenses.$inferInsert)[] = [];
  const reading = (date: string, value: number, source: 'manual' | 'fuel' | 'maintenance') => {
    const id = crypto.randomUUID();
    readings.push({ id, vehicleId, date, value, source });
    return id;
  };

  for (const row of rows) {
    if (row.kind === 'odometer') {
      reading(row.data.date, row.data.value, 'manual');
    } else if (row.kind === 'fuel') {
      const odometerReadingId = reading(row.data.date, row.data.odometer, 'fuel');
      logs.push({ ...row.data, vehicleId, odometerReadingId });
    } else if (row.kind === 'expense') {
      costs.push({ ...row.data, vehicleId });
    } else {
      const { odometer } = row.data;
      const odometerReadingId = odometer == null ? null : reading(row.data.date, odometer, 'maintenance');
      records.push({ ...row.data, vehicleId, odometerReadingId, scheduleId: null });
    }
  }

  await insertInBatches(odometerReadings, readings, (batch) => tx.insert(odometerReadings).values(batch));
  await insertInBatches(fuelLogs, logs, (batch) => tx.insert(fuelLogs).values(batch));
  await insertInBatches(maintenanceRecords, records, (batch) => tx.insert(maintenanceRecords).values(batch));
  await insertInBatches(expenses, costs, (batch) => tx.insert(expenses).values(batch));
}

/**
 * `csvImport` of the local `DataSource`: the orchestration of the API's `csv-import/service.ts` on the
 * device, with the same limit, parser, plan (duplicates, order, odometer and future dates) and problems.
 * Only inner helpers are called: another serialized method would wait for this one in the queue forever.
 */
export function localCsvImport(db: LocalDb): DataSource['csvImport'] {
  return {
    async import(vehicleId, file, input = {}) {
      // Before reading the file, as the API's multipart limit stops the upload.
      if (file.size > CSV_IMPORT_MAX_BYTES) throw problem(413, 'request file too large');
      const { dryRun, ...options } = parseInput(csvImportRequestSchema, input);
      const vehicle = await requireVehicle(db, vehicleId);
      const { distanceUnit, volumeUnit, timezone } = await settingsRow(db);

      const { text, replaced } = decodeCsv(await fileBytes(file));
      const result = parseCsvImport(text, {
        ...options,
        target: { distance: distanceUnit, quantity: fuelQuantityUnit(vehicle.fuelType, volumeUnit) },
      });
      if (result.status !== 'parsed') {
        throw problem(400, 'Bad Request', 'The CSV cannot be imported', csvImportProblemErrors(result));
      }

      const plan = planCsvImport(
        result.rows,
        {
          readings: await listReadings(db, vehicleId),
          fuelLogs: await listFuelLogs(db, vehicleId),
          maintenance: await listMaintenanceRecords(db, vehicleId),
          expenses: await listExpenses(db, vehicleId),
        },
        todayIn(timezone),
      );
      if (!dryRun) await db.transaction((tx) => applyRows(tx, vehicleId, plan.accepted));
      return csvImportSummary(result, plan, { dryRun, encodingReplaced: replaced });
    },
  };
}
