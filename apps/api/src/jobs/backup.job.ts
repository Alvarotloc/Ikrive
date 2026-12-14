import { Cron } from 'croner';
import type { FastifyBaseLogger } from 'fastify';
import type { Db } from '../db/client';
import { BackupInProgressError, type BackupResult, type BackupSettings, createBackup } from '../lib/backup';
import { createAdminUsersRepository } from '../modules/admin-users/repository';
import type { NotificationDispatcher } from '../modules/notification-channels/dispatcher';
import { createNotificationsRepository } from '../modules/notifications/repository';

/** Longest error message stored as the notification title. */
const TITLE_MAX_LENGTH = 200;

/** One failed backup notification per admin and UTC day: a backup failing in a loop does not flood them. */
export function backupFailedDedupeKey(userId: string, now: Date): string {
  return `backup_failed:${userId}:${now.toISOString().slice(0, 10)}`;
}

const messageOf = (error: unknown) =>
  (error instanceof Error ? error.message : String(error)).slice(0, TITLE_MAX_LENGTH);

/** Tells every active admin, in-app and through their enabled channels, that a backup failed. */
async function notifyAdmins(db: Db, dispatcher: NotificationDispatcher, error: unknown, now: Date) {
  const title = messageOf(error);
  const rows = createAdminUsersRepository(db)
    .listActiveAdminIds()
    .map((userId) => ({
      userId,
      vehicleId: null,
      type: 'backup_failed' as const,
      title,
      body: null,
      link: null,
      dedupeKey: backupFailedDedupeKey(userId, now),
      createdAt: now,
    }));
  // The in-app notifications are stored before any network I/O: a channel cannot undo them.
  const created = createNotificationsRepository(db).createMany(rows);
  await dispatcher.dispatch(created);
}

/**
 * Makes a backup of the instance (see `createBackup`). When it fails, the active admins are notified
 * and the error is thrown again; a backup that does not start because another one is running is not
 * a failure and notifies nobody. Callable without the scheduler (admin trigger, CLI).
 */
export async function runBackup({
  db,
  dispatcher,
  backup,
  now = new Date(),
}: {
  db: Db;
  dispatcher: NotificationDispatcher;
  backup: BackupSettings;
  now?: Date;
}): Promise<BackupResult> {
  try {
    return await createBackup({ sqlite: db.$client, ...backup, now });
  } catch (error) {
    if (error instanceof BackupInProgressError) throw error;
    // The backup error is the one to report, even if telling the admins fails too.
    await notifyAdmins(db, dispatcher, error, now).catch(() => undefined);
    throw error;
  }
}

/** Schedules `run` with `pattern` (`BACKUP_CRON`), or nothing without one. Overlapping runs are skipped. */
export function startBackupJob({
  pattern,
  run,
  logger,
}: {
  pattern: string | undefined;
  run: () => Promise<unknown>;
  logger: FastifyBaseLogger;
}): Cron | null {
  if (!pattern) return null;
  const onError = (error: unknown) => {
    if (error instanceof BackupInProgressError) logger.warn('backup skipped: another backup is running');
    else logger.error(error);
  };
  // Awaiting `run` lets `protect` skip a run while the previous one is still copying.
  return new Cron(pattern, { protect: true, catch: onError }, async () => {
    await run();
  });
}
