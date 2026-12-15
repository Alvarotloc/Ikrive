import { recurringExpenseDedupeKey } from '@ikrive/shared';
import { asc, eq } from 'drizzle-orm';
import Fastify from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '../src/db/client';
import { expenses, notifications, user } from '../src/db/schema';
import {
  applyRecurringExpenses,
  RECURRING_EXPENSES_CRON,
  readRecurringExpenses,
  runRecurringExpenses,
  startRecurringExpensesJob,
} from '../src/jobs/recurring-expenses.job';
import { createExpensesRepository } from '../src/modules/expenses/repository';
import { createExpensesService } from '../src/modules/expenses/service';
import { createSettingsRepository } from '../src/modules/settings/repository';
import { createSettingsService } from '../src/modules/settings/service';
import { createVehiclesRepository } from '../src/modules/vehicles/repository';
import { createTestApp, createTestDispatcher, signUp } from './helpers';

type TestApp = Awaited<ReturnType<typeof createTestApp>>['app'];

/** 11:00 in Madrid (the default time zone, reminder hour 8): «today» is 2026-12-15. */
const NOW = new Date('2026-12-15T10:00:00.000Z');
/** The same hour one month later. */
const NEXT_MONTH = new Date('2027-01-15T10:00:00.000Z');

/** Monthly parking from 2026-11-15: its first occurrence is today. */
const parking = {
  date: '2026-11-15',
  category: 'parking',
  title: 'Plaza de garaje',
  description: 'Calle Mayor',
  cost: 80,
  recurrenceMonths: 1,
} as const;

// The API validates dates and sets the watermark with the real clock: it reads NOW too.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
});

async function createUser(app: TestApp, email: string, settings: Record<string, unknown> = {}) {
  const { response, cookie } = await signUp(app, email);
  const headers = { cookie };
  if (Object.keys(settings).length > 0) {
    const patched = await app.inject({ method: 'PATCH', url: '/api/settings', headers, payload: settings });
    expect(patched.statusCode).toBe(200);
  }
  const userId = (response.json() as { user: { id: string } }).user.id;

  const createVehicle = async (fields: Record<string, unknown> = {}) => {
    const created = await app.inject({
      method: 'POST',
      url: '/api/vehicles',
      headers,
      payload: { make: 'Seat', model: 'León', ...fields },
    });
    expect(created.statusCode).toBe(201);
    return (created.json() as { id: string }).id;
  };
  const patchVehicle = async (vehicleId: string, payload: Record<string, unknown>) => {
    const patched = await app.inject({
      method: 'PATCH',
      url: `/api/vehicles/${vehicleId}`,
      headers,
      payload,
    });
    expect(patched.statusCode).toBe(200);
  };
  const createExpense = async (vehicleId: string, payload: Record<string, unknown>) => {
    const created = await app.inject({
      method: 'POST',
      url: `/api/vehicles/${vehicleId}/expenses`,
      headers,
      payload,
    });
    expect(created.statusCode).toBe(201);
    return (created.json() as { id: string }).id;
  };
  const expense = (vehicleId: string, expenseId: string) => ({
    url: `/api/vehicles/${vehicleId}/expenses/${expenseId}`,
    headers,
  });
  const getExpense = async (vehicleId: string, expenseId: string) =>
    (await app.inject({ ...expense(vehicleId, expenseId), method: 'GET' })).json() as Record<string, unknown>;
  const patchExpense = async (vehicleId: string, expenseId: string, payload: Record<string, unknown>) => {
    const patched = await app.inject({ ...expense(vehicleId, expenseId), method: 'PATCH', payload });
    expect(patched.statusCode).toBe(200);
  };
  const deleteExpense = async (vehicleId: string, expenseId: string) => {
    const deleted = await app.inject({ ...expense(vehicleId, expenseId), method: 'DELETE' });
    expect(deleted.statusCode).toBe(204);
  };
  const addWebhook = async (url: string) => {
    const channel = await app.inject({
      method: 'POST',
      url: '/api/notification-channels',
      headers,
      payload: { type: 'webhook', config: { url } },
    });
    expect(channel.statusCode).toBe(201);
  };
  return {
    userId,
    createVehicle,
    patchVehicle,
    createExpense,
    getExpense,
    patchExpense,
    deleteExpense,
    addWebhook,
  };
}

const run = (db: Db, now = NOW, dispatcher = createTestDispatcher(db)) =>
  runRecurringExpenses({ db, now, dispatcher });

