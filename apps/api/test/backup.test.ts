import { randomBytes } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import Database from 'better-sqlite3';
import { eq } from 'drizzle-orm';
import Fastify from 'fastify';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app';
import { loadConfig } from '../src/config';
import { createDb, type Db, runMigrations } from '../src/db/client';
import { notifications, user } from '../src/db/schema';
import { backupFailedDedupeKey, runBackup, startBackupJob } from '../src/jobs/backup.job';
import { BACKUP_FILE_PATTERN, backupFileName, createBackup } from '../src/lib/backup';
import { openZip } from '../src/lib/zip-reader';
import { createTestApp, createTestDispatcher, signUp } from './helpers';

/** 03:00 UTC on 2026-12-14. */
const NOW = new Date('2026-12-14T03:00:00.000Z');
const MIB = 1024 * 1024;

const created: string[] = [];
afterEach(() => {
  for (const dir of created.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function tempDir(prefix = 'ikrive-backup-') {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  created.push(dir);
  return dir;
}

/** A `DATA_DIR` with a migrated database in a file, as in the image. */
function fileDataDir() {
  const dataDir = tempDir();
  const db = createDb(join(dataDir, 'ikrive.db'));
  runMigrations(db);
  return { dataDir, db };
}

function writeFile(path: string, data: Buffer | string) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, data);
}

const backupsOf = (dataDir: string) => join(dataDir, 'backups');
const listBackups = (dataDir: string) => readdirSync(backupsOf(dataDir)).sort();

/** `uploads` as a regular file: listing it fails, so the backup fails without mocks. */
function breakUploads(dataDir: string) {
  rmSync(join(dataDir, 'uploads'), { recursive: true, force: true });
  writeFileSync(join(dataDir, 'uploads'), 'not a folder');
}

/** Every entry of a zip with its bytes. */
async function readZip(path: string) {
  const zip = await openZip(path, { entries: 1000 });
  try {
    const files = new Map<string, Buffer>();
    for (const [name, entry] of zip.entries) files.set(name, await zip.read(entry, 64 * MIB));
    return files;
  } finally {
    zip.close();
  }
}

/** Writes a valid-looking backup with the given date. */
const oldBackup = (dataDir: string, date: string) =>
  writeFile(join(backupsOf(dataDir), backupFileName(new Date(date))), 'old');

const backupFailedRows = (db: Db) =>
  db.select().from(notifications).where(eq(notifications.type, 'backup_failed')).all();

type TestApp = Awaited<ReturnType<typeof createTestApp>>['app'];

const userIdOf = async (app: TestApp, email: string) => {
  const { response, cookie } = await signUp(app, email);
  return { id: (response.json() as { user: { id: string } }).user.id, cookie };
};

/** The first account is the instance admin; a second admin is disabled and a third user is regular. */
async function adminsAndUser() {
  const { app, db, dataDir } = await createTestApp();
  created.push(dataDir);
  const admin = await userIdOf(app, 'admin@example.com');
  const disabled = await userIdOf(app, 'old-admin@example.com');
  const regular = await userIdOf(app, 'bob@example.com');
  db.update(user).set({ role: 'admin', disabledAt: new Date() }).where(eq(user.id, disabled.id)).run();
  return { app, db, dataDir, admin, disabled, regular };
}

describe('createBackup', () => {
  it('creates a backup with the database and the uploads', async () => {
    const { dataDir, db } = fileDataDir();
    const invoice = randomBytes(2048);
    const photo = randomBytes(1024);
    writeFile(join(dataDir, 'uploads', 'attachments', 'a.pdf'), invoice);
    writeFile(join(dataDir, 'uploads', 'vehicles', 'b.webp'), photo);
    writeFile(join(dataDir, 'tmp', 'import-x.zip'), 'not copied');
    try {
      const result = await createBackup({ sqlite: db.$client, dataDir, retention: 7, now: NOW });

      expect(result).toMatchObject({
        file: 'ikrive-backup-20261214T030000000Z.zip',
        attachments: 2,
        deleted: 0,
      });
      expect(listBackups(dataDir)).toEqual(['ikrive-backup-20261214T030000000Z.zip']);
      const zipPath = join(backupsOf(dataDir), result.file);
      expect(result.sizeBytes).toBe(readFileSync(zipPath).length);
      const entries = await readZip(zipPath);
      expect([...entries.keys()].sort()).toEqual([
        'ikrive.db',
        'uploads/attachments/a.pdf',
        'uploads/vehicles/b.webp',
      ]);
      expect(entries.get('uploads/attachments/a.pdf')).toEqual(invoice);
      expect(entries.get('uploads/vehicles/b.webp')).toEqual(photo);
    } finally {
      db.$client.close();
    }
  });

  it('copies the database while it is being written', async () => {
    const { dataDir, db } = fileDataDir();
    const sqlite = db.$client;
    sqlite.exec('CREATE TABLE backup_probe (id INTEGER PRIMARY KEY, data BLOB NOT NULL)');
    const insert = sqlite.prepare('INSERT INTO backup_probe (data) VALUES (?)');
    sqlite.transaction(() => {
      for (let i = 0; i < 3000; i++) insert.run(randomBytes(1024));
    })();
    let inserts = 0;
    let copying = true;
    const write = () => {
      if (!copying) return;
      insert.run(randomBytes(1024));
      inserts++;
      setImmediate(write);
    };
    try {
      setImmediate(write);
      const result = await createBackup({ sqlite, dataDir, retention: 7, now: NOW });
      copying = false;

      expect(inserts).toBeGreaterThan(0);
      const database = (await readZip(join(backupsOf(dataDir), result.file))).get('ikrive.db');
      expect(database).toBeDefined();
      const copyPath = join(tempDir(), 'copy.db');
      writeFileSync(copyPath, database ?? Buffer.alloc(0));
      const copy = new Database(copyPath);
      try {
        expect(copy.pragma('integrity_check', { simple: true })).toBe('ok');
        const { rows } = copy.prepare('SELECT count(*) AS rows FROM backup_probe').get() as { rows: number };
        expect(rows).toBeGreaterThanOrEqual(3000);
      } finally {
        copy.close();
      }
    } finally {
      copying = false;
      sqlite.close();
    }
  });

  it('keeps only the newest BACKUP_RETENTION backups', async () => {
    const { dataDir, db } = fileDataDir();
    for (const day of ['09', '10', '11', '12']) oldBackup(dataDir, `2026-12-${day}T03:00:00.000Z`);
    writeFile(join(backupsOf(dataDir), 'notes.txt'), 'mine');
    writeFile(join(backupsOf(dataDir), 'ikrive-backup-old.zip.bak'), 'mine too');
    try {
      const result = await createBackup({ sqlite: db.$client, dataDir, retention: 3, now: NOW });

      expect(result.deleted).toBe(2);
      expect(listBackups(dataDir)).toEqual([
        'ikrive-backup-20261211T030000000Z.zip',
        'ikrive-backup-20261212T030000000Z.zip',
        'ikrive-backup-20261214T030000000Z.zip',
        'ikrive-backup-old.zip.bak',
        'notes.txt',
      ]);
    } finally {
      db.$client.close();
    }
  });

  it('cleans up temporaries left by an interrupted backup', async () => {
    const { dataDir, db } = fileDataDir();
    const backups = backupsOf(dataDir);
    writeFile(join(backups, '.ikrive-20261213T030000000Z.db.tmp'), 'half a database');
    writeFile(join(backups, 'ikrive-backup-20261213T030000000Z.zip.partial'), 'half a zip');
    oldBackup(dataDir, '2026-12-12T03:00:00.000Z');
    writeFile(join(backups, 'notes.txt'), 'mine');
    writeFile(join(backups, 'ikrive-backup-old.zip.bak'), 'mine too');
    try {
      await createBackup({ sqlite: db.$client, dataDir, retention: 7, now: NOW });

      expect(listBackups(dataDir)).toEqual([
        'ikrive-backup-20261212T030000000Z.zip',
        'ikrive-backup-20261214T030000000Z.zip',
        'ikrive-backup-old.zip.bak',
        'notes.txt',
      ]);
    } finally {
      db.$client.close();
    }
  });

  it('names the backups by UTC date with milliseconds', () => {
    const name = backupFileName(new Date('2026-01-02T13:04:05.067Z'));
    expect(name).toBe('ikrive-backup-20260102T130405067Z.zip');
    expect(name).toMatch(BACKUP_FILE_PATTERN);
  });
});

describe('runBackup', () => {
  it('leaves no files and keeps old backups when the backup fails', async () => {
    const { dataDir, db } = fileDataDir();
    oldBackup(dataDir, '2026-12-12T03:00:00.000Z');
    oldBackup(dataDir, '2026-12-13T03:00:00.000Z');
    breakUploads(dataDir);
    try {
      await expect(
        runBackup({ db, dispatcher: createTestDispatcher(db), backup: { dataDir, retention: 1 }, now: NOW }),
      ).rejects.toThrow(/ENOTDIR/);

      expect(listBackups(dataDir)).toEqual([
        'ikrive-backup-20261212T030000000Z.zip',
        'ikrive-backup-20261213T030000000Z.zip',
      ]);
    } finally {
      db.$client.close();
    }
  });

  it('notifies the active admins when the backup fails', async () => {
    const { db, dataDir, admin } = await adminsAndUser();
    breakUploads(dataDir);

    await expect(
      runBackup({ db, dispatcher: createTestDispatcher(db), backup: { dataDir, retention: 7 }, now: NOW }),
    ).rejects.toThrow();

    const rows = backupFailedRows(db);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      userId: admin.id,
      type: 'backup_failed',
      vehicleId: null,
      link: null,
      body: null,
      dedupeKey: backupFailedDedupeKey(admin.id, NOW),
    });
    expect(rows[0]?.title).toMatch(/ENOTDIR/);
  });

  it("sends the failed backup notification through the admins' channels", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () => new Response(null, { status: 200 }));
    const { app, db, dataDir, admin } = await adminsAndUser();
    const channel = await app.inject({
      method: 'POST',
      url: '/api/notification-channels',
      headers: { cookie: admin.cookie },
      payload: { type: 'webhook', config: { url: 'https://hooks.example.com/admin' } },
    });
    expect(channel.statusCode).toBe(201);
    breakUploads(dataDir);

    await expect(
      runBackup({
        db,
        dispatcher: createTestDispatcher(db, fetch),
        backup: { dataDir, retention: 7 },
        now: NOW,
      }),
    ).rejects.toThrow();

    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, init] = fetch.mock.calls[0] ?? [];
    expect(String(url)).toBe('https://hooks.example.com/admin');
    const body = JSON.parse(String(init?.body)) as { type: string; title: string; link: string | null };
    expect(body.type).toBe('backup_failed');
    expect(body.title.startsWith('Copia de seguridad fallida: ')).toBe(true);
    expect(body.link).toBeNull();
  });

  it('notifies a failed backup once per admin and day', async () => {
    const { db, dataDir } = await adminsAndUser();
    breakUploads(dataDir);
    const dispatcher = createTestDispatcher(db);
    const run = (now: Date) => runBackup({ db, dispatcher, backup: { dataDir, retention: 7 }, now });

    await expect(run(new Date('2026-12-14T03:00:00.000Z'))).rejects.toThrow();
    await expect(run(new Date('2026-12-14T23:59:59.999Z'))).rejects.toThrow();
    expect(backupFailedRows(db)).toHaveLength(1);

    await expect(run(new Date('2026-12-15T00:00:00.000Z'))).rejects.toThrow();
    expect(backupFailedRows(db)).toHaveLength(2);
  });
});

