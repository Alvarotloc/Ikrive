import { type NotificationDraft, vehicleName } from './reminders';
import { addMonths } from './schedules';

/** Largest recurrence interval of an expense, in months. */
export const RECURRENCE_MAX_MONTHS = 120;
/** Most copies a series creates in one run; the rest wait for the next runs. */
export const RECURRING_EXPENSES_MAX_PER_RUN = 24;

/**
 * Recurrence of an expense: `date` is the anchor, `recurrenceMonths` the interval (null = not a
 * series) and `recurrenceLastDate` the watermark (date of the last occurrence already generated).
 */
export interface RecurrenceRule {
  date: string;
  recurrenceMonths: number | null;
  recurrenceEndDate: string | null;
  recurrenceLastDate: string | null;
}

type Series = Pick<RecurrenceRule, 'date'> & { recurrenceMonths: number };

const monthIndex = (date: string) => {
  const [year, month] = date.split('-').map(Number) as [number, number];
  return year * 12 + month - 1;
};

/**
 * Occurrence n (n >= 1) of a series: always `addMonths(anchor, n * interval)` from the anchor, never
 * chained, so an anchor at the end of the month does not drift (31 Jan -> 28 Feb, 31 Mar, 30 Apr).
 */
export function recurrenceOccurrence(rule: Series, n: number): string {
  return addMonths(rule.date, n * rule.recurrenceMonths);
}

/**
 * Smallest n >= 1 whose occurrence is after `date` (or on it, when `inclusive`). Starts at the
 * occurrence of the same month as `date`, since every earlier one falls in an earlier month.
 */
function firstIndexFrom(rule: Series, date: string, inclusive: boolean): number {
  let n = Math.max(1, Math.floor((monthIndex(date) - monthIndex(rule.date)) / rule.recurrenceMonths));
  for (;;) {
    const occurrence = recurrenceOccurrence(rule, n);
    if (inclusive ? occurrence >= date : occurrence > date) return n;
    n += 1;
  }
}

const isSeries = <T extends Pick<RecurrenceRule, 'recurrenceMonths'>>(
  rule: T,
): rule is T & { recurrenceMonths: number } => rule.recurrenceMonths !== null;

const firstPendingIndex = (rule: RecurrenceRule & { recurrenceMonths: number }) =>
  rule.recurrenceLastDate === null ? 1 : firstIndexFrom(rule, rule.recurrenceLastDate, false);

/** First occurrence after the watermark (n = 1 without it) within the end date; null when there is none or it is not a series. */
export function nextRecurrenceDate(rule: RecurrenceRule): string | null {
  if (!isSeries(rule)) return null;
  const next = recurrenceOccurrence(rule, firstPendingIndex(rule));
  return rule.recurrenceEndDate !== null && next > rule.recurrenceEndDate ? null : next;
}

/**
 * Occurrences after the watermark, up to `today` (included) and the end date, in ascending order and
 * at most `limit` of them.
 */
export function pendingRecurrences(
  rule: RecurrenceRule,
  today: string,
  limit: number = RECURRING_EXPENSES_MAX_PER_RUN,
): string[] {
  if (!isSeries(rule)) return [];
  const last =
    rule.recurrenceEndDate !== null && rule.recurrenceEndDate < today ? rule.recurrenceEndDate : today;
  const dates: string[] = [];
  for (let n = firstPendingIndex(rule); dates.length < limit; n += 1) {
    const occurrence = recurrenceOccurrence(rule, n);
    if (occurrence > last) break;
    dates.push(occurrence);
  }
  return dates;
}

/**
 * Cutoff: last occurrence (n >= 1) strictly before `today` by anchor and interval, ignoring the
 * watermark; null when there is none or it is not a series.
 */
export function recurrenceCutoff(
  rule: Pick<RecurrenceRule, 'date' | 'recurrenceMonths'>,
  today: string,
): string | null {
  if (!isSeries(rule)) return null;
  const n = firstIndexFrom(rule, today, true) - 1;
  return n >= 1 ? recurrenceOccurrence(rule, n) : null;
}

const latest = (a: string | null, b: string | null) => (a === null ? b : b === null ? a : a > b ? a : b);

/**
 * Watermark to store after creating or editing an expense; `previous` is the stored row (null when
 * creating). Activating a recurrence, or changing the anchor or the interval of a series, moves it to
 * `max(stored watermark, cutoff)` so only the occurrences from today on stay pending; any other change
 * (including removing the recurrence) keeps the stored one.
 */
export function resolveRecurrenceWatermark(
  previous: Pick<RecurrenceRule, 'date' | 'recurrenceMonths' | 'recurrenceLastDate'> | null,
  next: Pick<RecurrenceRule, 'date' | 'recurrenceMonths'>,
  today: string,
): string | null {
  const stored = previous?.recurrenceLastDate ?? null;
  if (next.recurrenceMonths === null) return stored;
  const activated = previous === null || previous.recurrenceMonths === null;
  const changed =
    previous !== null && (previous.date !== next.date || previous.recurrenceMonths !== next.recurrenceMonths);
  return activated || changed ? latest(stored, recurrenceCutoff(next, today)) : stored;
}

/** One key per series and occurrence date: a copy is notified once. */
export function recurringExpenseDedupeKey(expenseId: string, date: string): string {
  return `expense_recurring:${expenseId}:${date}`;
}

/**
 * Notice of a copy created by a series for `date`: the expense title (or the vehicle name without
 * one) as title, the vehicle name as body and a link to the vehicle.
 */
export function recurringExpenseNotification(
  expense: { id: string; title: string | null },
  vehicle: { id: string; name: string | null; make: string; model: string },
  date: string,
): NotificationDraft {
  return {
    vehicleId: vehicle.id,
    type: 'expense_recurring_created',
    title: expense.title ?? vehicleName(vehicle),
    body: vehicleName(vehicle),
    link: `/vehicles/${vehicle.id}`,
    dedupeKey: recurringExpenseDedupeKey(expense.id, date),
  };
}
