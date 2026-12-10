import { describe, expect, it } from 'vitest';
import { createLocalDataSource, openLocalDatabase } from '@/lib/data-source/local';
import { equivalenceDataset, fuelioRefuels } from './csv-import-dataset';
import { fakeImages } from './fake-images';
import { createMemoryFileStore } from './memory-file-store';
import { createMemorySqlite } from './memory-sqlite';

async function emptyVehicle() {
  const db = await openLocalDatabase(createMemorySqlite());
  const local = createLocalDataSource(db, { files: createMemoryFileStore(), images: fakeImages() });
  return { local, vehicleId: (await local.vehicles.create({ make: 'Seat', model: 'Ibiza' })).id };
}
const csvFile = (content: string) => new File([content], 'import.csv', { type: 'text/csv' });

describe('CSV import datasets', () => {
  it('generates refuels with a duplicate, an error and a conflict every 100 rows', async () => {
    expect(fuelioRefuels(300)).toBe(fuelioRefuels(300));
    const { local, vehicleId } = await emptyVehicle();

    const summary = await local.csvImport.import(vehicleId, csvFile(fuelioRefuels(300)), { dryRun: true });

    expect(summary).toMatchObject({ format: 'fuelio', created: { fuel: 291 }, duplicates: 3 });
    expect(summary.errors).toHaveLength(3);
    expect(summary.rejected).toHaveLength(3);
    expect(summary.rejected.every((row) => row.reason === 'odometer_conflict')).toBe(true);
  });

  it('builds the equivalence dataset with every kind of result', async () => {
    const dataset = equivalenceDataset();
    expect(equivalenceDataset().fuelio).toBe(dataset.fuelio);
    const { local, vehicleId } = await emptyVehicle();
    await dataset.seed(local, vehicleId);

    const fuelio = await local.csvImport.import(vehicleId, csvFile(dataset.fuelio));
    const odometer = await local.csvImport.import(vehicleId, csvFile(dataset.odometer));

    expect(fuelio.created).toMatchObject({ fuel: expect.any(Number), maintenance: expect.any(Number) });
    for (const summary of [fuelio, odometer]) {
      expect(summary.duplicates).toBeGreaterThan(0);
      expect(new Set(summary.rejected.map((row) => row.reason))).toEqual(
        new Set(['future_date', 'odometer_conflict']),
      );
    }
    expect(fuelio.created.expense).toBeGreaterThan(0);
    expect(fuelio.errors.length).toBeGreaterThan(0);
    expect(fuelio.skipped).toHaveLength(2);
    expect(odometer.created.odometer).toBeGreaterThan(0);
  });
});