describe('backup job scheduling', () => {
  it('does not schedule the backup without BACKUP_CRON', () => {
    const run = vi.fn(async () => undefined);
    expect(startBackupJob({ pattern: undefined, run, logger: Fastify().log })).toBeNull();
    expect(run).not.toHaveBeenCalled();
  });

  it('schedules the backup with BACKUP_CRON', () => {
    const job = startBackupJob({ pattern: '0 3 * * *', run: async () => undefined, logger: Fastify().log });
    try {
      expect(job).not.toBeNull();
      expect(job?.getPattern()).toBe('0 3 * * *');
      expect(job?.isRunning()).toBe(true);
    } finally {
      job?.stop();
    }
  });

  it('runs the next backup normally after a failed one', async () => {
    const { dataDir, db } = fileDataDir();
    const logger = Fastify().log;
    const error = vi.spyOn(logger, 'error').mockImplementation(() => undefined);
    const dispatcher = createTestDispatcher(db);
    const job = startBackupJob({
      pattern: '0 3 * * *',
      run: () => runBackup({ db, dispatcher, backup: { dataDir, retention: 7 } }),
      logger,
    });
    try {
      breakUploads(dataDir);
      await job?.trigger();
      expect(error).toHaveBeenCalledTimes(1);
      expect(listBackups(dataDir)).toEqual([]);

      rmSync(join(dataDir, 'uploads'));
      await job?.trigger();
      expect(error).toHaveBeenCalledTimes(1);
      const backups = listBackups(dataDir);
      expect(backups).toHaveLength(1);
      expect(backups[0]).toMatch(BACKUP_FILE_PATTERN);
    } finally {
      job?.stop();
      db.$client.close();
    }
  });

  it('skips a scheduled backup while another one is running', async () => {
    const { dataDir, db } = fileDataDir();
    const logger = Fastify().log;
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    const error = vi.spyOn(logger, 'error').mockImplementation(() => undefined);
    const dispatcher = createTestDispatcher(db);
    const job = startBackupJob({
      pattern: '0 3 * * *',
      run: () => runBackup({ db, dispatcher, backup: { dataDir, retention: 7 } }),
      logger,
    });
    try {
      const first = createBackup({ sqlite: db.$client, dataDir, retention: 7, now: NOW });
      await job?.trigger();
      await first;

      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn).toHaveBeenCalledWith('backup skipped: another backup is running');
      expect(error).not.toHaveBeenCalled();
      expect(listBackups(dataDir)).toEqual([backupFileName(NOW)]);
      expect(backupFailedRows(db)).toEqual([]);
    } finally {
      job?.stop();
      db.$client.close();
    }
  });
});

