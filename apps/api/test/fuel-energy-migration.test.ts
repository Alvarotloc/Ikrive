import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MIGRATIONS_FOLDER } from '@ikrive/db';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { describe, expect, it } from 'vitest';
import { createDb, type Db, runMigrations } from '../src/db/client';
import * as schema from '../src/db/schema';

/** The migrations of the previous version: the journal up to `0018`. */
function previousMigrations(): string {
  const folder = mkdtempSync(join(tmpdir(), 'ikrive-migrations-'));
  cpSync(MIGRATIONS_FOLDER, folder, { recursive: true });
  const path = join(folder, 'meta', '_journal.json');
  const journal = JSON.parse(readFileSync(path, 'utf8')) as { entries: { idx: number }[] };
  journal.entries = journal.entries.filter(({ idx }) => idx <= 18);
  writeFileSync(path, JSON.stringify(journal));
  return folder;
}

const rowsOf = (db: Db, table: 'vehicles' | 'fuel_logs') =>
  db.$client.prepare(`SELECT * FROM ${table} ORDER BY id`).all() as Record<string, unknown>[];

describe('energy of the stored fuel logs', () => {
  it('labels the logs of electric vehicles and keeps the rest as fuel', () => {
    const db = createDb(':memory:');
    migrate(db, { migrationsFolder: previousMigrations() });
    db.insert(schema.user).values({ id: 'ada', name: 'Ada', email: 'ada@example.com' }).run();
    // By hand: the schema of this version already has the new column.
    const addLog = db.$client.prepare(
      `INSERT INTO fuel_logs (id, vehicle_id, date, odometer, quantity, total_price, price_per_unit,
        full_tank, missed_previous, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const fuelType of ['electric', 'gasoline', 'plugin_hybrid'] as const) {
      db.insert(schema.vehicles)
        .values({ id: fuelType, ownerId: 'ada', make: 'Seat', model: 'León', fuelType })
        .run();
      addLog.run(`${fuelType}-1`, fuelType, '2025-01-10', 1_000, 40.5, 60.75, 1.5, 1, 0, 1_000, 2_000);
      addLog.run(`${fuelType}-2`, fuelType, '2025-02-10', 1_500, 12.345, 3.7, 0.3, 0, 1, 3_000, 4_000);
    }
    const before = { vehicles: rowsOf(db, 'vehicles'), fuelLogs: rowsOf(db, 'fuel_logs') };
    expect(before.fuelLogs).toHaveLength(6);
    expect(before.fuelLogs[0]).not.toHaveProperty('energy');

    runMigrations(db);

    expect(rowsOf(db, 'vehicles')).toEqual(before.vehicles);
    expect(rowsOf(db, 'fuel_logs')).toEqual(
      before.fuelLogs.map((log) => ({
        ...log,
        energy: log.vehicle_id === 'electric' ? 'electricity' : 'fuel',
      })),
    );
  });
});
