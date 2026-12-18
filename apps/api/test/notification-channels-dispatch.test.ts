import { eq } from 'drizzle-orm';
import { describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../src/config';
import type { Db } from '../src/db/client';
import { notificationChannels, notifications, user } from '../src/db/schema';
import { runReminders } from '../src/jobs/reminders.job';
import { createMailer } from '../src/lib/mailer';
import { createTestApp, createTestDispatcher, signUp } from './helpers';
import { startSmtpServer } from './smtp-server';

type TestApp = Awaited<ReturnType<typeof createTestApp>>['app'];

/** 12:00 in Madrid: past the default reminder hour. */
const NOW = new Date('2026-10-22T10:00:00.000Z');

/** Signs up a user with an overdue schedule on «name» and returns a helper to add channels. */
async function userWithOverdueSchedule(app: TestApp, email: string, name: string, locale = 'es') {
  const { response, cookie } = await signUp(app, email);
  const headers = { cookie };
  await app.inject({ method: 'PATCH', url: '/api/settings', headers, payload: { locale } });
  const vehicle = await app.inject({
    method: 'POST',
    url: '/api/vehicles',
    headers,
    payload: { make: 'Seat', model: 'León', name },
  });
  const vehicleId = (vehicle.json() as { id: string }).id;
  const schedule = await app.inject({
    method: 'POST',
    url: `/api/vehicles/${vehicleId}/schedules`,
    headers,
    payload: {
      title: 'Cambio de aceite',
      category: 'oil_change',
      intervalMonths: 12,
      lastDoneDate: '2025-01-01',
    },
  });
  expect(schedule.statusCode).toBe(201);

  const addChannel = async (payload: object) => {
    const created = await app.inject({ method: 'POST', url: '/api/notification-channels', headers, payload });
    expect(created.statusCode).toBe(201);
    return (created.json() as { id: string }).id;
  };
  return { userId: (response.json() as { user: { id: string } }).user.id, vehicleId, addChannel };
}

const webhook = (url: string, enabled = true) => ({ type: 'webhook', enabled, config: { url } });

/** Answers 200 except for the URLs in `failures` (a status, or a network error). */
function fakeFetch(failures: Record<string, number | Error> = {}) {
  return vi.fn<typeof globalThis.fetch>(async (input) => {
    const failure = failures[String(input)];
    if (failure instanceof Error) throw failure;
    return new Response(null, { status: failure ?? 200 });
  });
}

const sentUrls = (fetch: ReturnType<typeof fakeFetch>) => fetch.mock.calls.map(([url]) => String(url)).sort();
const sentBody = (fetch: ReturnType<typeof fakeFetch>, url: string) =>
  JSON.parse(String(fetch.mock.calls.find(([u]) => String(u) === url)?.[1]?.body));
const lastError = (db: Db, id: string) =>
  db.select().from(notificationChannels).where(eq(notificationChannels.id, id)).get()?.lastError;

const mailerFor = (env: Record<string, string>) =>
  createMailer(loadConfig({ NODE_ENV: 'test', ...env }).SMTP);
const email = { type: 'email', config: {} };

describe('sending notifications through channels', () => {
  it("sends new notifications through the owner's enabled channels", async () => {
    const { app, db } = await createTestApp();
    const ada = await userWithOverdueSchedule(app, 'ada@example.com', 'Coche de Ada');
    const bob = await userWithOverdueSchedule(app, 'bob@example.com', "Bob's car", 'en');
    await ada.addChannel(webhook('https://hooks.example.com/ada'));
    await ada.addChannel({ type: 'ntfy', config: { serverUrl: 'https://ntfy.sh', topic: 'ada' } });
    await bob.addChannel(webhook('https://hooks.example.com/bob'));
    const fetch = fakeFetch();

    expect(await runReminders({ db, now: NOW, dispatcher: createTestDispatcher(db, fetch) })).toEqual({
      evaluated: 2,
      created: 2,
      failed: 0,
    });

    expect(sentUrls(fetch)).toEqual([
      'https://hooks.example.com/ada',
      'https://hooks.example.com/bob',
      'https://ntfy.sh/',
    ]);
    expect(sentBody(fetch, 'https://hooks.example.com/ada')).toEqual({
      event: 'notification',
      type: 'schedule_overdue',
      title: 'Mantenimiento vencido: Cambio de aceite',
      body: 'Coche de Ada',
      link: `http://localhost:3000/vehicles/${ada.vehicleId}`,
      createdAt: NOW.toISOString(),
    });
    expect(sentBody(fetch, 'https://ntfy.sh/')).toMatchObject({ topic: 'ada', message: 'Coche de Ada' });
    expect(sentBody(fetch, 'https://hooks.example.com/bob')).toMatchObject({
      title: 'Maintenance overdue: Cambio de aceite',
      body: "Bob's car",
      link: `http://localhost:3000/vehicles/${bob.vehicleId}`,
    });
  });

  it('skips disabled channels', async () => {
    const { app, db } = await createTestApp();
    const ada = await userWithOverdueSchedule(app, 'ada@example.com', 'Coche');
    await ada.addChannel(webhook('https://hooks.example.com/off', false));
    await ada.addChannel(webhook('https://hooks.example.com/on'));
    const fetch = fakeFetch();

    await runReminders({ db, now: NOW, dispatcher: createTestDispatcher(db, fetch) });

    expect(sentUrls(fetch)).toEqual(['https://hooks.example.com/on']);
  });

  it('does not resend deduplicated notifications', async () => {
    const { app, db } = await createTestApp();
    const ada = await userWithOverdueSchedule(app, 'ada@example.com', 'Coche');
    await ada.addChannel(webhook('https://hooks.example.com/ada'));
    const fetch = fakeFetch();
    const dispatcher = createTestDispatcher(db, fetch);

    expect((await runReminders({ db, now: NOW, dispatcher })).created).toBe(1);
    expect(fetch).toHaveBeenCalledOnce();
    expect((await runReminders({ db, now: NOW, dispatcher })).created).toBe(0);
    expect(fetch).toHaveBeenCalledOnce();
  });

  it('a failing channel stores last_error and does not stop the rest', async () => {
    const { app, db } = await createTestApp();
    const ada = await userWithOverdueSchedule(app, 'ada@example.com', 'Coche');
    const failing = await ada.addChannel(webhook('https://down.example.com/hook'));
    const working = await ada.addChannel(webhook('https://hooks.example.com/ada'));
    const fetch = fakeFetch({
      'https://down.example.com/hook': new TypeError('fetch failed', {
        cause: new Error('connect ECONNREFUSED'),
      }),
    });

    await expect(
      runReminders({ db, now: NOW, dispatcher: createTestDispatcher(db, fetch) }),
    ).resolves.toEqual({
      evaluated: 1,
      created: 1,
      failed: 1,
    });

    expect(db.select().from(notifications).where(eq(notifications.userId, ada.userId)).all()).toHaveLength(1);
    expect(sentUrls(fetch)).toEqual(['https://down.example.com/hook', 'https://hooks.example.com/ada']);
    expect(lastError(db, failing)).toBe('fetch failed: connect ECONNREFUSED');
    expect(lastError(db, working)).toBeNull();
  });

  it('counts failed sends', async () => {
    const { app, db } = await createTestApp();
    const ada = await userWithOverdueSchedule(app, 'ada@example.com', 'Coche');
    await ada.addChannel(webhook('https://down.example.com/hook'));
    await ada.addChannel(webhook('https://hooks.example.com/ada'));
    const fetch = fakeFetch({ 'https://down.example.com/hook': 503 });

    expect(await runReminders({ db, now: NOW, dispatcher: createTestDispatcher(db, fetch) })).toEqual({
      evaluated: 1,
      created: 1,
      failed: 1,
    });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('counts no failed sends without channels', async () => {
    const { app, db } = await createTestApp();
    await userWithOverdueSchedule(app, 'ada@example.com', 'Coche');
    const fetch = fakeFetch();

    expect(await runReminders({ db, now: NOW, dispatcher: createTestDispatcher(db, fetch) })).toEqual({
      evaluated: 1,
      created: 1,
      failed: 0,
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('a successful send clears last_error', async () => {
    const { app, db } = await createTestApp();
    const ada = await userWithOverdueSchedule(app, 'ada@example.com', 'Coche');
    const id = await ada.addChannel(webhook('https://hooks.example.com/ada'));
    db.update(notificationChannels)
      .set({ lastError: 'HTTP 502' })
      .where(eq(notificationChannels.id, id))
      .run();

    await runReminders({ db, now: NOW, dispatcher: createTestDispatcher(db, fakeFetch()) });

    expect(lastError(db, id)).toBeNull();
  });

  it('does not send to the channels of disabled users', async () => {
    const { app, db } = await createTestApp();
    const ada = await userWithOverdueSchedule(app, 'ada@example.com', 'Coche de Ada');
    const bob = await userWithOverdueSchedule(app, 'bob@example.com', "Bob's car");
    const adaChannel = await ada.addChannel(webhook('https://hooks.example.com/ada'));
    await bob.addChannel(webhook('https://hooks.example.com/bob'));
    // Both notifications exist; then Ada is disabled before they are dispatched.
    await runReminders({ db, now: NOW, dispatcher: createTestDispatcher(db, fakeFetch()) });
    const created = db.select().from(notifications).all();
    expect(created.map((row) => row.userId).sort()).toEqual([ada.userId, bob.userId].sort());
    db.update(notificationChannels)
      .set({ lastError: 'HTTP 502' })
      .where(eq(notificationChannels.id, adaChannel))
      .run();
    db.update(user).set({ disabledAt: new Date() }).where(eq(user.id, ada.userId)).run();
    const fetch = fakeFetch();

    expect(await createTestDispatcher(db, fetch).dispatch(created)).toEqual({ sent: 1, failed: 0 });

    expect(sentUrls(fetch)).toEqual(['https://hooks.example.com/bob']);
    expect(lastError(db, adaChannel)).toBe('HTTP 502');
  });

  it('mails each notification to the account address in its language', async () => {
    const smtp = await startSmtpServer();
    const { app, db } = await createTestApp(smtp.env);
    const ada = await userWithOverdueSchedule(app, 'ada@example.com', 'Coche de Ada');
    const bob = await userWithOverdueSchedule(app, 'bob@example.com', "Bob's car", 'en');
    await ada.addChannel(email);
    await bob.addChannel(email);
    const dispatcher = createTestDispatcher(db, fakeFetch(), mailerFor(smtp.env));

    expect(await runReminders({ db, now: NOW, dispatcher })).toEqual({ evaluated: 2, created: 2, failed: 0 });

    const mailTo = (address: string) => smtp.mails.filter((mail) => mail.to.includes(address));
    expect(smtp.mails).toHaveLength(2);
    expect(mailTo('ada@example.com')).toMatchObject([
      {
        to: ['ada@example.com'],
        headers: { subject: 'Mantenimiento vencido: Cambio de aceite' },
        text: `Coche de Ada\n\nhttp://localhost:3000/vehicles/${ada.vehicleId}`,
      },
    ]);
    expect(mailTo('bob@example.com')).toMatchObject([
      {
        to: ['bob@example.com'],
        headers: { subject: 'Maintenance overdue: Cambio de aceite' },
        text: `Bob's car\n\nhttp://localhost:3000/vehicles/${bob.vehicleId}`,
      },
    ]);

    // The address is not stored in the channel: the next mails go to the new one. One mail per notification.
    db.update(user).set({ email: 'ada@example.net' }).where(eq(user.id, ada.userId)).run();
    const [created] = db.select().from(notifications).where(eq(notifications.userId, ada.userId)).all();
    if (!created) throw new Error('No notification was created');
    expect(await dispatcher.dispatch([created, { ...created, title: 'Frenos' }])).toEqual({
      sent: 2,
      failed: 0,
    });
    expect(mailTo('ada@example.com')).toHaveLength(1);
    expect(mailTo('ada@example.net').map((mail) => mail.headers.subject)).toEqual([
      'Mantenimiento vencido: Cambio de aceite',
      'Mantenimiento vencido: Frenos',
    ]);
  });

  it('a failing email channel does not stop the others', async () => {
    const smtp = await startSmtpServer({ replies: { rcpt: '550 5.7.1 Relaying denied' } });
    for (const [mailer, error] of [
      [mailerFor(smtp.env), 'SMTP 550 5.7.1'],
      [null, 'SMTP is not configured on this server'],
    ] as const) {
      const { app, db } = await createTestApp(smtp.env);
      const ada = await userWithOverdueSchedule(app, 'ada@example.com', 'Coche');
      const failing = await ada.addChannel(email);
      const working = await ada.addChannel(webhook('https://hooks.example.com/ada'));
      const fetch = fakeFetch();

      expect(
        await runReminders({ db, now: NOW, dispatcher: createTestDispatcher(db, fetch, mailer) }),
      ).toEqual({ evaluated: 1, created: 1, failed: 1 });

      expect(sentUrls(fetch)).toEqual(['https://hooks.example.com/ada']);
      expect(lastError(db, failing)).toBe(error);
      expect(lastError(db, working)).toBeNull();
    }
    expect(smtp.mails).toEqual([]);
  });
});
