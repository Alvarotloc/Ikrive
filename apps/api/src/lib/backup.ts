import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, readdir, rename, rm, stat } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';
import type Database from 'better-sqlite3';
import { ZipFile } from 'yazl';
import { ConflictError } from './errors';

/** Where the backups go and how many of them are kept. */
export interface BackupSettings {
  dataDir: string;
  retention: number;
}

/** A finished backup: zip name (without path), its size, files of `uploads/` and backups deleted by the retention. */
export interface BackupResult {
  file: string;
  sizeBytes: number;
  attachments: number;
  deleted: number;
}

/** A finished backup; the name sorts by date (UTC, with milliseconds). */
export const BACKUP_FILE_PATTERN = /^ikrive-backup-\d{8}T\d{9}Z\.zip$/;

/** Temporaries of an attempt: the database snapshot and the zip being written. */
export const BACKUP_TEMP_PATTERN = /^(\.ikrive-.*\.db\.tmp|ikrive-backup-.*\.zip\.partial)$/;

/** The database entry of the zip: extracted into an empty `DATA_DIR`, it is the instance's database. */
const DATABASE_ENTRY = 'ikrive.db';

/** Another backup is running in this process; it is not a failed backup. */
export class BackupInProgressError extends ConflictError {
  constructor() {
    super('A backup is already running');
  }
}

/** `2026-12-14T03:00:00.000Z` → `20261214T030000000Z`. */
const stampOf = (now: Date) => now.toISOString().replace(/[-:.]/g, '');

export function backupFileName(now: Date): string {
  return `ikrive-backup-${stampOf(now)}.zip`;
}

/** Only one backup at a time in the process (scheduled or manual). */
let running = false;

/** Files of `uploads/` as zip paths (`attachments/…`), sorted; a missing folder counts as empty. */
async function listUploads(uploadsDir: string): Promise<string[]> {
  const entries = await readdir(uploadsDir, { recursive: true, withFileTypes: true }).catch((error) => {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  });
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => relative(uploadsDir, join(entry.parentPath, entry.name)).split(sep).join('/'))
    .sort();
}

/**
 * Writes the zip: the database snapshot (compressed) and then every upload as stored (photos and
 * PDFs are already compressed). Rejects on the first read or write error.
 */
async function writeZip(target: string, files: { path: string; name: string; compress: boolean }[]) {
  const zip = new ZipFile();
  const output = createWriteStream(target);
  const written = pipeline(zip.outputStream, output);
  // yazl reports open and read errors on the zip itself: destroying the output fails the pipeline.
  const fail = (error: Error) => output.destroy(error);
  zip.on('error', fail);
  // yazl asks for the next stream when the previous one ends, but its descriptor is only released on
  // `close`: waiting for it keeps at most one file open at a time.
  let previousClosed = Promise.resolve();
  for (const { path, name, compress } of files) {
    zip.addReadStreamLazy(name, { compress }, (callback) => {
      previousClosed = previousClosed.then(
        () =>
          new Promise<void>((resolve) => {
            const file = createReadStream(path);
            file.once('close', resolve);
            file.once('error', fail);
            callback(null, file);
          }),
      );
    });
  }
  zip.end();
  await written;
}

/** Deletes the oldest backups so that only the newest `retention` remain; other files are left alone. */
async function applyRetention(backupsDir: string, retention: number): Promise<number> {
  const backups = (await readdir(backupsDir)).filter((name) => BACKUP_FILE_PATTERN.test(name)).sort();
  const old = backups.slice(0, Math.max(0, backups.length - retention));
  for (const name of old) await rm(join(backupsDir, name));
  return old.length;
}

/**
 * Copies the database (SQLite online backup: consistent while the server writes, without blocking
 * the event loop) and `uploads/` into `DATA_DIR/backups/ikrive-backup-<stamp>.zip`. The zip is
 * written as `.partial` and renamed when complete; on failure the attempt's files are removed, the
 * retention is not applied and the error is thrown. Throws `BackupInProgressError` without touching
 * the disk when another backup of this process is running.
 */
export async function createBackup({
  sqlite,
  dataDir,
  retention,
  now = new Date(),
}: BackupSettings & { sqlite: Database.Database; now?: Date }): Promise<BackupResult> {
  // Taken before the first `await`: two calls in the same tick cannot both get it.
  if (running) throw new BackupInProgressError();
  running = true;
  try {
    const backupsDir = join(dataDir, 'backups');
    const file = backupFileName(now);
    const snapshot = join(backupsDir, `.ikrive-${stampOf(now)}.db.tmp`);
    const partial = join(backupsDir, `${file}.partial`);
    try {
      await mkdir(backupsDir, { recursive: true });
      // Left by an attempt that was cut short (the process stopped in the middle of a backup).
      for (const name of await readdir(backupsDir)) {
        if (BACKUP_TEMP_PATTERN.test(name)) await rm(join(backupsDir, name), { force: true });
      }
      await sqlite.backup(snapshot);
      const uploadsDir = join(dataDir, 'uploads');
      const uploads = await listUploads(uploadsDir);
      await writeZip(partial, [
        { path: snapshot, name: DATABASE_ENTRY, compress: true },
        ...uploads.map((name) => ({
          path: join(uploadsDir, name),
          name: `uploads/${name}`,
          compress: false,
        })),
      ]);
      const { size } = await stat(partial);
      await rename(partial, join(backupsDir, file));
      await rm(snapshot, { force: true });
      const deleted = await applyRetention(backupsDir, retention);
      return { file, sizeBytes: size, attachments: uploads.length, deleted };
    } catch (error) {
      // Best effort: the original error is the one worth reporting.
      await Promise.allSettled([rm(snapshot, { force: true }), rm(partial, { force: true })]);
      throw error;
    }
  } finally {
    running = false;
  }
}
