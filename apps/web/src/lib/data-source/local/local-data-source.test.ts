import {
  attachments,
  expenses,
  fuelLogs,
  maintenanceRecords,
  maintenanceSchedules,
  odometerReadings,
  vehicleDocuments,
} from '@ikrive/db/schema';
import {
  addDays,
  clientConfigSchema,
  computeVehicleStats,
  DEFAULT_USER_SETTINGS,
  expenseSchema,
  type FuelEnergy,
  type FuelType,
  fuelLogSchema,
  maintenanceRecordSchema,
  maintenanceScheduleSchema,
  maintenanceSpendingSchema,
  meSchema,
  odometerReadingSchema,
  type Problem,
  todayIn,
  userSettingsSchema,
  vehicleDocumentSchema,
  vehicleSchema,
  vehicleStatsSchema,
} from '@ikrive/shared';
import { eq } from 'drizzle-orm';
import type { AsyncRemoteCallback } from 'drizzle-orm/sqlite-proxy';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api-client';
import { fakeImages } from '@/test/fake-images';
import { createMemoryFileStore, type MemoryFileStore } from '@/test/memory-file-store';
import { createMemorySqlite } from '@/test/memory-sqlite';
import type { DataSource } from '../types';
import {
  createLocalDataSource,
  LOCAL_CLIENT_CONFIG,
  LOCAL_ME,
  type LocalDb,
  openLocalDatabase,
} from './index';

let db: LocalDb;
let local: DataSource;
/** Every statement that reached the engine, to check that a rejected operation wrote nothing. */
let statements: string[];
/** The local file store, to check that a rejected operation wrote no file. */
let store: MemoryFileStore;

beforeEach(async () => {
  const memory = createMemorySqlite();
  statements = [];
  const recording: AsyncRemoteCallback = (sql, params, method) => {
    statements.push(sql);
    return memory(sql, params, method);
  };
  db = await openLocalDatabase(recording);
  statements = [];
  store = createMemoryFileStore();
  local = createLocalDataSource(db, { files: store, images: fakeImages() });
});