/** Copies (not series) of a vehicle, oldest first. */
const copies = (db: Db, vehicleId: string) =>
  db
    .select()
    .from(expenses)
    .where(eq(expenses.vehicleId, vehicleId))
    .orderBy(asc(expenses.date))
    .all()
    .filter((row) => row.recurrenceMonths === null);

const copyDates = (db: Db, vehicleId: string) => copies(db, vehicleId).map((row) => row.date);

const notificationRows = (db: Db) =>
  db.select().from(notifications).orderBy(asc(notifications.dedupeKey)).all();

/** Moves a series' watermark directly in the database (missed runs, or another process). */
const setWatermark = (db: Db, id: string, date: string | null) =>
  db.update(expenses).set({ recurrenceLastDate: date }).where(eq(expenses.id, id)).run();

const watermark = (db: Db, id: string) =>
  db.select().from(expenses).where(eq(expenses.id, id)).get()?.recurrenceLastDate;

/** Runs the job's read and write steps at once, as another process would. */
const runJobNow = (db: Db) =>
  applyRecurringExpenses({ db, now: NOW, series: readRecurringExpenses(db, NOW) });

/**
 * The expenses service whose edits run `between` right after reading the expense and before writing
 * it: the window in which the job, in another process, may move the watermark.
 */
function expensesServiceWithGap(db: Db, between: () => void) {
  const repo = createExpensesRepository(db);
  return createExpensesService({
    repo: {
      ...repo,
      find: (vehicleId, id) => {
        const row = repo.find(vehicleId, id);
        between();
        return row;
      },
    },
    vehicles: createVehiclesRepository(db),
    settings: createSettingsService(createSettingsRepository(db)),
  });
}

