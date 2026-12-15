import { JOB_NAMES, type JobName, type JobRunSummary } from '@ikrive/shared';
import type { Db } from '../db/client';
import type { BackupSettings } from '../lib/backup';
import type { NotificationDispatcher } from '../modules/notification-channels/dispatcher';
import { runBackup } from './backup.job';
import { runOdometerNudge } from './odometer-nudge.job';
import { runRecurringExpenses } from './recurring-expenses.job';
import { runReminders } from './reminders.job';

export interface JobDeps {
  db: Db;
  dispatcher: NotificationDispatcher;
  /** Where the backup job writes and how many backups it keeps. */
  backup: BackupSettings;
  now?: Date;
}

/** Each job returns its own variant of the summary. */
const JOBS: { [N in JobName]: (deps: JobDeps) => Promise<JobRunSummary & { job: N }> } = {
  reminders: async (deps) => ({ job: 'reminders', ...(await runReminders(deps)) }),
  'odometer-nudge': async (deps) => ({ job: 'odometer-nudge', ...(await runOdometerNudge(deps)) }),
  backup: async (deps) => ({ job: 'backup', ...(await runBackup(deps)) }),
  'recurring-expenses': async (deps) => ({
    job: 'recurring-expenses',
    ...(await runRecurringExpenses(deps)),
  }),
};

export function isJobName(name: string): name is JobName {
  return (JOB_NAMES as readonly string[]).includes(name);
}

/**
 * Runs a job by name with the same rules as the scheduler (used by the admin endpoint and the CLI
 * script). The only place that maps job names to their functions.
 */
export function runJob(name: JobName, deps: JobDeps): Promise<JobRunSummary> {
  return JOBS[name](deps);
}
