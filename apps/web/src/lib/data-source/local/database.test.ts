import { MIGRATIONS_FOLDER } from '@ikrive/db';
import { account, user, userSettings, vehicles } from '@ikrive/db/schema';
import { DEFAULT_USER_SETTINGS } from '@ikrive/shared';
import Database from 'better-sqlite3';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { type AsyncRemoteCallback, drizzle as drizzleProxy } from 'drizzle-orm/sqlite-proxy';
import { describe, expect, it } from 'vitest';
import { createMemorySqlite } from '@/test/memory-sqlite';
import { type LocalDb, openLocalDatabase } from './database';
import { BUNDLED_MIGRATIONS, migrateLocal } from './migrations';

const SCHEMA_QUERY =
  "SELECT type, name, tbl_name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY name";

/** `sqlite_master` of a database migrated by the API's migrator (better-sqlite3, from the SQL files). */
function apiSchema(): unknown[][] {
  const sqlite = new Database(':memory:');
  migrate(drizzle({ client: sqlite }), { migrationsFolder: MIGRATIONS_FOLDER });
  return sqlite.prepare(SCHEMA_QUERY).raw().all() as unknown[][];
}

const localSchema = (db: LocalDb) => db.values(sql.raw(SCHEMA_QUERY));

/** Counts the `run` calls that reach the engine, to tell whether reopening applies anything. */
function countingCallback(callback: AsyncRemoteCallback) {
  const statements: string[] = [];
  const counted: AsyncRemoteCallback = (query, params, method) => {
    statements.push(query);
    return callback(query, params, method);
  };
  return { counted, statements };
}

