import { AVERAGE_WINDOW_DAYS, addDays, computeScheduleDue, hourIn } from '@ikrive/shared';
import { asc, eq } from 'drizzle-orm';
import Fastify from 'fastify';
import { describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../src/config';
import type { Db } from '../src/db/client';
import {
  maintenanceSchedules,
  notifications,
  odometerReadings,
  user,
  userSettings,
  vehicleDocuments,
} from '../src/db/schema';
import {
  REMINDERS_CRON,
  reminderDedupeKey,
  runReminders,
  startRemindersJob,
} from '../src/jobs/reminders.job';
import { createNotificationsRepository } from '../src/modules/notifications/repository';
import { createVehiclesRepository } from '../src/modules/vehicles/repository';
import { createTestApp, createTestDispatcher, signUp } from './helpers';

type TestApp = Awaited<ReturnType<typeof createTestApp>>['app'];

/** 12:00 in Madrid (CEST) and 06:00 in New York (EDT); «today» is 2026-10-22 in both. */
const NOW = new Date('2026-10-22T10:00:00.000Z');
const at = (iso: string) => new Date(iso);

/** Due 2026-01-01: overdue on NOW. */
const overdueRule = {
  title: 'Cambio de aceite',
  category: 'oil_change',
  intervalMonths: 12,
  lastDoneDate: '2025-01-01',
  lastDoneOdometer: 10_000,
} as const;
/** Due 2026-11-10 with 30 warning days: due soon on NOW. */
const dueSoonRule = {
  title: 'ITV',
  category: 'inspection',
  intervalMonths: 12,
  warnDays: 30,
  lastDoneDate: '2025-11-10',
  lastDoneOdometer: null,
} as const;
/** Due 2027-06-01: ok on NOW. */
const okRule = {
  title: 'Frenos',
  category: 'brakes',
  intervalMonths: 12,
  lastDoneDate: '2026-06-01',
} as const;

async function createUser(app: TestApp, email: string, settings: Record<string, unknown> = {}) {
  const { response, cookie } = await signUp(app, email);
  if (Object.keys(settings).length > 0) {
    const patched = await app.inject({
      method: 'PATCH',
      url: '/api/settings',
      headers: { cookie },
      payload: settings,
    });
    expect(patched.statusCode).toBe(200);
  }
  const userId = (response.json() as { user: { id: string } }).user.id;

  const createVehicle = async (fields: Record<string, unknown> = {}) => {
    const created = await app.inject({
      method: 'POST',
      url: '/api/vehicles',
      headers: { cookie },
      payload: { make: 'Seat', model: 'León', ...fields },
    });
    expect(created.statusCode).toBe(201);
    return (created.json() as { id: string }).id;
  };
  const createSchedule = async (vehicleId: string, payload: Record<string, unknown>) => {
    const created = await app.inject({
      method: 'POST',
      url: `/api/vehicles/${vehicleId}/schedules`,
      headers: { cookie },
      payload,
    });
    expect(created.statusCode).toBe(201);
    return (created.json() as { id: string }).id;
  };
  const patchSchedule = async (vehicleId: string, scheduleId: string, payload: Record<string, unknown>) => {
    const patched = await app.inject({
      method: 'PATCH',
      url: `/api/vehicles/${vehicleId}/schedules/${scheduleId}`,
      headers: { cookie },
      payload,
    });
    expect(patched.statusCode).toBe(200);
  };
  const createDocument = async (vehicleId: string, payload: Record<string, unknown>) => {
    const created = await app.inject({
      method: 'POST',
      url: `/api/vehicles/${vehicleId}/documents`,
      headers: { cookie },
      payload,
    });
    expect(created.statusCode).toBe(201);
    return (created.json() as { id: string }).id;
  };
  const document = (vehicleId: string, documentId: string) => ({
    method: 'PATCH' as const,
    url: `/api/vehicles/${vehicleId}/documents/${documentId}`,
    headers: { cookie },
  });
  const patchDocument = async (vehicleId: string, documentId: string, payload: Record<string, unknown>) => {
    const patched = await app.inject({ ...document(vehicleId, documentId), payload });
    expect(patched.statusCode).toBe(200);
  };
  const deleteDocument = async (vehicleId: string, documentId: string) => {
    const deleted = await app.inject({ ...document(vehicleId, documentId), method: 'DELETE' });
    expect(deleted.statusCode).toBe(204);
  };
  const addWebhook = async (url: string) => {
    const channel = await app.inject({
      method: 'POST',
      url: '/api/notification-channels',
      headers: { cookie },
      payload: { type: 'webhook', config: { url } },
    });
    expect(channel.statusCode).toBe(201);
  };
  return {
    cookie,
    userId,
    createVehicle,
    createSchedule,
    patchSchedule,
    createDocument,
    patchDocument,
    deleteDocument,
    addWebhook,
  };
}

/** Expires 2026-11-10 with 30 warning days: expiring on NOW (2026-10-22). */
const expiringDocument = {
  type: 'insurance',
  title: 'Seguro',
  expiryDate: '2026-11-10',
  warnDays: 30,
} as const;
/** Expired on NOW: its last valid day was 2026-10-21. */
const expiredDocument = { type: 'inspection', title: 'ITV', expiryDate: '2026-10-21' } as const;
/** Expires 2027-06-01: valid on NOW. */
const validDocument = { type: 'insurance', title: 'Póliza', expiryDate: '2027-06-01' } as const;

const rows = (db: Db) => db.select().from(notifications).orderBy(asc(notifications.title)).all();

/** Disables (an admin's `disabled_at`) or reactivates an account directly in the database. */
const setDisabled = (db: Db, userId: string, disabled: boolean) =>
  db
    .update(user)
    .set({ disabledAt: disabled ? new Date() : null })
    .where(eq(user.id, userId))
    .run();

describe('reminders job scheduling', () => {
  it('validates REMINDERS_ENABLED', () => {
    expect(loadConfig({ NODE_ENV: 'test' }).REMINDERS_ENABLED).toBe(true);
    expect(loadConfig({ NODE_ENV: 'test', REMINDERS_ENABLED: 'false' }).REMINDERS_ENABLED).toBe(false);
    expect(loadConfig({ NODE_ENV: 'test', REMINDERS_ENABLED: '0' }).REMINDERS_ENABLED).toBe(false);
    expect(loadConfig({ NODE_ENV: 'test', REMINDERS_ENABLED: '1' }).REMINDERS_ENABLED).toBe(true);
    expect(() => loadConfig({ NODE_ENV: 'test', REMINDERS_ENABLED: 'yes' })).toThrow(/REMINDERS_ENABLED/);
  });

  it('schedules the job hourly when enabled', async () => {
    const run = vi.fn();
    const job = startRemindersJob({ enabled: true, run, logger: Fastify().log });
    try {
      expect(job).not.toBeNull();
      expect(REMINDERS_CRON).toBe('0 * * * *');
      expect(job?.getPattern()).toBe('0 * * * *');
      expect(job?.isRunning()).toBe(true);
      await job?.trigger();
      expect(run).toHaveBeenCalledTimes(1);
    } finally {
      job?.stop();
    }
    expect(job?.isRunning()).toBe(false);
  });

  it('logs a failing run instead of crashing', async () => {
    const logger = Fastify().log;
    const error = vi.spyOn(logger, 'error').mockImplementation(() => undefined);
    const failure = new Error('boom');
    const job = startRemindersJob({
      enabled: true,
      run: () => {
        throw failure;
      },
      logger,
    });
    try {
      await job?.trigger();
      expect(error).toHaveBeenCalledWith(failure);
    } finally {
      job?.stop();
    }
  });

  it('does not schedule the job when disabled', () => {
    const run = vi.fn();
    expect(startRemindersJob({ enabled: false, run, logger: Fastify().log })).toBeNull();
    expect(run).not.toHaveBeenCalled();
  });
});

describe('runReminders', () => {
  it('notifies due soon and overdue schedules', async () => {
    const { app, db } = await createTestApp();
    const ada = await createUser(app, 'ada@example.com');
    const named = await ada.createVehicle({ name: 'Mi coche' });
    const unnamed = await ada.createVehicle({ make: 'Honda', model: 'Civic' });
    const overdueId = await ada.createSchedule(named, overdueRule);
    const dueSoonId = await ada.createSchedule(unnamed, dueSoonRule);
    await ada.createSchedule(named, okRule);

    expect(await runReminders({ db, now: NOW, dispatcher: createTestDispatcher(db) })).toEqual({
      evaluated: 3,
      created: 2,
      failed: 0,
    });

    expect(rows(db)).toEqual([
      {
        id: expect.any(String),
        userId: ada.userId,
        vehicleId: named,
        type: 'schedule_overdue',
        title: 'Cambio de aceite',
        body: 'Mi coche',
        link: `/vehicles/${named}`,
        dedupeKey: `schedule:${overdueId}:overdue:2025-01-01:10000`,
        readAt: null,
        createdAt: NOW,
      },
      {
        id: expect.any(String),
        userId: ada.userId,
        vehicleId: unnamed,
        type: 'schedule_due_soon',
        title: 'ITV',
        body: 'Honda Civic',
        link: `/vehicles/${unnamed}`,
        dedupeKey: `schedule:${dueSoonId}:due_soon:2025-11-10:`,
        readAt: null,
        createdAt: NOW,
      },
    ]);

    // The owner sees them through the API, unread.
    const list = await app.inject({
      method: 'GET',
      url: '/api/notifications',
      headers: { cookie: ada.cookie },
    });
    expect(list.json()).toMatchObject({ total: 2, unreadCount: 2 });
  });

  it('skips ok schedules', async () => {
    const { app, db } = await createTestApp();
    const ada = await createUser(app, 'ada@example.com');
    const vehicle = await ada.createVehicle();
    await ada.createSchedule(vehicle, okRule);
    // Distance rule far from its due odometer.
    await ada.createSchedule(vehicle, {
      title: 'Neumáticos',
      category: 'tires',
      intervalDistance: 40_000,
      lastDoneDate: '2026-01-01',
      lastDoneOdometer: 20_000,
    });
    db.insert(odometerReadings).values({ vehicleId: vehicle, date: '2026-10-01', value: 25_000 }).run();

    expect(await runReminders({ db, now: NOW, dispatcher: createTestDispatcher(db) })).toEqual({
      evaluated: 2,
      created: 0,
      failed: 0,
    });
    expect(rows(db)).toEqual([]);
  });

  it('skips archived and sold vehicles', async () => {
    const { app, db } = await createTestApp();
    const ada = await createUser(app, 'ada@example.com');
    const archived = await ada.createVehicle();
    const sold = await ada.createVehicle();
    await ada.createSchedule(archived, overdueRule);
    await ada.createSchedule(sold, dueSoonRule);
    const headers = { cookie: ada.cookie };
    for (const [id, payload] of [
      [archived, { archived: true }],
      [sold, { soldAt: '2026-03-01' }],
    ] as const) {
      expect(
        (await app.inject({ method: 'PATCH', url: `/api/vehicles/${id}`, headers, payload })).statusCode,
      ).toBe(200);
    }

    expect(await runReminders({ db, now: NOW, dispatcher: createTestDispatcher(db) })).toEqual({
      evaluated: 0,
      created: 0,
      failed: 0,
    });
    expect(rows(db)).toEqual([]);
  });

  it('skips disabled owners', async () => {
    const { app, db } = await createTestApp();
    const ada = await createUser(app, 'ada@example.com');
    const bob = await createUser(app, 'bob@example.com');
    const adaVehicle = await ada.createVehicle();
    await ada.createSchedule(adaVehicle, overdueRule);
    await ada.createSchedule(adaVehicle, dueSoonRule);
    await bob.createSchedule(await bob.createVehicle(), overdueRule);
    for (const [owner, name] of [
      [ada, 'ada'],
      [bob, 'bob'],
    ] as const) {
      const channel = await app.inject({
        method: 'POST',
        url: '/api/notification-channels',
        headers: { cookie: owner.cookie },
        payload: { type: 'webhook', config: { url: `https://hooks.example.com/${name}` } },
      });
      expect(channel.statusCode).toBe(201);
    }
    setDisabled(db, ada.userId, true);
    const fetch = vi.fn<typeof globalThis.fetch>(async () => new Response(null, { status: 200 }));

    expect(await runReminders({ db, now: NOW, dispatcher: createTestDispatcher(db, fetch) })).toEqual({
      evaluated: 1,
      created: 1,
      failed: 0,
    });
    expect(rows(db)).toMatchObject([{ userId: bob.userId, type: 'schedule_overdue' }]);
    expect(fetch.mock.calls.map(([url]) => String(url))).toEqual(['https://hooks.example.com/bob']);
  });

  it('notifies a reactivated owner on the next run', async () => {
    const { app, db } = await createTestApp();
    const ada = await createUser(app, 'ada@example.com');
    const vehicle = await ada.createVehicle();
    await ada.createSchedule(vehicle, overdueRule);
    await ada.createSchedule(vehicle, dueSoonRule);
    setDisabled(db, ada.userId, true);
    const dispatcher = createTestDispatcher(db);

    expect(await runReminders({ db, now: NOW, dispatcher })).toEqual({ evaluated: 0, created: 0, failed: 0 });
    expect(rows(db)).toEqual([]);

    setDisabled(db, ada.userId, false);
    const later = at('2026-10-22T11:00:00.000Z');
    expect(await runReminders({ db, now: later, dispatcher })).toEqual({
      evaluated: 2,
      created: 2,
      failed: 0,
    });
    expect(rows(db)).toMatchObject([
      { userId: ada.userId, type: 'schedule_overdue', title: 'Cambio de aceite', createdAt: later },
      { userId: ada.userId, type: 'schedule_due_soon', title: 'ITV', createdAt: later },
    ]);
  });

  it("uses the owner's time zone for today", async () => {
    const { app, db } = await createTestApp();
    // 2026-10-22T23:30Z: already 2026-10-23 in Madrid (01:30), still 2026-10-22 in New York (19:30).
    const now = at('2026-10-22T23:30:00.000Z');
    const madrid = await createUser(app, 'ada@example.com', { timezone: 'Europe/Madrid', reminderHour: 0 });
    const newYork = await createUser(app, 'bob@example.com', {
      timezone: 'America/New_York',
      reminderHour: 0,
    });
    // Due exactly on 2026-10-23, without warning days.
    const rule = { ...overdueRule, warnDays: 0, lastDoneDate: '2025-10-23' };
    await madrid.createSchedule(await madrid.createVehicle(), rule);
    await newYork.createSchedule(await newYork.createVehicle(), rule);

    expect(await runReminders({ db, now, dispatcher: createTestDispatcher(db) })).toEqual({
      evaluated: 2,
      created: 1,
      failed: 0,
    });
    expect(rows(db)).toMatchObject([{ userId: madrid.userId, type: 'schedule_overdue' }]);
  });

  describe('deduplication', () => {
    it('does not duplicate notifications when run twice the same day', async () => {
      const { app, db } = await createTestApp();
      const ada = await createUser(app, 'ada@example.com');
      const vehicle = await ada.createVehicle();
      await ada.createSchedule(vehicle, overdueRule);
      await ada.createSchedule(vehicle, dueSoonRule);

      expect(await runReminders({ db, now: NOW, dispatcher: createTestDispatcher(db) })).toEqual({
        evaluated: 2,
        created: 2,
        failed: 0,
      });
      const first = rows(db);
      expect(
        await runReminders({ db, now: at('2026-10-22T18:00:00.000Z'), dispatcher: createTestDispatcher(db) }),
      ).toEqual({ evaluated: 2, created: 0, failed: 0 });
      expect(rows(db)).toEqual(first);
      // Still the same status and period on later days: nothing new either.
      expect(
        await runReminders({ db, now: at('2026-10-24T10:00:00.000Z'), dispatcher: createTestDispatcher(db) }),
      ).toEqual({ evaluated: 2, created: 0, failed: 0 });
      expect(rows(db)).toHaveLength(2);
    });

    it('notifies again when the schedule becomes overdue', async () => {
      const { app, db } = await createTestApp();
      const ada = await createUser(app, 'ada@example.com');
      const scheduleId = await ada.createSchedule(await ada.createVehicle(), dueSoonRule);

      expect((await runReminders({ db, now: NOW, dispatcher: createTestDispatcher(db) })).created).toBe(1);
      // Due on 2026-11-10.
      expect(
        (
          await runReminders({
            db,
            now: at('2026-11-10T10:00:00.000Z'),
            dispatcher: createTestDispatcher(db),
          })
        ).created,
      ).toBe(1);
      expect(rows(db).map((row) => [row.type, row.dedupeKey])).toEqual([
        ['schedule_due_soon', `schedule:${scheduleId}:due_soon:2025-11-10:`],
        ['schedule_overdue', `schedule:${scheduleId}:overdue:2025-11-10:`],
      ]);
    });

    it('notifies again in a new period', async () => {
      const { app, db } = await createTestApp();
      const ada = await createUser(app, 'ada@example.com');
      const vehicle = await ada.createVehicle();
      const scheduleId = await ada.createSchedule(vehicle, overdueRule);

      expect((await runReminders({ db, now: NOW, dispatcher: createTestDispatcher(db) })).created).toBe(1);
      // Done again, but already overdue for the new period too (due 2026-10-01).
      await ada.patchSchedule(vehicle, scheduleId, { lastDoneDate: '2025-10-01', lastDoneOdometer: 20_000 });
      expect((await runReminders({ db, now: NOW, dispatcher: createTestDispatcher(db) })).created).toBe(1);
      // A new odometer alone also starts a new period.
      await ada.patchSchedule(vehicle, scheduleId, { lastDoneOdometer: 21_000 });
      expect((await runReminders({ db, now: NOW, dispatcher: createTestDispatcher(db) })).created).toBe(1);

      expect(
        rows(db)
          .map((row) => row.dedupeKey)
          .sort(),
      ).toEqual([
        `schedule:${scheduleId}:overdue:2025-01-01:10000`,
        `schedule:${scheduleId}:overdue:2025-10-01:20000`,
        `schedule:${scheduleId}:overdue:2025-10-01:21000`,
      ]);
    });

    it('notifies an estimated due soon once, also when the distance warning arrives', async () => {
      const { app, db } = await createTestApp();
      const ada = await createUser(app, 'ada@example.com');
      const vehicle = await ada.createVehicle();
      // 3000 km in 60 days = 50 km/day.
      db.insert(odometerReadings)
        .values([
          { vehicleId: vehicle, date: '2026-08-23', value: 10_000 },
          { vehicleId: vehicle, date: '2026-10-22', value: 13_000 },
        ])
        .run();
      // Due at 14 500: 1500 left (more than warnDistance 1000) → estimated 2026-11-21, within 30 days.
      const scheduleId = await ada.createSchedule(vehicle, {
        title: 'Aceite',
        category: 'oil_change',
        intervalDistance: 4_500,
        warnDays: 30,
        warnDistance: 1_000,
        lastDoneDate: '2026-08-23',
        lastDoneOdometer: 10_000,
      });

      expect((await runReminders({ db, now: NOW, dispatcher: createTestDispatcher(db) })).created).toBe(1);
      expect(rows(db).map((row) => [row.type, row.dedupeKey])).toEqual([
        ['schedule_due_soon', `schedule:${scheduleId}:due_soon:2026-08-23:10000`],
      ]);

      // Now within the distance warning: same period, same key, nothing new.
      db.insert(odometerReadings).values({ vehicleId: vehicle, date: '2026-10-25', value: 13_600 }).run();
      const later = at('2026-10-25T10:00:00.000Z');
      expect(await runReminders({ db, now: later, dispatcher: createTestDispatcher(db) })).toEqual({
        evaluated: 1,
        created: 0,
        failed: 0,
      });

      // The distance is reached: overdue is a new notification.
      db.insert(odometerReadings).values({ vehicleId: vehicle, date: '2026-10-25', value: 14_500 }).run();
      expect((await runReminders({ db, now: later, dispatcher: createTestDispatcher(db) })).created).toBe(1);
      expect(rows(db).map((row) => [row.type, row.dedupeKey])).toEqual([
        ['schedule_due_soon', `schedule:${scheduleId}:due_soon:2026-08-23:10000`],
        ['schedule_overdue', `schedule:${scheduleId}:overdue:2026-08-23:10000`],
      ]);
    });

    it('ignores a duplicated dedupe key on insert', async () => {
      const { app, db } = await createTestApp();
      const ada = await createUser(app, 'ada@example.com');
      const repo = createNotificationsRepository(db);
      const row = (key: string) => ({
        userId: ada.userId,
        type: 'schedule_overdue' as const,
        title: key,
        dedupeKey:
          reminderDedupeKey('s1', 'overdue', { lastDoneDate: '2025-01-01', lastDoneOdometer: null }) + key,
      });

      expect(repo.createMany([row('a')])).toHaveLength(1);
      expect(repo.createMany([row('a')])).toEqual([]);
      const inserted = repo.createMany([row('a'), row('b')]);
      expect(inserted.map((r) => r.title)).toEqual(['b']);
      expect(rows(db).map((r) => r.title)).toEqual(['a', 'b']);
    });
  });

  describe('reminder hour', () => {
    it('hourIn returns the local hour of the time zone', () => {
      expect(hourIn('Europe/Madrid', NOW)).toBe(12);
      expect(hourIn('America/New_York', NOW)).toBe(6);
      expect(hourIn('UTC', at('2026-10-22T00:30:00.000Z'))).toBe(0);
      expect(hourIn('Not/AZone', NOW)).toBe(10);
    });

    it('only evaluates owners whose local hour reached their reminder hour', async () => {
      const { app, db } = await createTestApp();
      // On NOW: 12:00 in Madrid, 06:00 in New York.
      const inTime = await createUser(app, 'ada@example.com', { reminderHour: 12 });
      const later = await createUser(app, 'bob@example.com', { reminderHour: 20 });
      const otherZone = await createUser(app, 'eve@example.com', {
        timezone: 'America/New_York',
        reminderHour: 8,
      });
      for (const user of [inTime, later, otherZone]) {
        await user.createSchedule(await user.createVehicle(), overdueRule);
      }

      expect(await runReminders({ db, now: NOW, dispatcher: createTestDispatcher(db) })).toEqual({
        evaluated: 1,
        created: 1,
        failed: 0,
      });
      expect(rows(db)).toMatchObject([{ userId: inTime.userId }]);
    });

    it('uses the default reminder hour without settings', async () => {
      const { app, db } = await createTestApp();
      const ada = await createUser(app, 'ada@example.com');
      await ada.createSchedule(await ada.createVehicle(), overdueRule);
      db.delete(userSettings).where(eq(userSettings.userId, ada.userId)).run();

      // 07:59 and 08:00 in Madrid.
      expect(
        await runReminders({ db, now: at('2026-10-22T05:59:00.000Z'), dispatcher: createTestDispatcher(db) }),
      ).toEqual({ evaluated: 0, created: 0, failed: 0 });
      expect(
        await runReminders({ db, now: at('2026-10-22T06:00:00.000Z'), dispatcher: createTestDispatcher(db) }),
      ).toEqual({ evaluated: 1, created: 1, failed: 0 });
    });

    it('catches up later the same day', async () => {
      const { app, db } = await createTestApp();
      const ada = await createUser(app, 'ada@example.com', { reminderHour: 8 });
      await ada.createSchedule(await ada.createVehicle(), overdueRule);

      // 07:00, then 17:00 (the 08:00 run was missed), then 18:00 in Madrid.
      expect(
        (
          await runReminders({
            db,
            now: at('2026-10-22T05:00:00.000Z'),
            dispatcher: createTestDispatcher(db),
          })
        ).created,
      ).toBe(0);
      expect(
        (
          await runReminders({
            db,
            now: at('2026-10-22T15:00:00.000Z'),
            dispatcher: createTestDispatcher(db),
          })
        ).created,
      ).toBe(1);
      expect(
        (
          await runReminders({
            db,
            now: at('2026-10-22T16:00:00.000Z'),
            dispatcher: createTestDispatcher(db),
          })
        ).created,
      ).toBe(0);
      expect(rows(db)).toHaveLength(1);
    });
  });

  describe('documents', () => {
    it('notifies expiring and expired documents once', async () => {
      const { app, db } = await createTestApp();
      const ada = await createUser(app, 'ada@example.com');
      const named = await ada.createVehicle({ name: 'Mi coche' });
      const unnamed = await ada.createVehicle({ make: 'Honda', model: 'Civic' });
      const expiringId = await ada.createDocument(named, expiringDocument);
      const expiredId = await ada.createDocument(unnamed, expiredDocument);
      await ada.createDocument(named, validDocument);
      // Undated documents never remind and are not evaluated.
      await ada.createDocument(named, { type: 'registration', title: 'Permiso' });

      expect(await runReminders({ db, now: NOW, dispatcher: createTestDispatcher(db) })).toEqual({
        evaluated: 3,
        created: 2,
        failed: 0,
      });
      expect(rows(db)).toEqual([
        {
          id: expect.any(String),
          userId: ada.userId,
          vehicleId: unnamed,
          type: 'document_expired',
          title: 'ITV',
          body: 'Honda Civic',
          link: `/vehicles/${unnamed}`,
          dedupeKey: `document:${expiredId}:expired:2026-10-21`,
          readAt: null,
          createdAt: NOW,
        },
        {
          id: expect.any(String),
          userId: ada.userId,
          vehicleId: named,
          type: 'document_expiring',
          title: 'Seguro',
          body: 'Mi coche',
          link: `/vehicles/${named}`,
          dedupeKey: `document:${expiringId}:expiring:2026-11-10`,
          readAt: null,
          createdAt: NOW,
        },
      ]);

      // Later runs of the same and the next day do not notify again.
      const later = at('2026-10-23T10:00:00.000Z');
      expect((await runReminders({ db, now: later, dispatcher: createTestDispatcher(db) })).created).toBe(0);
      expect(rows(db)).toHaveLength(2);

      // Once the expiring one is past its date, it is notified as expired.
      const expiredLater = at('2026-11-11T10:00:00.000Z');
      expect(
        (await runReminders({ db, now: expiredLater, dispatcher: createTestDispatcher(db) })).created,
      ).toBe(1);
      expect(rows(db).map((row) => row.dedupeKey)).toContain(`document:${expiringId}:expired:2026-11-10`);
    });

    it("waits for the owner's reminder hour in their time zone", async () => {
      const { app, db } = await createTestApp();
      const eve = await createUser(app, 'eve@example.com', {
        timezone: 'America/New_York',
        reminderHour: 9,
      });
      await eve.createDocument(await eve.createVehicle(), expiringDocument);

      // 08:59 in New York (12:59 UTC): not yet.
      expect(
        await runReminders({ db, now: at('2026-10-22T12:59:00.000Z'), dispatcher: createTestDispatcher(db) }),
      ).toEqual({ evaluated: 0, created: 0, failed: 0 });
      expect(rows(db)).toEqual([]);

      // 09:00 in New York: the expiring document is notified.
      expect(
        await runReminders({ db, now: at('2026-10-22T13:00:00.000Z'), dispatcher: createTestDispatcher(db) }),
      ).toEqual({ evaluated: 1, created: 1, failed: 0 });
      expect(rows(db)).toMatchObject([{ userId: eve.userId, type: 'document_expiring' }]);
    });

    it("sends document notifications through the owner's channels", async () => {
      const { app, db } = await createTestApp();
      const ada = await createUser(app, 'ada@example.com');
      const bob = await createUser(app, 'bob@example.com', { locale: 'en' });
      await ada.createDocument(await ada.createVehicle({ name: 'Mi coche' }), expiringDocument);
      await bob.createDocument(await bob.createVehicle({ name: 'Bob car' }), expiredDocument);
      await ada.addWebhook('https://hooks.example.com/ada');
      await bob.addWebhook('https://hooks.example.com/bob');
      const fetch = vi.fn<typeof globalThis.fetch>(async () => new Response(null, { status: 200 }));

      expect(await runReminders({ db, now: NOW, dispatcher: createTestDispatcher(db, fetch) })).toEqual({
        evaluated: 2,
        created: 2,
        failed: 0,
      });
      const sent = fetch.mock.calls
        .map(([url, init]) => ({ url: String(url), body: JSON.parse(String(init?.body)) }))
        .sort((a, b) => a.url.localeCompare(b.url));
      expect(sent).toEqual([
        {
          url: 'https://hooks.example.com/ada',
          body: expect.objectContaining({
            type: 'document_expiring',
            title: 'Documento a punto de caducar: Seguro',
            body: 'Mi coche',
          }),
        },
        {
          url: 'https://hooks.example.com/bob',
          body: expect.objectContaining({
            type: 'document_expired',
            title: 'Document expired: ITV',
            body: 'Bob car',
          }),
        },
      ]);

      // A deduplicated run sends nothing.
      fetch.mockClear();
      expect(
        (await runReminders({ db, now: NOW, dispatcher: createTestDispatcher(db, fetch) })).created,
      ).toBe(0);
      expect(fetch).not.toHaveBeenCalled();
    });

    it('notifies again after renewing a document', async () => {
      const { app, db } = await createTestApp();
      const ada = await createUser(app, 'ada@example.com');
      const vehicle = await ada.createVehicle();
      const id = await ada.createDocument(vehicle, expiredDocument);
      expect((await runReminders({ db, now: NOW, dispatcher: createTestDispatcher(db) })).created).toBe(1);

      // Editing the title or the warning days does not notify again.
      await ada.patchDocument(vehicle, id, { title: 'ITV 2026', warnDays: 10 });
      expect((await runReminders({ db, now: NOW, dispatcher: createTestDispatcher(db) })).created).toBe(0);

      // Renewed for a year: valid now, so nothing until it is in its warning period again.
      await ada.patchDocument(vehicle, id, { expiryDate: '2027-10-21', warnDays: 30 });
      expect((await runReminders({ db, now: NOW, dispatcher: createTestDispatcher(db) })).created).toBe(0);
      const nextYear = at('2027-10-01T10:00:00.000Z');
      expect((await runReminders({ db, now: nextYear, dispatcher: createTestDispatcher(db) })).created).toBe(
        1,
      );
      expect(rows(db).map((row) => row.dedupeKey)).toEqual([
        `document:${id}:expired:2026-10-21`,
        `document:${id}:expiring:2027-10-21`,
      ]);
    });

    it('skips valid documents, sold or archived vehicles and disabled owners', async () => {
      const { app, db } = await createTestApp();
      const ada = await createUser(app, 'ada@example.com');
      const bob = await createUser(app, 'bob@example.com');
      const active = await ada.createVehicle();
      const archived = await ada.createVehicle();
      const sold = await ada.createVehicle();
      await ada.createDocument(active, validDocument);
      await ada.createDocument(archived, expiredDocument);
      await ada.createDocument(sold, expiringDocument);
      await bob.createDocument(await bob.createVehicle(), expiredDocument);
      const headers = { cookie: ada.cookie };
      for (const [id, payload] of [
        [archived, { archived: true }],
        [sold, { soldAt: '2026-03-01' }],
      ] as const) {
        expect(
          (await app.inject({ method: 'PATCH', url: `/api/vehicles/${id}`, headers, payload })).statusCode,
        ).toBe(200);
      }
      setDisabled(db, bob.userId, true);

      expect(await runReminders({ db, now: NOW, dispatcher: createTestDispatcher(db) })).toEqual({
        evaluated: 1,
        created: 0,
        failed: 0,
      });
      expect(rows(db)).toEqual([]);
    });

    it('keeps the notifications of a deleted document', async () => {
      const { app, db } = await createTestApp();
      const ada = await createUser(app, 'ada@example.com');
      const vehicle = await ada.createVehicle();
      const id = await ada.createDocument(vehicle, expiredDocument);
      expect((await runReminders({ db, now: NOW, dispatcher: createTestDispatcher(db) })).created).toBe(1);

      await ada.deleteDocument(vehicle, id);
      expect(db.select().from(vehicleDocuments).all()).toEqual([]);
      expect(rows(db)).toMatchObject([
        { type: 'document_expired', dedupeKey: `document:${id}:expired:2026-10-21` },
      ]);
      expect(await runReminders({ db, now: NOW, dispatcher: createTestDispatcher(db) })).toEqual({
        evaluated: 0,
        created: 0,
        failed: 0,
      });
    });
  });

  it('bounded readings give the same due status as the full history', async () => {
    const { app, db } = await createTestApp();
    const ada = await createUser(app, 'ada@example.com');
    const recent = await ada.createVehicle();
    const stale = await ada.createVehicle();
    const today = '2026-10-22';
    const since = addDays(today, -AVERAGE_WINDOW_DAYS);
    db.insert(odometerReadings)
      .values([
        // Old readings that the 90-day average ignores, then readings inside the window.
        { vehicleId: recent, date: '2024-01-01', value: 1_000 },
        { vehicleId: recent, date: '2025-06-01', value: 9_000 },
        { vehicleId: recent, date: since, value: 18_000 },
        { vehicleId: recent, date: '2026-09-01', value: 20_000 },
        { vehicleId: recent, date: '2026-10-20', value: 22_000 },
        // Last reading before the window, twice on the same date.
        { vehicleId: stale, date: '2024-05-01', value: 3_000 },
        { vehicleId: stale, date: '2025-03-01', value: 5_000 },
        { vehicleId: stale, date: '2025-03-01', value: 5_100 },
      ])
      .run();
    const distanceRule = { title: 'Aceite', category: 'oil_change', lastDoneDate: '2026-01-01' } as const;
    await ada.createSchedule(recent, { ...distanceRule, intervalDistance: 12_000, lastDoneOdometer: 10_000 });
    await ada.createSchedule(recent, { ...distanceRule, intervalDistance: 30_000, lastDoneOdometer: 10_000 });
    // 1300 left (more than warnDistance) at 45.5 km/day: due soon only by the estimated date.
    await ada.createSchedule(recent, { ...distanceRule, intervalDistance: 13_300, lastDoneOdometer: 10_000 });
    await ada.createSchedule(stale, { ...distanceRule, intervalDistance: 600, lastDoneOdometer: 4_600 });
    await ada.createSchedule(stale, { ...distanceRule, intervalMonths: 24, intervalDistance: 10_000 });

    const vehicles = createVehiclesRepository(db);
    const bounded = vehicles.listRecentReadingsByVehicles([recent, stale], since);
    expect(
      bounded
        .map(({ vehicleId, date, value }) => [vehicleId === recent ? 'recent' : 'stale', date, value])
        .sort(),
    ).toEqual(
      [
        ['recent', '2026-07-24', 18_000],
        ['recent', '2026-09-01', 20_000],
        ['recent', '2026-10-20', 22_000],
        ['stale', '2025-03-01', 5_000],
        ['stale', '2025-03-01', 5_100],
      ].sort(),
    );

    const schedules = db.select().from(maintenanceSchedules).all();
    const dues = schedules.map((rule) => {
      const full = computeScheduleDue(rule, vehicles.listReadings(rule.vehicleId), today);
      const fromBounded = computeScheduleDue(
        rule,
        bounded.filter((reading) => reading.vehicleId === rule.vehicleId),
        today,
      );
      expect(fromBounded).toEqual(full);
      return full;
    });
    // The fixture covers every status, and an estimated date from the recent average.
    expect(new Set(dues.map((due) => due.status))).toEqual(new Set(['ok', 'due_soon', 'overdue']));
    expect(dues.some((due) => due.dueSoonByEstimate)).toBe(true);
  });
});