describe('recurring expenses job', () => {
  it('creates the due occurrence as a copy and moves the watermark', async () => {
    const { app, db } = await createTestApp();
    const ada = await createUser(app, 'ada@example.com');
    const vehicle = await ada.createVehicle();
    const series = await ada.createExpense(vehicle, parking);
    expect((await ada.getExpense(vehicle, series)).nextRecurrenceDate).toBe('2026-12-15');

    expect(await run(db)).toEqual({ evaluated: 1, created: 1, failed: 0 });
    expect(copies(db, vehicle)).toEqual([
      {
        id: expect.any(String),
        vehicleId: vehicle,
        date: '2026-12-15',
        category: 'parking',
        title: 'Plaza de garaje',
        description: 'Calle Mayor',
        cost: 80,
        recurrenceMonths: null,
        recurrenceEndDate: null,
        recurrenceLastDate: null,
        createdAt: NOW,
        updatedAt: NOW,
      },
    ]);
    expect(watermark(db, series)).toBe('2026-12-15');
    expect(await ada.getExpense(vehicle, series)).toMatchObject({
      date: '2026-11-15',
      recurrenceMonths: 1,
      nextRecurrenceDate: '2027-01-15',
    });
  });

  it('creates each occurrence once across runs, even after deleting a copy', async () => {
    const { app, db } = await createTestApp();
    const ada = await createUser(app, 'ada@example.com');
    const vehicle = await ada.createVehicle();
    await ada.createExpense(vehicle, parking);

    expect((await run(db)).created).toBe(1);
    expect(await run(db)).toEqual({ evaluated: 1, created: 0, failed: 0 });
    const [copy] = copies(db, vehicle);
    await ada.deleteExpense(vehicle, copy?.id ?? '');
    expect((await run(db)).created).toBe(0);
    expect(copies(db, vehicle)).toEqual([]);
    expect(notificationRows(db)).toHaveLength(1);

    // The next month's occurrence is still created, once.
    expect((await run(db, NEXT_MONTH)).created).toBe(1);
    expect((await run(db, NEXT_MONTH)).created).toBe(0);
    expect(copyDates(db, vehicle)).toEqual(['2027-01-15']);
  });

  it('catches up missed occurrences up to today, capped per run', async () => {
    const { app, db } = await createTestApp();
    const ada = await createUser(app, 'ada@example.com');
    const vehicle = await ada.createVehicle();
    const series = await ada.createExpense(vehicle, { ...parking, date: '2026-08-15' });
    // Three missed runs: the job did not run since 2026-09-15.
    setWatermark(db, series, '2026-09-15');
    expect(await run(db)).toEqual({ evaluated: 1, created: 3, failed: 0 });
    expect(copyDates(db, vehicle)).toEqual(['2026-10-15', '2026-11-15', '2026-12-15']);
    expect(watermark(db, series)).toBe('2026-12-15');

    // Thirty pending: 24 now, the other 6 in the next run; nothing after today.
    const old = await ada.createVehicle();
    const oldSeries = await ada.createExpense(old, { ...parking, date: '2024-06-15' });
    setWatermark(db, oldSeries, null);
    expect((await run(db)).created).toBe(24);
    expect(copyDates(db, old)).toHaveLength(24);
    expect(copyDates(db, old)[0]).toBe('2024-07-15');
    expect(copyDates(db, old)[23]).toBe('2026-06-15');
    expect(watermark(db, oldSeries)).toBe('2026-06-15');
    expect((await run(db)).created).toBe(6);
    expect(copyDates(db, old)).toHaveLength(30);
    expect(copyDates(db, old).at(-1)).toBe('2026-12-15');
    expect((await run(db)).created).toBe(0);

    // Nothing after the end date.
    const ending = await ada.createVehicle();
    const endingSeries = await ada.createExpense(ending, {
      ...parking,
      date: '2026-06-15',
      recurrenceEndDate: '2026-10-20',
    });
    setWatermark(db, endingSeries, '2026-08-15');
    expect((await run(db)).created).toBe(2);
    expect(copyDates(db, ending)).toEqual(['2026-09-15', '2026-10-15']);
    expect((await ada.getExpense(ending, endingSeries)).nextRecurrenceDate).toBeNull();
  });

  it('generates only from today on after activating an old expense', async () => {
    const { app, db } = await createTestApp();
    const ada = await createUser(app, 'ada@example.com');
    const vehicle = await ada.createVehicle();
    const today = await ada.createExpense(vehicle, {
      ...parking,
      date: '2026-03-15',
      recurrenceMonths: null,
    });
    const later = await ada.createExpense(vehicle, {
      ...parking,
      date: '2026-03-20',
      recurrenceMonths: null,
    });
    await ada.patchExpense(vehicle, today, { recurrenceMonths: 1 });
    await ada.patchExpense(vehicle, later, { recurrenceMonths: 1 });

    expect(await run(db)).toEqual({ evaluated: 2, created: 1, failed: 0 });
    expect(copyDates(db, vehicle)).toEqual(['2026-12-15']);
    expect((await run(db, new Date('2026-12-20T10:00:00.000Z'))).created).toBe(1);
    expect(copyDates(db, vehicle)).toEqual(['2026-12-15', '2026-12-20']);
  });

  it('does not duplicate occurrences when two runs share a stale read', async () => {
    const { app, db } = await createTestApp();
    const ada = await createUser(app, 'ada@example.com');
    const vehicle = await ada.createVehicle();
    await ada.createExpense(vehicle, { ...parking, date: '2026-09-15' });

    const series = readRecurringExpenses(db, NOW);
    expect(series).toHaveLength(1);
    const first = applyRecurringExpenses({ db, now: NOW, series });
    expect(first.created).toBe(1);
    expect(first.notifications).toHaveLength(1);
    const second = applyRecurringExpenses({ db, now: NOW, series });
    expect(second).toEqual({ created: 0, notifications: [] });
    expect(copyDates(db, vehicle)).toEqual(['2026-12-15']);
    expect(notificationRows(db)).toHaveLength(1);
  });

  it('skips a series whose watermark changed between read and write', async () => {
    const { app, db } = await createTestApp();
    const ada = await createUser(app, 'ada@example.com');
    const vehicle = await ada.createVehicle();
    const id = await ada.createExpense(vehicle, parking);

    const series = readRecurringExpenses(db, NOW);
    // Another process generated today's occurrence after this read.
    setWatermark(db, id, '2026-12-15');
    expect(applyRecurringExpenses({ db, now: NOW, series })).toEqual({ created: 0, notifications: [] });
    expect(copies(db, vehicle)).toEqual([]);
    expect(notificationRows(db)).toEqual([]);

    // The conditional update is the second barrier: it does not move a watermark that is not the expected one.
    const repo = createExpensesRepository(db);
    expect(db.transaction((tx) => repo.advanceWatermark(tx, id, null, '2027-01-15'))).toBe(false);
    expect(db.transaction((tx) => repo.advanceWatermark(tx, id, '2026-11-15', '2027-01-15'))).toBe(false);
    expect(watermark(db, id)).toBe('2026-12-15');
    expect(db.transaction((tx) => repo.advanceWatermark(tx, id, '2026-12-15', '2027-01-15'))).toBe(true);
    expect(watermark(db, id)).toBe('2027-01-15');
    // Not on an expense that stopped being a series.
    await ada.patchExpense(vehicle, id, { recurrenceMonths: null });
    expect(db.transaction((tx) => repo.advanceWatermark(tx, id, '2027-01-15', '2027-02-15'))).toBe(false);
  });

  it('does not move back a watermark the job moved while an edit was in flight', async () => {
    const { app, db } = await createTestApp();
    const ada = await createUser(app, 'ada@example.com');
    const vehicle = await ada.createVehicle();
    // A monthly series from July whose job missed October, November and December.
    const id = await ada.createExpense(vehicle, { ...parking, date: '2026-07-15' });
    setWatermark(db, id, '2026-09-15');

    // An edit that keeps the watermark: it does not write the one it read over the job's.
    expensesServiceWithGap(db, () => runJobNow(db)).update(ada.userId, vehicle, id, { cost: 99 });
    expect(watermark(db, id)).toBe('2026-12-15');
    expect(copyDates(db, vehicle)).toEqual(['2026-10-15', '2026-11-15', '2026-12-15']);
    expect(await run(db)).toEqual({ evaluated: 1, created: 0, failed: 0 });
    expect(copyDates(db, vehicle)).toEqual(['2026-10-15', '2026-11-15', '2026-12-15']);

    // An edit that raises it (new anchor, cutoff 2026-12-01) keeps the later one the job stored.
    const other = await ada.createVehicle();
    const series = await ada.createExpense(other, { ...parking, date: '2026-07-15' });
    setWatermark(db, series, '2026-09-15');
    const edited = expensesServiceWithGap(db, () => runJobNow(db)).update(ada.userId, other, series, {
      date: '2026-07-01',
    });
    expect(watermark(db, series)).toBe('2026-12-15');
    expect(edited.nextRecurrenceDate).toBe('2027-01-01');
    expect(copyDates(db, other)).toEqual(['2026-10-15', '2026-11-15', '2026-12-15']);
    expect(await run(db)).toEqual({ evaluated: 2, created: 0, failed: 0 });
    expect(copyDates(db, other)).toEqual(['2026-10-15', '2026-11-15', '2026-12-15']);
    // One notification per copy.
    expect(notificationRows(db)).toHaveLength(6);

    // Without the job in between, the edit still raises the watermark to the new cutoff.
    const third = await ada.createVehicle();
    const plain = await ada.createExpense(third, { ...parking, date: '2026-07-15' });
    setWatermark(db, plain, '2026-09-15');
    expensesServiceWithGap(db, () => {}).update(ada.userId, third, plain, { date: '2026-07-01' });
    expect(watermark(db, plain)).toBe('2026-12-01');
  });

  it('skips a series whose vehicle or owner stopped being active between read and write', async () => {
    const { app, db } = await createTestApp();
    const ada = await createUser(app, 'ada@example.com');
    const archived = await ada.createVehicle();
    const sold = await ada.createVehicle();
    const archivedSeries = await ada.createExpense(archived, parking);
    const soldSeries = await ada.createExpense(sold, parking);
    const bob = await createUser(app, 'bob@example.com');
    const bobVehicle = await bob.createVehicle();
    const bobSeries = await bob.createExpense(bobVehicle, parking);

    const series = readRecurringExpenses(db, NOW);
    expect(series.map((row) => row.id).sort()).toEqual([archivedSeries, soldSeries, bobSeries].sort());
    // After the read: one vehicle archived, the other sold and the other owner disabled.
    await ada.patchVehicle(archived, { archived: true });
    await ada.patchVehicle(sold, { soldAt: '2026-12-01' });
    db.update(user).set({ disabledAt: NOW }).where(eq(user.id, bob.userId)).run();

    expect(applyRecurringExpenses({ db, now: NOW, series })).toEqual({ created: 0, notifications: [] });
    expect(copies(db, archived)).toEqual([]);
    expect(copies(db, sold)).toEqual([]);
    expect(copies(db, bobVehicle)).toEqual([]);
    expect(notificationRows(db)).toEqual([]);
    // The watermarks stay where they were: nothing is skipped for when they are active again.
    expect(watermark(db, archivedSeries)).toBeNull();
    expect(watermark(db, soldSeries)).toBeNull();
    expect(watermark(db, bobSeries)).toBeNull();

    // Unarchived again, its pending occurrence is created on the next run.
    await ada.patchVehicle(archived, { archived: false });
    expect(await run(db)).toEqual({ evaluated: 1, created: 1, failed: 0 });
    expect(copyDates(db, archived)).toEqual(['2026-12-15']);
  });

  it('skips sold or archived vehicles, disabled users and owners before their reminder hour', async () => {
    const { app, db } = await createTestApp();
    const ada = await createUser(app, 'ada@example.com');
    const archived = await ada.createVehicle();
    const sold = await ada.createVehicle();
    await ada.createExpense(archived, parking);
    await ada.createExpense(sold, parking);
    await ada.patchVehicle(archived, { archived: true });
    await ada.patchVehicle(sold, { soldAt: '2026-12-01' });

    const bob = await createUser(app, 'bob@example.com');
    const bobVehicle = await bob.createVehicle();
    await bob.createExpense(bobVehicle, parking);
    db.update(user).set({ disabledAt: NOW }).where(eq(user.id, bob.userId)).run();

    // 11:00 in Madrid, before 12:00.
    const carol = await createUser(app, 'carol@example.com', { reminderHour: 12 });
    const carolVehicle = await carol.createVehicle();
    await carol.createExpense(carolVehicle, parking);

    expect(await run(db)).toEqual({ evaluated: 0, created: 0, failed: 0 });
    expect(
      db
        .select()
        .from(expenses)
        .all()
        .filter((row) => row.recurrenceMonths === null),
    ).toEqual([]);
    expect(notificationRows(db)).toEqual([]);

    // From her reminder hour.
    expect(await run(db, new Date('2026-12-15T11:00:00.000Z'))).toEqual({
      evaluated: 1,
      created: 1,
      failed: 0,
    });
    expect(copyDates(db, carolVehicle)).toEqual(['2026-12-15']);

    // A reactivated vehicle or account gets its pending occurrences.
    await ada.patchVehicle(archived, { archived: false });
    db.update(user).set({ disabledAt: null }).where(eq(user.id, bob.userId)).run();
    expect((await run(db, NEXT_MONTH)).created).toBe(4);
    expect(copyDates(db, archived)).toEqual(['2026-12-15', '2027-01-15']);
    expect(copyDates(db, bobVehicle)).toEqual(['2026-12-15', '2027-01-15']);
    expect(copyDates(db, sold)).toEqual([]);
  });

  it('notifies each created expense in-app and through the channels', async () => {
    const { app, db } = await createTestApp();
    const ada = await createUser(app, 'ada@example.com');
    const bob = await createUser(app, 'bob@example.com', { locale: 'en' });
    const adaVehicle = await ada.createVehicle({ name: 'Mi coche' });
    const bobVehicle = await bob.createVehicle({ name: 'Bob car' });
    const adaSeries = await ada.createExpense(adaVehicle, {
      ...parking,
      title: 'Seguro',
      date: '2026-09-15',
    });
    setWatermark(db, adaSeries, '2026-10-15');
    const bobSeries = await bob.createExpense(bobVehicle, { ...parking, title: null });
    await ada.addWebhook('https://hooks.example.com/ada');
    await bob.addWebhook('https://hooks.example.com/bob');
    const fetch = vi.fn<typeof globalThis.fetch>(async () => new Response(null, { status: 200 }));

    expect(await run(db, NOW, createTestDispatcher(db, fetch))).toEqual({
      evaluated: 2,
      created: 3,
      failed: 0,
    });
    const notification = (userId: string, vehicleId: string, title: string, body: string) => ({
      id: expect.any(String),
      userId,
      vehicleId,
      type: 'expense_recurring_created',
      title,
      body,
      link: `/vehicles/${vehicleId}`,
      createdAt: NOW,
      readAt: null,
    });
    const stored = new Map(notificationRows(db).map(({ dedupeKey, ...row }) => [dedupeKey, row]));
    expect(stored).toEqual(
      new Map([
        [
          recurringExpenseDedupeKey(adaSeries, '2026-11-15'),
          notification(ada.userId, adaVehicle, 'Seguro', 'Mi coche'),
        ],
        [
          recurringExpenseDedupeKey(adaSeries, '2026-12-15'),
          notification(ada.userId, adaVehicle, 'Seguro', 'Mi coche'),
        ],
        [
          recurringExpenseDedupeKey(bobSeries, '2026-12-15'),
          notification(bob.userId, bobVehicle, 'Bob car', 'Bob car'),
        ],
      ]),
    );
    expect([...stored.keys()].sort()).toEqual(
      [
        `expense_recurring:${adaSeries}:2026-11-15`,
        `expense_recurring:${adaSeries}:2026-12-15`,
        `expense_recurring:${bobSeries}:2026-12-15`,
      ].sort(),
    );
    const sent = fetch.mock.calls
      .map(([url, init]) => ({ url: String(url), body: JSON.parse(String(init?.body)) }))
      .sort((a, b) => a.url.localeCompare(b.url) || a.body.createdAt.localeCompare(b.body.createdAt));
    expect(sent).toEqual([
      {
        url: 'https://hooks.example.com/ada',
        body: expect.objectContaining({
          type: 'expense_recurring_created',
          title: 'Gasto recurrente registrado: Seguro',
          body: 'Mi coche',
        }),
      },
      {
        url: 'https://hooks.example.com/ada',
        body: expect.objectContaining({ title: 'Gasto recurrente registrado: Seguro' }),
      },
      {
        url: 'https://hooks.example.com/bob',
        body: expect.objectContaining({
          type: 'expense_recurring_created',
          title: 'Recurring expense added: Bob car',
          body: 'Bob car',
        }),
      },
    ]);

    // A failing channel does not undo the copy or its notification.
    const failing = vi.fn<typeof globalThis.fetch>(async () => new Response(null, { status: 500 }));
    expect(await run(db, NEXT_MONTH, createTestDispatcher(db, failing))).toEqual({
      evaluated: 2,
      created: 2,
      failed: 2,
    });
    expect(copyDates(db, adaVehicle)).toEqual(['2026-11-15', '2026-12-15', '2027-01-15']);
    expect(copyDates(db, bobVehicle)).toEqual(['2026-12-15', '2027-01-15']);
    expect(notificationRows(db)).toHaveLength(5);
  });

  it('stops generating when the recurrence is removed or the series deleted, keeping the copies', async () => {
    const { app, db } = await createTestApp();
    const ada = await createUser(app, 'ada@example.com');
    const removed = await ada.createVehicle();
    const deleted = await ada.createVehicle();
    const removedSeries = await ada.createExpense(removed, parking);
    const deletedSeries = await ada.createExpense(deleted, parking);
    expect((await run(db)).created).toBe(2);

    await ada.patchExpense(removed, removedSeries, { recurrenceMonths: null });
    await ada.deleteExpense(deleted, deletedSeries);
    expect(await run(db, NEXT_MONTH)).toEqual({ evaluated: 0, created: 0, failed: 0 });
    expect(copyDates(db, removed)).toEqual(['2026-11-15', '2026-12-15']);
    expect(copyDates(db, deleted)).toEqual(['2026-12-15']);
  });

  it('applies series edits only to future occurrences', async () => {
    const { app, db } = await createTestApp();
    const ada = await createUser(app, 'ada@example.com');
    const vehicle = await ada.createVehicle();
    const series = await ada.createExpense(vehicle, parking);
    expect((await run(db)).created).toBe(1);

    await ada.patchExpense(vehicle, series, { cost: 95, title: 'Garaje', recurrenceMonths: 2 });
    expect((await ada.getExpense(vehicle, series)).nextRecurrenceDate).toBe('2027-01-15');
    expect((await run(db, NEXT_MONTH)).created).toBe(1);
    expect(copies(db, vehicle).map(({ date, cost, title }) => ({ date, cost, title }))).toEqual([
      { date: '2026-12-15', cost: 80, title: 'Plaza de garaje' },
      { date: '2027-01-15', cost: 95, title: 'Garaje' },
    ]);
    expect((await ada.getExpense(vehicle, series)).nextRecurrenceDate).toBe('2027-03-15');
  });

  it('schedules the job hourly only when reminders are enabled', async () => {
    const runJob = vi.fn();
    expect(startRecurringExpensesJob({ enabled: false, run: runJob, logger: Fastify().log })).toBeNull();
    const job = startRecurringExpensesJob({ enabled: true, run: runJob, logger: Fastify().log });
    try {
      expect(RECURRING_EXPENSES_CRON).toBe('0 * * * *');
      expect(job?.getPattern()).toBe('0 * * * *');
      expect(job?.isRunning()).toBe(true);
      await job?.trigger();
      expect(runJob).toHaveBeenCalledTimes(1);
    } finally {
      job?.stop();
    }
  });
});