describe('openLocalDatabase', () => {
  it('creates the same schema as the API migrator', async () => {
    const db = await openLocalDatabase(createMemorySqlite());

    expect(await localSchema(db)).toEqual(apiSchema());
  });

  it('applies only pending migrations on reopen', async () => {
    const callback = createMemorySqlite();
    // The first migrations only, as an older app version would have left the database.
    await migrateLocal(drizzleProxy(callback), BUNDLED_MIGRATIONS.slice(0, 5));
    const { counted, statements } = countingCallback(callback);

    const db = await openLocalDatabase(counted);
    const applied = await db.values<[string, number]>(
      sql`SELECT hash, created_at FROM __drizzle_migrations ORDER BY created_at`,
    );

    expect(applied).toHaveLength(BUNDLED_MIGRATIONS.length);
    expect(applied.map(([, createdAt]) => Number(createdAt))).toEqual(
      BUNDLED_MIGRATIONS.map((migration) => migration.when),
    );
    const created = (table: string) =>
      statements.some((statement) => statement.includes(`CREATE TABLE \`${table}\``));
    expect(created('vehicles')).toBe(false);
    expect(created('maintenance_schedules')).toBe(false);
    expect(created('notifications')).toBe(true);
    expect(created('expenses')).toBe(true);
    expect(created('vehicle_documents')).toBe(true);

    // A third open has nothing left to apply and keeps one row per migration.
    const again = await openLocalDatabase(callback);
    expect(await again.values(sql`SELECT id FROM __drizzle_migrations`)).toHaveLength(
      BUNDLED_MIGRATIONS.length,
    );
    expect(await localSchema(again)).toEqual(apiSchema());
  });

  it('migrates a local database with repeated accounts', async () => {
    const callback = createMemorySqlite();
    const until = BUNDLED_MIGRATIONS.findIndex(({ tag }) => tag.startsWith('0014_')) + 1;
    const previous = await openLocalDatabase(callback, BUNDLED_MIGRATIONS.slice(0, until));
    await previous.insert(user).values({ id: 'other', name: 'Other', email: 'other@example.com' });
    const add = (id: string, providerId: string, accountId: string, userId: string) =>
      previous.insert(account).values({ id, providerId, accountId, userId, password: `hash-${id}` });
    await add('same-2', 'oidc', 'same', 'local');
    await add('same-1', 'oidc', 'same', 'local');
    await add('shared-1', 'oidc', 'shared', 'local');
    await add('shared-2', 'oidc', 'shared', 'other');
    await add('foreign', 'credential', 'other', 'local');
    await add('own', 'credential', 'other', 'other');
    await add('single', 'oidc', 'single', 'local');
    await previous.insert(vehicles).values({ ownerId: 'local', make: 'Seat', model: 'Ibiza' });
    const localData = async (db: LocalDb) => ({
      users: await db.select().from(user),
      settings: await db.select().from(userSettings),
      vehicles: await db.select().from(vehicles),
    });
    const before = await localData(previous);

    const db = await openLocalDatabase(callback);

    expect(
      await db.values(sql`SELECT id, account_id, user_id, password FROM account ORDER BY rowid`),
    ).toEqual([
      ['same-2', 'same', 'local', 'hash-same-2'],
      ['foreign', 'foreign', 'local', 'hash-foreign'],
      ['own', 'other', 'other', 'hash-own'],
      ['single', 'single', 'local', 'hash-single'],
    ]);
    expect(await localSchema(db)).toEqual(apiSchema());
    expect(
      await db.values(sql`SELECT name FROM sqlite_master WHERE name = 'account_provider_account_unique'`),
    ).toHaveLength(1);
    expect(await localData(db)).toEqual(before);
  });

  it('migrates the energy of local fuel logs', async () => {
    const callback = createMemorySqlite();
    const until = BUNDLED_MIGRATIONS.findIndex(({ tag }) => tag.startsWith('0018_')) + 1;
    const previous = await openLocalDatabase(callback, BUNDLED_MIGRATIONS.slice(0, until));
    for (const fuelType of ['electric', 'gasoline', 'plugin_hybrid'] as const) {
      await previous
        .insert(vehicles)
        .values({ id: fuelType, ownerId: 'local', make: 'Seat', model: 'León', fuelType });
      // By hand: the schema of this version already has the new column.
      await previous.run(sql`INSERT INTO fuel_logs (id, vehicle_id, date, odometer, quantity, total_price,
        price_per_unit, full_tank, missed_previous, created_at, updated_at) VALUES
        (${`${fuelType}-1`}, ${fuelType}, '2025-01-10', 1000, 40.5, 60.75, 1.5, 1, 0, 1000, 2000),
        (${`${fuelType}-2`}, ${fuelType}, '2025-02-10', 1500, 12.345, 3.7, 0.3, 0, 1, 3000, 4000)`);
    }
    const columns = sql.raw(
      'id, vehicle_id, date, odometer, odometer_reading_id, quantity, total_price, price_per_unit, full_tank, missed_previous, created_at, updated_at',
    );
    const stored = async (db: LocalDb) => ({
      vehicles: await db.select().from(vehicles).orderBy(vehicles.id),
      fuelLogs: await db.values(sql`SELECT ${columns} FROM fuel_logs ORDER BY id`),
    });
    const before = await stored(previous);
    expect(before.fuelLogs).toHaveLength(6);

    const db = await openLocalDatabase(callback);

    expect(await stored(db)).toEqual(before);
    expect(await db.values(sql`SELECT id, energy FROM fuel_logs ORDER BY id`)).toEqual([
      ['electric-1', 'electricity'],
      ['electric-2', 'electricity'],
      ['gasoline-1', 'fuel'],
      ['gasoline-2', 'fuel'],
      ['plugin_hybrid-1', 'fuel'],
      ['plugin_hybrid-2', 'fuel'],
    ]);
    expect(await localSchema(db)).toEqual(apiSchema());
  });

  it('records the same migration hashes as the API migrator', async () => {
    const db = await openLocalDatabase(createMemorySqlite());
    const sqlite = new Database(':memory:');
    migrate(drizzle({ client: sqlite }), { migrationsFolder: MIGRATIONS_FOLDER });

    expect(
      await db.values(sql`SELECT hash, created_at FROM __drizzle_migrations ORDER BY created_at`),
    ).toEqual(
      sqlite.prepare('SELECT hash, created_at FROM __drizzle_migrations ORDER BY created_at').raw().all(),
    );
  });

  it('seeds the local user and default settings once', async () => {
    const callback = createMemorySqlite();
    await openLocalDatabase(callback);
    const db = await openLocalDatabase(callback);

    const users = await db.select().from(user);
    const settings = await db.select().from(userSettings);

    expect(users).toHaveLength(1);
    expect(users[0]).toMatchObject({
      id: 'local',
      name: 'Local',
      email: 'local@ikrive.invalid',
      role: 'user',
    });
    expect(settings).toEqual([{ userId: 'local', ...DEFAULT_USER_SETTINGS }]);
  });
});