describe('restoring a backup', () => {
  const pdf = Buffer.from(
    '%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n',
  );

  async function appOn(dataDir: string) {
    const config = loadConfig({ NODE_ENV: 'test', BASE_URL: 'http://localhost:3000', DATA_DIR: dataDir });
    const db = createDb(join(dataDir, 'ikrive.db'));
    runMigrations(db);
    const app = await buildApp({ config, db });
    return { app, db };
  }

  it('restores a backup into an empty DATA_DIR', async () => {
    const source = tempDir();
    const { app, db } = await appOn(source);
    const { cookie } = await signUp(app);
    const headers = { cookie };
    const vehicle = await app.inject({
      method: 'POST',
      url: '/api/vehicles',
      headers,
      payload: { make: 'Seat', model: 'León', name: 'Coche' },
    });
    expect(vehicle.statusCode).toBe(201);
    const vehicleId = (vehicle.json() as { id: string }).id;
    const record = await app.inject({
      method: 'POST',
      url: `/api/vehicles/${vehicleId}/maintenance`,
      headers,
      payload: { date: '2025-05-10', category: 'oil_change', title: 'Cambio de aceite' },
    });
    expect(record.statusCode).toBe(201);
    const base = `/api/vehicles/${vehicleId}/maintenance/${(record.json() as { id: string }).id}/attachments`;
    const boundary = '----ikrive-test-boundary';
    const upload = await app.inject({
      method: 'POST',
      url: base,
      headers: { ...headers, 'content-type': `multipart/form-data; boundary=${boundary}` },
      payload: Buffer.concat([
        Buffer.from(
          `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="factura.pdf"\r\nContent-Type: application/pdf\r\n\r\n`,
        ),
        pdf,
        Buffer.from(`\r\n--${boundary}--\r\n`),
      ]),
    });
    expect(upload.statusCode).toBe(201);
    const attachmentUrl = `${base}/${(upload.json() as { id: string }).id}`;
    const vehicleBefore = (
      await app.inject({ method: 'GET', url: `/api/vehicles/${vehicleId}`, headers })
    ).json();

    const result = await createBackup({ sqlite: db.$client, dataDir: source, retention: 7 });
    await app.close();
    db.$client.close();

    const target = tempDir();
    for (const [name, data] of await readZip(join(backupsOf(source), result.file))) {
      writeFile(join(target, name), data);
    }
    expect(existsSync(join(target, 'backups'))).toBe(false);
    const restored = await appOn(target);
    try {
      const vehicleAfter = await restored.app.inject({
        method: 'GET',
        url: `/api/vehicles/${vehicleId}`,
        headers,
      });
      expect(vehicleAfter.statusCode).toBe(200);
      expect(vehicleAfter.json()).toEqual(vehicleBefore);
      const download = await restored.app.inject({ method: 'GET', url: attachmentUrl, headers });
      expect(download.statusCode).toBe(200);
      expect(download.rawPayload).toEqual(pdf);
    } finally {
      await restored.app.close();
      restored.db.$client.close();
    }
  });
});
