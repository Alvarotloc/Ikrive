import { createHash } from 'node:crypto';
import { cpus } from 'node:os';
import process from 'node:process';
import { fuelQuantityUnit, todayIn } from '@ikrive/shared';
import { decodeCsv, parseCsvImport, planCsvImport } from '@ikrive/shared/csv-import';
import { expect, it } from 'vitest';
import { createBridgedSqlite } from '@/test/bridged-sqlite';
import { fuelioRefuels, storedImportRows } from '@/test/csv-import-dataset';
import { fakeImages } from '@/test/fake-images';
import { createMemoryFileStore } from '@/test/memory-file-store';
import { createMemorySqlite } from '@/test/memory-sqlite';
import { listExpenses } from './expenses';
import { listFuelLogs } from './fuel-logs';
import { createLocalDataSource, openLocalDatabase } from './index';
import { listMaintenanceRecords } from './maintenance';
import { settingsRow } from './settings';
import { listReadings, requireVehicle } from './vehicles';

/**
 * Speed of the local CSV import (`specs/local-csv-import-speed/design.md` › Medición): 3000 Fuelio refuels
 * into an empty vehicle over the bridged engine (each call counted and resolved in a macrotask, as over
 * the Capacitor bridge). Prints one `CSV_IMPORT_PERF {json}` line. Heavy on CPU (one thread, six imports):
 * run it only with `pnpm --filter @ikrive/web perf:csv-import`, never inside `pnpm test`.
 *
 * `modelledMs = medianMs + calls.total × callMs`: what the phone takes, with `callMs` the cost of one trip
 * over the bridge, calibrated once with the ~65 s measured on the phone (#93) before the speed-up.
 */

const ROWS = 3000;
const WARM_UP = 1;
const RUNS = 5;
/**
 * Milliseconds per call to the device's plugin (`IKRIVE_PERF_CALL_MS` overrides it), calibrated once before
 * the speed-up: (65 000 ms on the phone − 7 098 ms median here) / 5 828 calls, on an i7-14700F with Node 24.
 */
const CALL_MS = 9.94;

const median = (values: readonly number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? Number.NaN;
};
const round = (value: number) => Math.round(value * 100) / 100;
const elapsed = (start: number) => performance.now() - start;

/** Largest gap between ticks of a 1 ms interval until `stop()`: how long the event loop was blocked. */
function watchEventLoop(): { stop: () => number } {
  let last = performance.now();
  let max = 0;
  const tick = () => {
    const now = performance.now();
    max = Math.max(max, now - last);
    last = now;
  };
  const timer = setInterval(tick, 1);
  return {
    stop: () => {
      clearInterval(timer);
      tick();
      return max;
    },
  };
}

async function freshVehicle() {
  const bridge = createBridgedSqlite(createMemorySqlite());
  const db = await openLocalDatabase(bridge.callback);
  const local = createLocalDataSource(db, { files: createMemoryFileStore(), images: fakeImages() });
  const vehicleId = (await local.vehicles.create({ make: 'Seat', model: 'Ibiza' })).id;
  return { ...bridge, db, local, vehicleId };
}

/** The three synchronous phases of the import, with the arguments the import gives them. */
async function phases({ db, vehicleId }: Awaited<ReturnType<typeof freshVehicle>>, bytes: Uint8Array) {
  const vehicle = await requireVehicle(db, vehicleId);
  const { distanceUnit, volumeUnit, timezone } = await settingsRow(db);
  const existing = {
    readings: await listReadings(db, vehicleId),
    fuelLogs: await listFuelLogs(db, vehicleId),
    maintenance: await listMaintenanceRecords(db, vehicleId),
    expenses: await listExpenses(db, vehicleId),
  };
  const today = todayIn(timezone);

  let start = performance.now();
  const { text } = decodeCsv(bytes);
  const decodeMs = elapsed(start);
  start = performance.now();
  const result = parseCsvImport(text, {
    target: { distance: distanceUnit, quantity: fuelQuantityUnit(vehicle.fuelType, volumeUnit) },
  });
  const parseMs = elapsed(start);
  if (result.status !== 'parsed') throw new Error(`The generated CSV is not importable: ${result.status}`);
  start = performance.now();
  planCsvImport(result.rows, existing, today);
  const planMs = elapsed(start);
  return { decodeMs, parseMs, planMs };
}

it(`measures the local import of ${ROWS} refuels`, async () => {
  const csv = fuelioRefuels(ROWS);
  const bytes = new TextEncoder().encode(csv);
  const file = () => new File([bytes], 'fuelio.csv', { type: 'text/csv' });
  const callMs = Number(process.env.IKRIVE_PERF_CALL_MS ?? CALL_MS);

  const times: number[] = [];
  const dryRuns: number[] = [];
  const blocks: number[] = [];
  const phaseRuns: { decodeMs: number; parseMs: number; planMs: number }[] = [];
  const fingerprints = new Set<string>();
  let calls = { run: 0, query: 0 };

  for (let pass = 0; pass < WARM_UP + RUNS; pass += 1) {
    const vehicle = await freshVehicle();
    const measured = pass >= WARM_UP;

    let start = performance.now();
    const preview = await vehicle.local.csvImport.import(vehicle.vehicleId, file(), { dryRun: true });
    const dryRunMs = elapsed(start);
    const phaseTimes = await phases(vehicle, bytes);

    vehicle.calls.run = 0;
    vehicle.calls.query = 0;
    const eventLoop = watchEventLoop();
    start = performance.now();
    const summary = await vehicle.local.csvImport.import(vehicle.vehicleId, file());
    const importMs = elapsed(start);
    const blockMs = eventLoop.stop();
    calls = { ...vehicle.calls };

    expect(preview).toEqual({ ...summary, dryRun: true });
    const rows = await storedImportRows(vehicle.db);
    fingerprints.add(createHash('sha256').update(JSON.stringify({ summary, rows })).digest('hex'));
    if (measured) {
      times.push(importMs);
      dryRuns.push(dryRunMs);
      blocks.push(blockMs);
      phaseRuns.push(phaseTimes);
    }
  }

  expect(fingerprints.size).toBe(1);
  const total = calls.run + calls.query;
  const medianMs = median(times);
  const report = {
    rows: ROWS,
    runs: RUNS,
    medianMs: round(medianMs),
    minMs: round(Math.min(...times)),
    calls: { ...calls, total },
    callMs,
    modelledMs: round(medianMs + total * callMs),
    phases: {
      decodeMs: round(median(phaseRuns.map((run) => run.decodeMs))),
      parseMs: round(median(phaseRuns.map((run) => run.parseMs))),
      planMs: round(median(phaseRuns.map((run) => run.planMs))),
    },
    maxBlockMs: round(median(blocks)),
    dryRunMedianMs: round(median(dryRuns)),
    fingerprint: [...fingerprints][0],
    node: process.version,
    cpu: cpus()[0]?.model ?? 'unknown',
  };
  console.log(`CSV_IMPORT_PERF ${JSON.stringify(report)}`);
});
