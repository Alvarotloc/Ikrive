import { existsSync, mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Writable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/app';
import { loadConfig } from '../src/config';
import { createDb, runMigrations } from '../src/db/client';
import { expenses, notificationChannels, notifications, user } from '../src/db/schema';
import { runJobCli } from '../src/jobs/cli';
import { BACKUP_FILE_PATTERN } from '../src/lib/backup';
import { signUp } from './helpers';
import { startSmtpServer } from './smtp-server';

/** 12:00 in Madrid on a Thursday: past the default reminder hour. */
const NOW = new Date('2026-10-22T10:00:00.000Z');

/** Collects what is written to it. */
function output() {
  let text = '';
  const stream = new Writable({
    write(chunk, _encoding, callback) {
      text += String(chunk);
      callback();
    },
  });
  return { stream, text: () => text };
}

const envFor = (dataDir: string) => ({
  NODE_ENV: 'test',
  BASE_URL: 'http://localhost:3000',
  DATA_DIR: dataDir,
});

/** Creates a database in a temporary `DATA_DIR` with an admin and an overdue schedule, then closes it. */
async function dataDirWithOverdueSchedule() {
  const dataDir = mkdtempSync(join(tmpdir(), 'ikrive-cli-'));
  const config = loadConfig(envFor(dataDir));
  const db = createDb(join(dataDir, 'ikrive.db'));
  runMigrations(db);
  const app = await buildApp({ config, db });
  const { cookie } = await signUp(app, 'admin@example.com');
  const headers = { cookie };
  const vehicle = await app.inject({
    method: 'POST',
    url: '/api/vehicles',
    headers,
    payload: { make: 'Seat', model: 'León' },
  });
  const schedule = await app.inject({
    method: 'POST',
    url: `/api/vehicles/${(vehicle.json() as { id: string }).id}/schedules`,
    headers,
    payload: {
      title: 'Cambio de aceite',
      category: 'oil_change',
      intervalMonths: 12,
      lastDoneDate: '2025-01-01',
    },
  });
  expect(schedule.statusCode).toBe(201);
  // A monthly expense whose occurrence of NOW (2026-10-22) was not generated yet.
  const expense = await app.inject({
    method: 'POST',
    url: `/api/vehicles/${(vehicle.json() as { id: string }).id}/expenses`,
    headers,
    payload: { date: '2026-09-22', category: 'parking', title: 'Garaje', cost: 80, recurrenceMonths: 1 },
  });
  expect(expense.statusCode).toBe(201);
  db.update(expenses).set({ recurrenceLastDate: null }).run();
  await app.close();
  db.$client.close();
  return dataDir;
}

describe('job CLI', () => {
  it('runs a job against DATA_DIR', async () => {
    const dataDir = await dataDirWithOverdueSchedule();
    const stdout = output();
    const stderr = output();

    const code = await runJobCli(['reminders'], {
      env: envFor(dataDir),
      stdout: stdout.stream,
      stderr: stderr.stream,
      now: NOW,
    });

    expect(code).toBe(0);
    expect(JSON.parse(stdout.text())).toEqual({ job: 'reminders', evaluated: 1, created: 1, failed: 0 });
    expect(stdout.text().endsWith('\n')).toBe(true);
    expect(stderr.text()).toBe('');
    const db = createDb(join(dataDir, 'ikrive.db'));
    try {
      expect(db.select().from(notifications).all()).toMatchObject([
        { type: 'schedule_overdue', title: 'Cambio de aceite' },
      ]);
    } finally {
      db.$client.close();
    }
  });

  it('runs recurring-expenses from the CLI', async () => {
    const dataDir = await dataDirWithOverdueSchedule();
    const stdout = output();
    const stderr = output();

    const code = await runJobCli(['recurring-expenses'], {
      env: envFor(dataDir),
      stdout: stdout.stream,
      stderr: stderr.stream,
      now: NOW,
    });

    expect(code).toBe(0);
    expect(JSON.parse(stdout.text())).toEqual({
      job: 'recurring-expenses',
      evaluated: 1,
      created: 1,
      failed: 0,
    });
    expect(stderr.text()).toBe('');
    const db = createDb(join(dataDir, 'ikrive.db'));
    try {
      expect(
        db
          .select()
          .from(expenses)
          .all()
          .map((row) => row.date),
      ).toEqual(expect.arrayContaining(['2026-09-22', '2026-10-22']));
      expect(db.select().from(notifications).all()).toMatchObject([
        {
          type: 'expense_recurring_created',
          title: 'Garaje',
          dedupeKey: expect.stringMatching(/:2026-10-22$/),
        },
      ]);
    } finally {
      db.$client.close();
    }
  });

  it('runs the backup job against DATA_DIR', async () => {
    const dataDir = await dataDirWithOverdueSchedule();
    const stdout = output();
    const stderr = output();

    const code = await runJobCli(['backup'], {
      env: envFor(dataDir),
      stdout: stdout.stream,
      stderr: stderr.stream,
      now: NOW,
    });

    expect(code).toBe(0);
    expect(JSON.parse(stdout.text())).toMatchObject({
      job: 'backup',
      file: 'ikrive-backup-20261022T100000000Z.zip',
      attachments: 0,
      deleted: 0,
    });
    expect(stderr.text()).toBe('');
    const backups = readdirSync(join(dataDir, 'backups'));
    expect(backups).toEqual(['ikrive-backup-20261022T100000000Z.zip']);
    expect(backups[0]).toMatch(BACKUP_FILE_PATTERN);
  });

  it('rejects an unknown or missing job', async () => {
    for (const args of [['foo'], []]) {
      const dataDir = mkdtempSync(join(tmpdir(), 'ikrive-cli-'));
      const stdout = output();
      const stderr = output();

      const code = await runJobCli(args, {
        env: envFor(dataDir),
        stdout: stdout.stream,
        stderr: stderr.stream,
      });

      expect(code).toBe(1);
      expect(stderr.text()).toBe('Usage: job <reminders|odometer-nudge|backup|recurring-expenses>\n');
      expect(stdout.text()).toBe('');
      expect(existsSync(join(dataDir, 'ikrive.db'))).toBe(false);
    }
  });

  it('fails with an incomplete OIDC configuration', async () => {
    const dataDir = mkdtempSync(join(tmpdir(), 'ikrive-cli-'));
    const stdout = output();
    const run = runJobCli(['reminders'], {
      env: { ...envFor(dataDir), OIDC_ISSUER_URL: 'https://id.example.com' },
      stdout: stdout.stream,
      stderr: output().stream,
    });

    await expect(run).rejects.toThrow(/Invalid configuration[\s\S]*OIDC_CLIENT_ID[\s\S]*OIDC_CLIENT_SECRET/);
    expect(stdout.text()).toBe('');
    expect(existsSync(join(dataDir, 'ikrive.db'))).toBe(false);
  });

  it('sends email channels with the SMTP settings', async () => {
    const smtp = await startSmtpServer();
    const dataDir = await dataDirWithOverdueSchedule();
    const db = createDb(join(dataDir, 'ikrive.db'));
    try {
      const admin = db.select().from(user).get();
      if (!admin) throw new Error('The admin does not exist');
      db.insert(notificationChannels).values({ userId: admin.id, type: 'email', config: {} }).run();
    } finally {
      db.$client.close();
    }
    const stdout = output();

    const code = await runJobCli(['reminders'], {
      env: { ...envFor(dataDir), ...smtp.env },
      stdout: stdout.stream,
      stderr: output().stream,
      now: NOW,
    });

    expect(code).toBe(0);
    expect(JSON.parse(stdout.text())).toEqual({ job: 'reminders', evaluated: 1, created: 1, failed: 0 });
    expect(smtp.mails).toMatchObject([
      { to: ['admin@example.com'], headers: { subject: 'Mantenimiento vencido: Cambio de aceite' } },
    ]);
  });

  it('rejects an incomplete SMTP configuration', async () => {
    const dataDir = mkdtempSync(join(tmpdir(), 'ikrive-cli-'));
    const stdout = output();
    const run = runJobCli(['reminders'], {
      env: { ...envFor(dataDir), SMTP_HOST: 'smtp.example.com' },
      stdout: stdout.stream,
      stderr: output().stream,
    });

    await expect(run).rejects.toThrow(/Invalid configuration[\s\S]*SMTP_FROM is required/);
    expect(stdout.text()).toBe('');
    expect(existsSync(join(dataDir, 'ikrive.db'))).toBe(false);
  });
});