/** The problem an operation rejected with (fails the test if it resolved or threw something else). */
async function problemOf(operation: Promise<unknown>): Promise<Problem> {
  const error = await operation.then(
    () => null,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(ApiError);
  return (error as ApiError).problem;
}

const writes = () => statements.filter((sql) => /^\s*(insert|update|delete|begin)/i.test(sql));

const createVehicle = (input: Partial<Parameters<DataSource['vehicles']['create']>[0]> = {}) =>
  local.vehicles.create({ make: 'Seat', model: 'Ibiza', ...input });

describe('local DataSource', () => {
  it('reads and updates the settings', async () => {
    expect(userSettingsSchema.parse(await local.settings.get())).toEqual(DEFAULT_USER_SETTINGS);

    const updated = await local.settings.update({ currency: 'usd', reminderHour: 20 });

    expect(updated).toEqual({ ...DEFAULT_USER_SETTINGS, currency: 'USD', reminderHour: 20 });
    expect(await local.settings.get()).toEqual(updated);
    // An empty update changes nothing.
    expect(await local.settings.update({})).toEqual(updated);
  });

  it('rejects invalid input with a validation problem and writes nothing', async () => {
    const vehicle = await createVehicle();
    statements = [];

    const problem = await problemOf(local.vehicles.create({ make: '', model: 'Ibiza', year: 1500 }));
    expect(problem).toMatchObject({ type: 'about:blank', status: 400, title: 'Validation failed' });
    expect(problem.errors?.map((error) => error.path).sort()).toEqual(['make', 'year']);
    expect(problem.errors?.every((error) => error.message.length > 0)).toBe(true);

    const fuel = await problemOf(
      local.fuelLogs.create(vehicle.id, { date: '2024-01-01', odometer: 1000, quantity: 40 }),
    );
    expect(fuel).toMatchObject({ status: 400, errors: [{ path: 'totalPrice' }] });

    expect(await problemOf(local.settings.update({ reminderHour: 30 }))).toMatchObject({ status: 400 });
    expect(writes()).toEqual([]);
  });

  it('creates a vehicle with its initial reading and lists it by status', async () => {
    const today = todayIn(DEFAULT_USER_SETTINGS.timezone);

    const vehicle = vehicleSchema.parse(await createVehicle({ plate: '1234abc', currentOdometer: 12000 }));
    const other = await createVehicle({ make: 'Renault', model: 'Clio' });
    await local.vehicles.update(other.id, { soldAt: '2024-05-01' });

    expect(vehicle).toMatchObject({
      make: 'Seat',
      plate: '1234ABC',
      status: 'active',
      photoUrl: null,
      archivedAt: null,
      odometer: { value: 12000, date: today },
    });
    const readings = await local.odometer.list(vehicle.id);
    expect(readings.map((reading) => odometerReadingSchema.parse(reading))).toMatchObject([
      { value: 12000, date: today, source: 'manual' },
    ]);
    expect((await local.vehicles.list('active')).map((v) => v.id)).toEqual([vehicle.id]);
    expect((await local.vehicles.list('sold')).map((v) => v.id)).toEqual([other.id]);
    expect((await local.vehicles.list('all')).map((v) => v.id).sort()).toEqual([vehicle.id, other.id].sort());
    expect(await local.vehicles.get(vehicle.id)).toEqual(vehicle);
  });

  it('archives and deletes a vehicle cascading its data', async () => {
    const vehicle = await createVehicle();
    await local.odometer.add(vehicle.id, { date: '2024-01-01', value: 1000 });

    const archived = vehicleSchema.parse(await local.vehicles.update(vehicle.id, { archived: true }));
    expect(archived.status).toBe('archived');
    expect(archived.archivedAt).not.toBeNull();
    expect((await local.vehicles.list('archived')).map((v) => v.id)).toEqual([vehicle.id]);
    expect(await local.vehicles.list('active')).toEqual([]);

    const schedule = await local.schedules.create(vehicle.id, {
      title: 'Aceite',
      category: 'oil_change',
      intervalMonths: 12,
    });
    await local.fuelLogs.create(vehicle.id, {
      date: '2024-02-01',
      odometer: 1500,
      quantity: 40,
      totalPrice: 60,
    });
    await local.maintenance.create(vehicle.id, {
      date: '2024-03-01',
      odometer: 2000,
      category: 'oil_change',
      title: 'Cambio de aceite',
      scheduleId: schedule.id,
    });
    await local.expenses.create(vehicle.id, { date: '2024-04-01', category: 'insurance', cost: 300 });
    const document = await local.documents.create(vehicle.id, { type: 'insurance', title: 'Póliza' });
    const pdf = new File([new TextEncoder().encode('%PDF-1.7\npoliza')], 'poliza.pdf');
    await local.documentAttachments.upload(vehicle.id, document.id, pdf);
    expect(store.keys()).toHaveLength(1);

    await local.vehicles.remove(vehicle.id);

    expect(await problemOf(local.vehicles.get(vehicle.id))).toMatchObject({ status: 404 });
    expect(await db.select().from(odometerReadings)).toEqual([]);
    expect(await db.select().from(fuelLogs)).toEqual([]);
    expect(await db.select().from(maintenanceRecords)).toEqual([]);
    expect(await db.select().from(maintenanceSchedules)).toEqual([]);
    expect(await db.select().from(expenses)).toEqual([]);
    expect(await db.select().from(vehicleDocuments)).toEqual([]);
    expect(await db.select().from(attachments)).toEqual([]);
    expect(store.keys()).toEqual([]);
  });

  it('rejects unknown ids with 404', async () => {
    const vehicle = await createVehicle();
    const notFound = { type: 'about:blank', title: 'Not Found', status: 404 };

    expect(await problemOf(local.vehicles.get('nope'))).toEqual({ ...notFound, detail: 'Vehicle not found' });
    expect(await problemOf(local.vehicles.update('nope', { make: 'X' }))).toMatchObject(notFound);
    expect(await problemOf(local.vehicles.remove('nope'))).toMatchObject(notFound);
    expect(await problemOf(local.odometer.list('nope'))).toMatchObject(notFound);
    expect(await problemOf(local.odometer.remove(vehicle.id, 'nope'))).toEqual({
      ...notFound,
      detail: 'Reading not found',
    });
    expect(await problemOf(local.fuelLogs.update(vehicle.id, 'nope', { quantity: 1 }))).toEqual({
      ...notFound,
      detail: 'Fuel log not found',
    });
    expect(await problemOf(local.fuelLogs.remove(vehicle.id, 'nope'))).toMatchObject(notFound);
    expect(await problemOf(local.maintenance.update(vehicle.id, 'nope', { title: 'X' }))).toEqual({
      ...notFound,
      detail: 'Maintenance record not found',
    });
    expect(await problemOf(local.maintenance.spending('nope'))).toMatchObject(notFound);
    expect(await problemOf(local.schedules.remove(vehicle.id, 'nope'))).toEqual({
      ...notFound,
      detail: 'Maintenance schedule not found',
    });
    expect(await problemOf(local.stats.get('nope'))).toMatchObject(notFound);
  });

  it('rejects a future or conflicting reading and keeps readings of other records', async () => {
    const vehicle = await createVehicle();
    await local.odometer.add(vehicle.id, { date: '2024-01-10', value: 1000 });
    statements = [];

    expect(await problemOf(local.odometer.add(vehicle.id, { date: '2999-01-01', value: 2000 }))).toEqual({
      type: 'about:blank',
      title: 'Bad Request',
      status: 400,
      detail: 'The reading date cannot be in the future',
    });
    expect(await problemOf(local.odometer.add(vehicle.id, { date: '2024-02-10', value: 900 }))).toMatchObject(
      {
        status: 409,
        title: 'Conflict',
      },
    );
    expect(writes()).toEqual([]);

    await local.fuelLogs.create(vehicle.id, {
      date: '2024-03-01',
      odometer: 1500,
      quantity: 40,
      totalPrice: 60,
    });
    const fuelReading = (await local.odometer.list(vehicle.id)).find((reading) => reading.source === 'fuel');
    expect(fuelReading).toBeDefined();
    expect(await problemOf(local.odometer.remove(vehicle.id, fuelReading?.id ?? ''))).toMatchObject({
      status: 409,
      detail: 'This reading belongs to another record; edit or delete that record instead',
    });

    const manual = (await local.odometer.list(vehicle.id)).find((reading) => reading.source === 'manual');
    await local.odometer.remove(vehicle.id, manual?.id ?? '');
    expect((await local.odometer.list(vehicle.id)).map((reading) => reading.source)).toEqual(['fuel']);
  });

  it('keeps the fuel reading in sync on create, edit and delete', async () => {
    const vehicle = await createVehicle();

    const log = fuelLogSchema.parse(
      await local.fuelLogs.create(vehicle.id, {
        date: '2024-03-01',
        odometer: 1500,
        quantity: 40,
        totalPrice: 60,
      }),
    );
    expect(log).toMatchObject({ fullTank: true, missedPrevious: false, pricePerUnit: 1.5 });
    expect(await local.odometer.list(vehicle.id)).toMatchObject([
      { date: '2024-03-01', value: 1500, source: 'fuel' },
    ]);

    await local.fuelLogs.update(vehicle.id, log.id, { date: '2024-03-02', odometer: 1600 });
    expect(await local.odometer.list(vehicle.id)).toMatchObject([
      { date: '2024-03-02', value: 1600, source: 'fuel' },
    ]);
    expect((await local.vehicles.get(vehicle.id)).odometer).toEqual({ date: '2024-03-02', value: 1600 });

    await local.fuelLogs.remove(vehicle.id, log.id);
    expect(await local.fuelLogs.list(vehicle.id)).toEqual([]);
    expect(await local.odometer.list(vehicle.id)).toEqual([]);
  });

  it('recomputes fuel prices on edit', async () => {
    const vehicle = await createVehicle();
    const log = await local.fuelLogs.create(vehicle.id, {
      date: '2024-03-01',
      odometer: 1500,
      quantity: 40,
      totalPrice: 60,
    });

    const byQuantity = await local.fuelLogs.update(vehicle.id, log.id, { quantity: 50 });
    expect(byQuantity).toMatchObject({ quantity: 50, totalPrice: 60, pricePerUnit: 1.2 });

    const byUnitPrice = await local.fuelLogs.update(vehicle.id, log.id, { pricePerUnit: 2 });
    expect(byUnitPrice).toMatchObject({ quantity: 50, totalPrice: 100, pricePerUnit: 2 });
    expect((await local.fuelLogs.list(vehicle.id)).map((item) => fuelLogSchema.parse(item))).toEqual([
      byUnitPrice,
    ]);
  });

  it('rejects a computed fuel price over the money limit', async () => {
    const vehicle = await createVehicle();
    const log = await local.fuelLogs.create(vehicle.id, {
      date: '2024-03-01',
      odometer: 1500,
      quantity: 10_000,
      totalPrice: 1_000_000_000,
    });
    statements = [];

    expect(
      await problemOf(
        local.fuelLogs.create(vehicle.id, {
          date: '2024-03-02',
          odometer: 1600,
          quantity: 10_000,
          pricePerUnit: 100_000.001,
        }),
      ),
    ).toMatchObject({ status: 400, title: 'Validation failed', errors: [{ path: 'pricePerUnit' }] });
    expect(await problemOf(local.fuelLogs.update(vehicle.id, log.id, { quantity: 0.5 }))).toMatchObject({
      status: 400,
      title: 'Validation failed',
      errors: [{ path: 'quantity' }],
    });
    expect(writes()).toEqual([]);
    expect(await local.fuelLogs.list(vehicle.id)).toEqual([log]);
  });

  it('rejects a computed fuel price that rounds to 0', async () => {
    const vehicle = await createVehicle();
    const log = await local.fuelLogs.create(vehicle.id, {
      date: '2024-03-01',
      odometer: 1500,
      quantity: 1,
      totalPrice: 0.01,
    });
    statements = [];

    expect(
      await problemOf(
        local.fuelLogs.create(vehicle.id, {
          date: '2024-03-02',
          odometer: 1600,
          quantity: 10_000,
          totalPrice: 0.01,
        }),
      ),
    ).toMatchObject({ status: 400, title: 'Validation failed', errors: [{ path: 'totalPrice' }] });
    expect(await problemOf(local.fuelLogs.update(vehicle.id, log.id, { quantity: 10_000 }))).toMatchObject({
      status: 400,
      title: 'Validation failed',
      errors: [{ path: 'quantity' }],
    });
    expect(writes()).toEqual([]);
    expect(await local.fuelLogs.list(vehicle.id)).toEqual([log]);
  });

  it('applies the energy rules of the API to fuel logs', async () => {
    const refuel = { date: '2024-03-01', odometer: 1500, quantity: 40, totalPrice: 60 };
    const charge = {
      date: '2024-03-02',
      odometer: 1600,
      energy: 'electricity',
      quantity: 12.5,
      totalPrice: 2.5,
    } as const;
    const hybrid = await createVehicle({ fuelType: 'plugin_hybrid' });

    const fuel = fuelLogSchema.parse(await local.fuelLogs.create(hybrid.id, { ...refuel, energy: 'fuel' }));
    const charged = fuelLogSchema.parse(await local.fuelLogs.create(hybrid.id, charge));

    expect(fuel).toMatchObject({ energy: 'fuel', quantity: 40 });
    expect(charged).toMatchObject({ energy: 'electricity', quantity: 12.5, pricePerUnit: 0.2 });
    expect(await local.fuelLogs.list(hybrid.id)).toEqual([charged, fuel]);

    // Kept on a partial edit; changed alone, the quantity and the prices stay.
    const partial = await local.fuelLogs.update(hybrid.id, charged.id, { quantity: 10 });
    expect(partial).toMatchObject({ energy: 'electricity', quantity: 10, totalPrice: 2.5 });
    const changed = await local.fuelLogs.update(hybrid.id, charged.id, { energy: 'fuel' });
    expect(changed).toEqual({ ...partial, energy: 'fuel', updatedAt: expect.any(String) });

    // Missing: the default one of the vehicle.
    for (const [fuelType, energy, other] of [
      ['plugin_hybrid', 'fuel', null],
      ['gasoline', 'fuel', 'electricity'],
      ['electric', 'electricity', 'fuel'],
    ] as const) {
      const vehicle = await createVehicle({ fuelType });
      const log = await local.fuelLogs.create(vehicle.id, refuel);
      expect(log, fuelType).toMatchObject({ energy, quantity: 40, totalPrice: 60 });
      if (other === null) continue;

      statements = [];
      const message = `A vehicle of type ${fuelType} does not admit the energy ${other}`;
      for (const rejected of [
        local.fuelLogs.create(vehicle.id, { ...charge, energy: other }),
        local.fuelLogs.create(vehicle.id, { ...charge, energy: other, date: '2999-01-01' }),
        local.fuelLogs.update(vehicle.id, log.id, { energy: other, quantity: 30 }),
      ]) {
        const problem = await problemOf(rejected);
        expect(problem).toMatchObject({ status: 400, title: 'Validation failed' });
        expect(problem.errors).toEqual([{ path: 'energy', message }]);
      }
      expect(writes()).toEqual([]);
      expect(await local.fuelLogs.list(vehicle.id)).toEqual([log]);
    }
  });

  it('applies the fuel type change rules of the API', async () => {
    const setup = async (fuelType: FuelType, energies: readonly FuelEnergy[]) => {
      const vehicle = await createVehicle({ fuelType });
      for (const [index, energy] of energies.entries()) {
        await local.fuelLogs.create(vehicle.id, {
          date: `2024-03-0${index + 1}`,
          odometer: 1500 + index,
          energy,
          quantity: 40.5,
          totalPrice: 60,
          pricePerUnit: 1.499,
        });
      }
      return { vehicle, before: await local.fuelLogs.list(vehicle.id) };
    };

    for (const [from, to, energies] of [
      ['gasoline', 'diesel', ['fuel', 'fuel']],
      ['electric', 'plugin_hybrid', ['electricity', 'electricity']],
      ['gasoline', 'plugin_hybrid', ['fuel']],
      ['plugin_hybrid', 'gasoline', ['fuel', 'fuel']],
      ['plugin_hybrid', 'electric', ['electricity']],
      ['plugin_hybrid', 'electric', []],
    ] as const) {
      const { vehicle, before } = await setup(from, energies);
      expect((await local.vehicles.update(vehicle.id, { fuelType: to })).fuelType).toBe(to);
      expect(await local.fuelLogs.list(vehicle.id), `${from} to ${to}`).toEqual(before);
    }

    // Between types with one energy every log takes the new one, in the transaction of the change.
    const { vehicle: relabelled, before: logs } = await setup('gasoline', ['fuel', 'fuel']);
    for (const [to, energy] of [
      ['electric', 'electricity'],
      ['gasoline', 'fuel'],
    ] as const) {
      statements = [];
      expect((await local.vehicles.update(relabelled.id, { fuelType: to })).fuelType).toBe(to);
      expect(writes().map((statement) => statement.split(' ').slice(0, 2).join(' '))).toEqual([
        expect.stringMatching(/^begin/i),
        'update "fuel_logs"',
        'update "vehicles"',
      ]);
      expect(await local.fuelLogs.list(relabelled.id)).toEqual(
        logs.map((log) => ({ ...log, energy, updatedAt: expect.any(String) })),
      );
    }

    for (const [to, other, energies] of [
      ['gasoline', 'electricity', ['fuel', 'electricity']],
      ['gasoline', 'electricity', ['electricity']],
      ['electric', 'fuel', ['fuel', 'electricity']],
    ] as const) {
      const { vehicle, before } = await setup('plugin_hybrid', energies);
      const stored = await local.vehicles.get(vehicle.id);
      statements = [];
      const problem = await problemOf(local.vehicles.update(vehicle.id, { fuelType: to, model: 'Otro' }));
      expect(problem).toMatchObject({ status: 400, title: 'Validation failed' });
      expect(problem.errors).toEqual([
        {
          path: 'fuelType',
          message: `The vehicle has fuel logs with the energy ${other}, which the type ${to} does not admit`,
        },
      ]);
      expect(writes()).toEqual([]);
      expect(await local.vehicles.get(vehicle.id)).toEqual(stored);
      expect(await local.fuelLogs.list(vehicle.id)).toEqual(before);
    }
  });

  it('keeps the maintenance reading and the schedule last done in sync', async () => {
    const vehicle = await createVehicle({ purchaseDate: '2020-01-01', purchaseOdometer: 0 });
    const schedule = await local.schedules.create(vehicle.id, {
      title: 'Aceite',
      category: 'oil_change',
      intervalDistance: 15000,
    });

    const record = maintenanceRecordSchema.parse(
      await local.maintenance.create(vehicle.id, {
        date: '2024-03-01',
        odometer: 30000,
        category: 'oil_change',
        title: 'Cambio de aceite',
        cost: 80,
        scheduleId: schedule.id,
      }),
    );
    expect(await local.odometer.list(vehicle.id)).toMatchObject([
      { date: '2024-03-01', value: 30000, source: 'maintenance' },
    ]);
    expect((await local.schedules.list(vehicle.id))[0]).toMatchObject({
      lastDoneDate: '2024-03-01',
      lastDoneOdometer: 30000,
      nextDueOdometer: 45000,
    });

    await local.maintenance.update(vehicle.id, record.id, { odometer: 31000, date: '2024-03-05' });
    expect(await local.odometer.list(vehicle.id)).toMatchObject([{ date: '2024-03-05', value: 31000 }]);
    expect((await local.schedules.list(vehicle.id))[0]).toMatchObject({
      lastDoneDate: '2024-03-05',
      lastDoneOdometer: 31000,
    });

    // Clearing the odometer removes its reading.
    await local.maintenance.update(vehicle.id, record.id, { odometer: null });
    expect(await local.odometer.list(vehicle.id)).toEqual([]);

    await local.maintenance.update(vehicle.id, record.id, { odometer: 32000 });
    expect(await local.odometer.list(vehicle.id)).toMatchObject([{ value: 32000, source: 'maintenance' }]);

    await local.maintenance.remove(vehicle.id, record.id);
    expect(await local.maintenance.list(vehicle.id)).toEqual([]);
    expect(await local.odometer.list(vehicle.id)).toEqual([]);
  });

  it('rejects a schedule of another vehicle without writing', async () => {
    const vehicle = await createVehicle();
    const other = await createVehicle({ make: 'Renault', model: 'Clio' });
    const schedule = await local.schedules.create(other.id, {
      title: 'Aceite',
      category: 'oil_change',
      intervalMonths: 12,
    });
    statements = [];

    const problem = await problemOf(
      local.maintenance.create(vehicle.id, {
        date: '2024-03-01',
        odometer: 1000,
        category: 'oil_change',
        title: 'Cambio de aceite',
        scheduleId: schedule.id,
      }),
    );

    expect(problem).toEqual({
      type: 'about:blank',
      title: 'Bad Request',
      status: 400,
      detail: 'Maintenance schedule not found for this vehicle',
    });
    expect(writes()).toEqual([]);
    expect(await local.maintenance.list(vehicle.id)).toEqual([]);
    expect(await local.odometer.list(vehicle.id)).toEqual([]);
  });

  it('rounds the maintenance spending', async () => {
    const vehicle = await createVehicle();
    expect(await local.maintenance.spending(vehicle.id)).toEqual({ total: 0 });

    for (const cost of [10.1, 20.2, null]) {
      await local.maintenance.create(vehicle.id, {
        date: '2024-01-01',
        category: 'other',
        title: 'Algo',
        cost,
      });
    }

    expect(maintenanceSpendingSchema.parse(await local.maintenance.spending(vehicle.id))).toEqual({
      total: 30.3,
    });
  });

  it('creates schedules with defaults and requires an interval on edit', async () => {
    const vehicle = await createVehicle({ currentOdometer: 5000 });
    const today = todayIn(DEFAULT_USER_SETTINGS.timezone);

    const schedule = maintenanceScheduleSchema.parse(
      await local.schedules.create(vehicle.id, { title: 'ITV', category: 'inspection', intervalMonths: 24 }),
    );

    expect(schedule).toMatchObject({
      warnDays: 30,
      warnDistance: 1000,
      lastDoneDate: today,
      lastDoneOdometer: 5000,
      status: 'ok',
    });
    expect(
      await problemOf(local.schedules.update(vehicle.id, schedule.id, { intervalMonths: null })),
    ).toEqual({
      type: 'about:blank',
      title: 'Bad Request',
      status: 400,
      detail: 'A schedule needs an interval in months or distance',
    });
    expect(
      await problemOf(local.schedules.create(vehicle.id, { title: 'ITV', category: 'inspection' })),
    ).toMatchObject({ status: 400, title: 'Validation failed', errors: [{ path: 'intervalMonths' }] });

    const edited = await local.schedules.update(vehicle.id, schedule.id, {
      intervalMonths: null,
      intervalDistance: 20000,
    });
    expect(edited).toMatchObject({ intervalMonths: null, intervalDistance: 20000, nextDueOdometer: 25000 });

    await local.schedules.remove(vehicle.id, schedule.id);
    expect(await local.schedules.list(vehicle.id)).toEqual([]);
  });

  it('lists schedules due soon by the estimated date', async () => {
    const vehicle = await createVehicle();
    const today = todayIn(DEFAULT_USER_SETTINGS.timezone);
    // 6000 in 60 days = 100/day; 4000 left → estimated 40 days after the latest reading.
    await local.odometer.add(vehicle.id, { date: addDays(today, -70), value: 10_000 });
    await local.odometer.add(vehicle.id, { date: addDays(today, -10), value: 16_000 });
    await local.schedules.create(vehicle.id, {
      title: 'Neumáticos',
      category: 'tires',
      intervalDistance: 10_000,
      lastDoneOdometer: 10_000,
    });

    const [schedule] = await local.schedules.list(vehicle.id);
    expect(maintenanceScheduleSchema.parse(schedule)).toMatchObject({
      nextDueDate: addDays(today, 30),
      nextDueDateEstimated: true,
      nextDueOdometer: 20_000,
      status: 'due_soon',
      dueSoonByEstimate: true,
    });
  });

  it('creates, lists, edits and deletes expenses like the API', async () => {
    const vehicle = await createVehicle();

    const created = expenseSchema.parse(
      await local.expenses.create(vehicle.id, {
        date: '2024-05-10',
        category: 'insurance',
        title: '  Seguro anual ',
        description: '   ',
        cost: 420.5,
      }),
    );
    expect(created).toEqual({
      id: expect.any(String),
      vehicleId: vehicle.id,
      date: '2024-05-10',
      category: 'insurance',
      title: 'Seguro anual',
      description: null,
      cost: 420.5,
      recurrenceMonths: null,
      recurrenceEndDate: null,
      nextRecurrenceDate: null,
      createdAt: expect.any(String),
      updatedAt: expect.any(String),
    });

    // Same date: the most recently created first.
    const sameDay = await local.expenses.create(vehicle.id, {
      date: '2024-06-01',
      category: 'parking',
      cost: 3,
    });
    const older = await local.expenses.create(vehicle.id, {
      date: '2024-06-01',
      category: 'tolls',
      cost: 12,
    });
    await db
      .update(expenses)
      .set({ createdAt: new Date('2020-01-01T00:00:00Z') })
      .where(eq(expenses.id, older.id));
    const earlier = await local.expenses.create(vehicle.id, {
      date: '2024-01-15',
      category: 'tax',
      cost: 110,
    });
    const list = await local.expenses.list(vehicle.id);
    expect(list.map((expense) => expenseSchema.parse(expense).id)).toEqual([
      sameDay.id,
      older.id,
      created.id,
      earlier.id,
    ]);

    const updated = await local.expenses.update(vehicle.id, created.id, { cost: 450, title: '' });
    expect(updated).toEqual({ ...created, cost: 450, title: null, updatedAt: expect.any(String) });

    await local.expenses.remove(vehicle.id, created.id);
    expect((await local.expenses.list(vehicle.id)).map((expense) => expense.id)).toEqual([
      sameDay.id,
      older.id,
      earlier.id,
    ]);
  });

  it('rejects invalid, future and unknown expenses without writing', async () => {
    const vehicle = await createVehicle();
    const expense = await local.expenses.create(vehicle.id, {
      date: '2024-05-10',
      category: 'fines',
      cost: 200,
    });
    statements = [];

    expect(
      await problemOf(local.expenses.create(vehicle.id, { date: '2024-05-10', category: 'fines', cost: 0 })),
    ).toMatchObject({ status: 400, title: 'Validation failed', errors: [{ path: 'cost' }] });
    expect(
      await problemOf(
        local.expenses.create(vehicle.id, {
          date: '2024-05-10',
          category: 'tolls',
          title: 'x'.repeat(121),
          cost: 5,
        }),
      ),
    ).toMatchObject({ status: 400, errors: [{ path: 'title' }] });
    expect(await problemOf(local.expenses.update(vehicle.id, expense.id, { cost: -1 }))).toMatchObject({
      status: 400,
      title: 'Validation failed',
    });

    const future = {
      type: 'about:blank',
      title: 'Bad Request',
      status: 400,
      detail: 'The expense date cannot be in the future',
    };
    expect(
      await problemOf(local.expenses.create(vehicle.id, { date: '2999-01-01', category: 'tax', cost: 1 })),
    ).toEqual(future);
    expect(await problemOf(local.expenses.update(vehicle.id, expense.id, { date: '2999-01-01' }))).toEqual(
      future,
    );

    const vehicleNotFound = {
      type: 'about:blank',
      title: 'Not Found',
      status: 404,
      detail: 'Vehicle not found',
    };
    expect(await problemOf(local.expenses.list('nope'))).toEqual(vehicleNotFound);
    expect(
      await problemOf(local.expenses.create('nope', { date: '2024-05-10', category: 'tax', cost: 1 })),
    ).toEqual(vehicleNotFound);
    expect(await problemOf(local.expenses.update('nope', expense.id, { cost: 1 }))).toEqual(vehicleNotFound);
    expect(await problemOf(local.expenses.remove('nope', expense.id))).toEqual(vehicleNotFound);

    const other = await createVehicle({ make: 'Renault', model: 'Clio' });
    statements = [];
    const expenseNotFound = { ...vehicleNotFound, detail: 'Expense not found' };
    expect(await problemOf(local.expenses.update(other.id, expense.id, { cost: 1 }))).toEqual(
      expenseNotFound,
    );
    expect(await problemOf(local.expenses.remove(other.id, expense.id))).toEqual(expenseNotFound);
    expect(await problemOf(local.expenses.remove(vehicle.id, 'nope'))).toEqual(expenseNotFound);

    expect(writes()).toEqual([]);
    expect(await local.expenses.list(vehicle.id)).toEqual([expense]);
  });

  describe('expense recurrence', () => {
    // 10:00 UTC is 11:00 in Europe/Madrid (the default time zone): today is 2026-12-15.
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-12-15T10:00:00Z'));
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    const watermark = async (id: string) =>
      (await db.select().from(expenses).where(eq(expenses.id, id)).get())?.recurrenceLastDate;
    const setWatermark = (id: string, date: string | null) =>
      db.update(expenses).set({ recurrenceLastDate: date }).where(eq(expenses.id, id));
    const insurance = { date: '2025-05-10', category: 'insurance', cost: 420.5 } as const;

    it('stores the expense recurrence like the API', async () => {
      const vehicle = await createVehicle();
      const created = expenseSchema.parse(
        await local.expenses.create(vehicle.id, {
          ...insurance,
          date: '2026-12-01',
          recurrenceMonths: 12,
          recurrenceEndDate: '2030-12-01',
        }),
      );
      expect(created).toMatchObject({
        recurrenceMonths: 12,
        recurrenceEndDate: '2030-12-01',
        nextRecurrenceDate: '2027-12-01',
      });
      expect(created).not.toHaveProperty('recurrenceLastDate');
      expect(await local.expenses.list(vehicle.id)).toEqual([created]);

      const monthly = expenseSchema.parse(
        await local.expenses.update(vehicle.id, created.id, { recurrenceMonths: 1 }),
      );
      expect(monthly).toMatchObject({
        recurrenceMonths: 1,
        recurrenceEndDate: '2030-12-01',
        nextRecurrenceDate: '2027-01-01',
      });
      expect(await local.expenses.update(vehicle.id, created.id, { cost: 10 })).toMatchObject({
        recurrenceMonths: 1,
        recurrenceEndDate: '2030-12-01',
      });

      // Without an interval there is no end date.
      expect(await local.expenses.update(vehicle.id, created.id, { recurrenceMonths: null })).toMatchObject({
        recurrenceMonths: null,
        recurrenceEndDate: null,
        nextRecurrenceDate: null,
      });
      expect(
        await local.expenses.create(vehicle.id, { ...insurance, recurrenceEndDate: '2027-01-01' }),
      ).toMatchObject({
        recurrenceMonths: null,
        recurrenceEndDate: null,
      });
    });

    it('rejects an invalid expense recurrence without writing', async () => {
      const vehicle = await createVehicle();
      const expense = await local.expenses.create(vehicle.id, {
        ...insurance,
        recurrenceMonths: 12,
        recurrenceEndDate: '2025-06-01',
      });
      statements = [];

      for (const recurrenceMonths of [0, 121, 1.5]) {
        expect(
          await problemOf(local.expenses.create(vehicle.id, { ...insurance, recurrenceMonths })),
        ).toMatchObject({
          status: 400,
          title: 'Validation failed',
          errors: [{ path: 'recurrenceMonths' }],
        });
        expect(
          await problemOf(local.expenses.update(vehicle.id, expense.id, { recurrenceMonths })),
        ).toMatchObject({
          status: 400,
          errors: [{ path: 'recurrenceMonths' }],
        });
      }
      const endBeforeDate = {
        type: 'about:blank',
        title: 'Validation failed',
        status: 400,
        detail: 'The recurrence end date cannot be before the expense date',
        errors: [
          { path: 'recurrenceEndDate', message: 'The recurrence end date cannot be before the expense date' },
        ],
      };
      expect(
        await problemOf(
          local.expenses.create(vehicle.id, {
            ...insurance,
            recurrenceMonths: 12,
            recurrenceEndDate: '2025-05-09',
          }),
        ),
      ).toEqual(endBeforeDate);
      expect(await problemOf(local.expenses.update(vehicle.id, expense.id, { date: '2025-06-02' }))).toEqual(
        endBeforeDate,
      );
      expect(
        await problemOf(local.expenses.update(vehicle.id, expense.id, { recurrenceEndDate: '2025-05-01' })),
      ).toEqual(endBeforeDate);

      expect(writes()).toEqual([]);
      expect(await local.expenses.list(vehicle.id)).toEqual([expense]);
    });

    it('does not backfill when activating or changing a recurrence', async () => {
      const vehicle = await createVehicle();
      // Five months ago, monthly: the watermark is the last occurrence before today.
      const created = await local.expenses.create(vehicle.id, {
        ...insurance,
        date: '2026-07-15',
        recurrenceMonths: 1,
      });
      expect(created.nextRecurrenceDate).toBe('2026-12-15');
      expect(await watermark(created.id)).toBe('2026-11-15');

      // From null to monthly on an old expense; removing keeps the watermark, reactivating takes the max.
      const old = await local.expenses.create(vehicle.id, { ...insurance, date: '2026-06-20' });
      expect(
        (await local.expenses.update(vehicle.id, old.id, { recurrenceMonths: 1 })).nextRecurrenceDate,
      ).toBe('2026-12-20');
      expect(await watermark(old.id)).toBe('2026-11-20');
      await local.expenses.update(vehicle.id, old.id, { recurrenceMonths: null });
      expect(await watermark(old.id)).toBe('2026-11-20');
      await setWatermark(old.id, '2026-08-20');
      await local.expenses.update(vehicle.id, old.id, { recurrenceMonths: 1 });
      expect(await watermark(old.id)).toBe('2026-11-20');
      await local.expenses.update(vehicle.id, old.id, { recurrenceMonths: null });
      await setWatermark(old.id, '2026-12-20');
      expect(
        (await local.expenses.update(vehicle.id, old.id, { recurrenceMonths: 1 })).nextRecurrenceDate,
      ).toBe('2027-01-20');
      expect(await watermark(old.id)).toBe('2026-12-20');

      // An occurrence that falls today stays as the next one.
      const quarterly = await local.expenses.create(vehicle.id, {
        ...insurance,
        date: '2026-09-15',
        recurrenceMonths: 3,
      });
      expect(quarterly.nextRecurrenceDate).toBe('2026-12-15');
      expect(await watermark(quarterly.id)).toBeNull();

      // Changing the interval or the anchor of a series: never before today, never back.
      const series = await local.expenses.create(vehicle.id, {
        ...insurance,
        date: '2026-07-15',
        recurrenceMonths: 1,
      });
      await setWatermark(series.id, '2026-08-15');
      await local.expenses.update(vehicle.id, series.id, { cost: 99, recurrenceEndDate: '2028-01-01' });
      expect(await watermark(series.id)).toBe('2026-08-15');
      expect(
        (await local.expenses.update(vehicle.id, series.id, { recurrenceMonths: 2 })).nextRecurrenceDate,
      ).toBe('2027-01-15');
      expect(await watermark(series.id)).toBe('2026-11-15');
      expect(
        (await local.expenses.update(vehicle.id, series.id, { date: '2026-07-01', recurrenceMonths: 1 }))
          .nextRecurrenceDate,
      ).toBe('2027-01-01');
      expect(await watermark(series.id)).toBe('2026-12-01');
      await local.expenses.update(vehicle.id, series.id, { date: '2026-06-30' });
      expect(await watermark(series.id)).toBe('2026-12-01');
    });

    it('does not move back a watermark moved while an edit was in flight', async () => {
      // A database that runs `between` right after the edit reads the expense, before it writes it.
      const memory = createMemorySqlite();
      let between: (() => Promise<unknown>) | null = null;
      const gapDb = await openLocalDatabase(async (sql, params, method) => {
        const result = await memory(sql, params, method);
        if (between && /^select .* from "expenses"/i.test(sql)) {
          const run = between;
          between = null;
          await run();
        }
        return result;
      });
      const gapLocal = createLocalDataSource(gapDb, { files: createMemoryFileStore(), images: fakeImages() });
      const setRaw = (id: string, date: string) =>
        memory('update "expenses" set "recurrence_last_date" = ? where "id" = ?', [date, id], 'run');
      const stored = async (id: string) =>
        (await gapDb.select().from(expenses).where(eq(expenses.id, id)).get())?.recurrenceLastDate;

      const vehicle = await gapLocal.vehicles.create({ make: 'Seat', model: 'Ibiza' });
      const series = await gapLocal.expenses.create(vehicle.id, {
        ...insurance,
        date: '2026-07-15',
        recurrenceMonths: 1,
      });
      // The generation is behind; it catches up to today while the edit is in flight.
      await setRaw(series.id, '2026-09-15');
      between = () => setRaw(series.id, '2026-12-15');
      await gapLocal.expenses.update(vehicle.id, series.id, { cost: 99 });
      expect(await stored(series.id)).toBe('2026-12-15');

      // An edit that raises it (new anchor, cutoff 2026-12-01) keeps the later one.
      await setRaw(series.id, '2026-09-15');
      between = () => setRaw(series.id, '2026-12-15');
      const edited = await gapLocal.expenses.update(vehicle.id, series.id, { date: '2026-07-01' });
      expect(await stored(series.id)).toBe('2026-12-15');
      expect(edited.nextRecurrenceDate).toBe('2027-01-01');
      expect(between).toBeNull();
    });
  });

  it('creates, lists, edits and deletes documents like the API', async () => {
    const vehicle = await createVehicle();
    const today = todayIn(DEFAULT_USER_SETTINGS.timezone);

    const created = vehicleDocumentSchema.parse(
      await local.documents.create(vehicle.id, {
        type: 'insurance',
        title: '  Póliza ',
        expiryDate: addDays(today, 10),
        notes: '   ',
      }),
    );
    expect(created).toEqual({
      id: expect.any(String),
      vehicleId: vehicle.id,
      type: 'insurance',
      title: 'Póliza',
      expiryDate: addDays(today, 10),
      warnDays: 30,
      notes: null,
      status: 'expiring',
      createdAt: expect.any(String),
      updatedAt: expect.any(String),
    });

    const undated = await local.documents.create(vehicle.id, { type: 'registration', title: 'Permiso' });
    expect(undated).toMatchObject({ expiryDate: null, warnDays: 30, status: 'valid' });
    // Same expiry date: the oldest first.
    const older = await local.documents.create(vehicle.id, {
      type: 'inspection',
      title: 'ITV',
      expiryDate: addDays(today, 10),
    });
    await db
      .update(vehicleDocuments)
      .set({ createdAt: new Date('2020-01-01T00:00:00Z') })
      .where(eq(vehicleDocuments.id, older.id));
    const expired = await local.documents.create(vehicle.id, {
      type: 'other',
      title: 'Tarjeta',
      expiryDate: addDays(today, -1),
      warnDays: 0,
    });
    expect(expired.status).toBe('expired');

    const list = await local.documents.list(vehicle.id);
    expect(list.map((document) => vehicleDocumentSchema.parse(document).id)).toEqual([
      expired.id,
      older.id,
      created.id,
      undated.id,
    ]);

    const renewed = await local.documents.update(vehicle.id, created.id, {
      expiryDate: addDays(today, 365),
      title: 'Póliza nueva',
    });
    expect(renewed).toEqual({
      ...created,
      title: 'Póliza nueva',
      expiryDate: addDays(today, 365),
      status: 'valid',
      updatedAt: expect.any(String),
    });

    await local.documents.remove(vehicle.id, created.id);
    expect((await local.documents.list(vehicle.id)).map((document) => document.id)).toEqual([
      expired.id,
      older.id,
      undated.id,
    ]);
  });

  it('rejects invalid and unknown documents without writing', async () => {
    const vehicle = await createVehicle();
    const document = await local.documents.create(vehicle.id, { type: 'insurance', title: 'Póliza' });
    statements = [];

    for (const input of [
      { type: 'insurance', title: '  ' },
      { type: 'insurance', title: 'x'.repeat(121) },
      { type: 'insurance', title: 'x', expiryDate: '01/03/2099' },
      { type: 'insurance', title: 'x', warnDays: 366 },
      { type: 'insurance', title: 'x', notes: 'x'.repeat(2001) },
    ] as const) {
      expect(await problemOf(local.documents.create(vehicle.id, input)), JSON.stringify(input)).toMatchObject(
        {
          status: 400,
          title: 'Validation failed',
        },
      );
    }
    expect(await problemOf(local.documents.update(vehicle.id, document.id, { warnDays: -1 }))).toMatchObject({
      status: 400,
      title: 'Validation failed',
      errors: [{ path: 'warnDays' }],
    });

    const vehicleNotFound = {
      type: 'about:blank',
      title: 'Not Found',
      status: 404,
      detail: 'Vehicle not found',
    };
    expect(await problemOf(local.documents.list('nope'))).toEqual(vehicleNotFound);
    expect(await problemOf(local.documents.create('nope', { type: 'other', title: 'x' }))).toEqual(
      vehicleNotFound,
    );
    expect(await problemOf(local.documents.update('nope', document.id, { title: 'x' }))).toEqual(
      vehicleNotFound,
    );
    expect(await problemOf(local.documents.remove('nope', document.id))).toEqual(vehicleNotFound);

    const other = await createVehicle({ make: 'Renault', model: 'Clio' });
    statements = [];
    const documentNotFound = { ...vehicleNotFound, detail: 'Document not found' };
    expect(await problemOf(local.documents.update(other.id, document.id, { title: 'x' }))).toEqual(
      documentNotFound,
    );
    expect(await problemOf(local.documents.remove(other.id, document.id))).toEqual(documentNotFound);
    expect(await problemOf(local.documents.remove(vehicle.id, 'nope'))).toEqual(documentNotFound);

    expect(writes()).toEqual([]);
    expect(await local.documents.list(vehicle.id)).toEqual([document]);
  });

  it.each(['gasoline', 'plugin_hybrid'] as const)(
    'computes the same stats as computeVehicleStats: %s',
    async (fuelType) => {
      const vehicle = await createVehicle({ purchasePrice: 10000, fuelType });
      await local.odometer.add(vehicle.id, { date: '2024-01-01', value: 500 });
      await local.fuelLogs.create(vehicle.id, {
        date: '2024-02-01',
        odometer: 1100,
        quantity: 30,
        totalPrice: 45,
      });
      await local.fuelLogs.create(vehicle.id, {
        date: '2024-02-01',
        odometer: 1400,
        quantity: 20,
        totalPrice: 30,
      });
      await local.fuelLogs.create(vehicle.id, {
        date: '2024-03-01',
        odometer: 1900,
        quantity: 35,
        totalPrice: 52.5,
      });
      if (fuelType === 'plugin_hybrid') {
        for (const [date, odometer] of [
          ['2024-02-02', 1450],
          ['2024-02-20', 1650],
        ] as const) {
          await local.fuelLogs.create(vehicle.id, {
            date,
            odometer,
            energy: 'electricity',
            quantity: 10,
            totalPrice: 2,
          });
        }
      }
      await local.maintenance.create(vehicle.id, {
        date: '2024-02-15',
        category: 'tires',
        title: 'Ruedas',
        cost: 300,
      });
      await local.expenses.create(vehicle.id, { date: '2024-01-10', category: 'insurance', cost: 250.5 });
      await local.expenses.create(vehicle.id, { date: '2024-03-01', category: 'tolls', cost: 7.3 });

      const stats = vehicleStatsSchema.parse(await local.stats.get(vehicle.id));

      const readings = await local.odometer.list(vehicle.id);
      const logs = await local.fuelLogs.list(vehicle.id);
      const records = await local.maintenance.list(vehicle.id);
      const expenseRows = await local.expenses.list(vehicle.id);
      expect(stats).toEqual(
        computeVehicleStats({
          fuelType,
          purchasePrice: 10000,
          readings: readings.map(({ date, value }) => ({ date, value })),
          fuelLogs: [...logs]
            .reverse()
            .map(({ date, odometer, energy, quantity, totalPrice, fullTank, missedPrevious }) => ({
              date,
              odometer,
              energy,
              quantity,
              totalPrice,
              fullTank,
              missedPrevious,
            })),
          maintenance: records.map(({ date, category, cost }) => ({ date, category, cost })),
          expenses: expenseRows.map(({ date, category, cost }) => ({ date, category, cost })),
        }),
      );
      if (fuelType === 'plugin_hybrid') {
        expect(stats.spending).toMatchObject({ expenses: 257.8, total: 10_689.3 });
        expect(stats.byEnergy).toMatchObject({
          fuel: { consumption: stats.consumption.average, spending: 127.5 },
          electricity: { consumption: 5, spending: 4 },
        });
      } else {
        expect(stats.spending).toMatchObject({ expenses: 257.8, total: 10_685.3 });
        expect(stats.byEnergy).toBeNull();
      }
      expect(stats.consumption.average).not.toBeNull();
      expect(stats.series.consumptionBySegment).toHaveLength(2);
    },
  );

  it('returns the local user and config', async () => {
    expect(meSchema.parse(await local.me())).toEqual({
      id: 'local',
      name: 'Local',
      email: 'local@ikrive.invalid',
      role: 'user',
    });
    expect(LOCAL_ME.id).toBe('local');
    expect(clientConfigSchema.parse(await local.config())).toEqual(LOCAL_CLIENT_CONFIG);
    expect(statements).toEqual([]);
  });

  it('serializes concurrent writes', async () => {
    const vehicle = await createVehicle();

    // Each create opens a transaction: without the queue, the second `BEGIN` would land inside the first.
    const logs = await Promise.all(
      [1, 2, 3, 4, 5].map((day) =>
        local.fuelLogs.create(vehicle.id, {
          date: `2024-01-0${day}`,
          odometer: day * 100,
          quantity: 10,
          totalPrice: 15,
        }),
      ),
    );

    expect(logs).toHaveLength(5);
    expect(await local.fuelLogs.list(vehicle.id)).toHaveLength(5);
    expect(await local.odometer.list(vehicle.id)).toHaveLength(5);
  });

  it('rejects unsupported operations with 501', async () => {
    const vehicle = await createVehicle();
    const file = new File(['x'], 'x.png', { type: 'image/png' });
    const options = { hidePrices: false, hidePlate: false, hideVin: false, includeInvoices: false };
    statements = [];
    const unsupported = [
      local.reportShares.list(vehicle.id),
      local.reportShares.create(vehicle.id, options),
      local.reportShares.revoke(vehicle.id, 'share'),
      local.notificationChannels.list(),
      local.notificationChannels.create({
        type: 'ntfy',
        config: { serverUrl: 'https://ntfy.sh', topic: 'ikrive' },
      }),
      local.notificationChannels.update('c', { type: 'ntfy', enabled: false }),
      local.notificationChannels.remove('c'),
      local.notificationChannels.test('c'),
      local.account.hasPassword(),
      local.calendarFeed.get(),
      local.calendarFeed.enable(),
      local.calendarFeed.disable(),
      local.apiTokens.list(),
      local.apiTokens.create({ name: 'x' }),
      local.apiTokens.revoke('t'),
      local.dataPortability.import(file),
      local.adminUsers.list(),
      local.adminUsers.setRole('u', 'admin'),
      local.adminUsers.disable('u'),
      local.adminUsers.enable('u'),
      local.adminUsers.remove('u'),
    ];

    for (const operation of unsupported) {
      expect(await problemOf(operation)).toEqual({
        type: 'about:blank',
        title: 'Not Implemented',
        status: 501,
        detail: 'Not available on this device',
      });
    }
    expect(statements).toEqual([]);
    expect(store.keys()).toEqual([]);
  });
});
