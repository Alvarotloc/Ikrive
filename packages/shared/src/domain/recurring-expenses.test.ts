import { describe, expect, it } from 'vitest';
import {
  nextRecurrenceDate,
  pendingRecurrences,
  type RecurrenceRule,
  recurrenceCutoff,
  recurrenceOccurrence,
  recurringExpenseNotification,
  resolveRecurrenceWatermark,
} from './recurring-expenses';

const rule = (overrides: Partial<RecurrenceRule> = {}): RecurrenceRule => ({
  date: '2026-01-15',
  recurrenceMonths: 1,
  recurrenceEndDate: null,
  recurrenceLastDate: null,
  ...overrides,
});

describe('recurring expenses', () => {
  it('computes occurrences from the anchor without month-end drift', () => {
    const series = { date: '2026-01-31', recurrenceMonths: 1 };
    expect([1, 2, 3, 4].map((n) => recurrenceOccurrence(series, n))).toEqual([
      '2026-02-28',
      '2026-03-31',
      '2026-04-30',
      '2026-05-31',
    ]);
    expect(recurrenceOccurrence({ date: '2024-02-29', recurrenceMonths: 12 }, 1)).toBe('2025-02-28');
    expect(recurrenceOccurrence({ date: '2024-02-29', recurrenceMonths: 12 }, 4)).toBe('2028-02-29');
  });

  it('returns the next date after the watermark and within the end date', () => {
    expect(nextRecurrenceDate(rule())).toBe('2026-02-15');
    expect(nextRecurrenceDate(rule({ recurrenceLastDate: '2026-04-15' }))).toBe('2026-05-15');
    expect(nextRecurrenceDate(rule({ recurrenceLastDate: '2026-04-20' }))).toBe('2026-05-15');
    // Interval changed after generating with the old one: first anchor + n * new interval after the watermark.
    expect(nextRecurrenceDate(rule({ recurrenceMonths: 3, recurrenceLastDate: '2026-05-15' }))).toBe(
      '2026-07-15',
    );
    expect(nextRecurrenceDate(rule({ recurrenceMonths: 3, recurrenceLastDate: '2026-07-15' }))).toBe(
      '2026-10-15',
    );
    expect(nextRecurrenceDate(rule({ date: '2026-01-31', recurrenceLastDate: '2026-02-28' }))).toBe(
      '2026-03-31',
    );
    expect(nextRecurrenceDate(rule({ recurrenceEndDate: '2026-02-15' }))).toBe('2026-02-15');
    expect(nextRecurrenceDate(rule({ recurrenceEndDate: '2026-02-14' }))).toBeNull();
    expect(
      nextRecurrenceDate(rule({ recurrenceEndDate: '2026-03-01', recurrenceLastDate: '2026-02-15' })),
    ).toBeNull();
    expect(nextRecurrenceDate(rule({ recurrenceMonths: null }))).toBeNull();
  });

  it('lists pending occurrences up to today, capped', () => {
    expect(pendingRecurrences(rule(), '2026-04-14')).toEqual(['2026-02-15', '2026-03-15']);
    expect(pendingRecurrences(rule(), '2026-04-15')).toEqual(['2026-02-15', '2026-03-15', '2026-04-15']);
    expect(pendingRecurrences(rule({ recurrenceLastDate: '2026-02-15' }), '2026-04-15')).toEqual([
      '2026-03-15',
      '2026-04-15',
    ]);
    expect(pendingRecurrences(rule({ recurrenceEndDate: '2026-03-20' }), '2026-12-15')).toEqual([
      '2026-02-15',
      '2026-03-15',
    ]);
    expect(pendingRecurrences(rule(), '2026-02-14')).toEqual([]);
    expect(pendingRecurrences(rule({ recurrenceMonths: null }), '2030-01-01')).toEqual([]);

    const old = rule({ date: '2020-01-15' });
    const capped = pendingRecurrences(old, '2022-07-15');
    expect(capped).toHaveLength(24);
    expect(capped[0]).toBe('2020-02-15');
    expect(capped[23]).toBe('2022-01-15');
    expect([...capped].sort()).toEqual(capped);
    const rest = pendingRecurrences({ ...old, recurrenceLastDate: capped[23] ?? null }, '2022-07-15');
    expect(rest).toEqual([
      '2022-02-15',
      '2022-03-15',
      '2022-04-15',
      '2022-05-15',
      '2022-06-15',
      '2022-07-15',
    ]);
    expect(pendingRecurrences(old, '2022-07-15', 2)).toEqual(['2020-02-15', '2020-03-15']);
  });

  it('builds the recurring expense notification', () => {
    const vehicle = { id: 'v1', name: null, make: 'Seat', model: 'Ibiza' };
    expect(recurringExpenseNotification({ id: 'e1', title: 'Seguro' }, vehicle, '2026-12-15')).toEqual({
      vehicleId: 'v1',
      type: 'expense_recurring_created',
      title: 'Seguro',
      body: 'Seat Ibiza',
      link: '/vehicles/v1',
      dedupeKey: 'expense_recurring:e1:2026-12-15',
    });
    expect(
      recurringExpenseNotification({ id: 'e1', title: null }, { ...vehicle, name: 'Coche' }, '2026-12-15'),
    ).toMatchObject({ title: 'Coche', body: 'Coche' });
  });

  it('computes the cutoff as the last occurrence strictly before today', () => {
    const today = '2026-12-15';
    expect(recurrenceCutoff({ date: '2026-11-15', recurrenceMonths: 1 }, today)).toBeNull();
    expect(recurrenceCutoff({ date: '2026-09-15', recurrenceMonths: 1 }, today)).toBe('2026-11-15');
    expect(recurrenceCutoff({ date: '2026-09-16', recurrenceMonths: 1 }, today)).toBe('2026-11-16');
    expect(recurrenceCutoff({ date: '2026-12-15', recurrenceMonths: 1 }, today)).toBeNull();
    expect(recurrenceCutoff({ date: '2020-03-10', recurrenceMonths: 12 }, today)).toBe('2026-03-10');
    expect(recurrenceCutoff({ date: '2026-09-15', recurrenceMonths: null }, today)).toBeNull();
  });

  it('resolves the watermark on activation without backfilling', () => {
    const today = '2026-12-15';
    const anchor = { date: '2026-07-15', recurrenceMonths: 1 };
    // Creating a series.
    expect(resolveRecurrenceWatermark(null, anchor, today)).toBe('2026-11-15');
    // From null to a value, with a kept watermark before the cutoff.
    expect(
      resolveRecurrenceWatermark(
        { date: '2026-07-15', recurrenceMonths: null, recurrenceLastDate: '2026-08-15' },
        anchor,
        today,
      ),
    ).toBe('2026-11-15');
    // With a kept watermark after the cutoff (it never goes back).
    expect(
      resolveRecurrenceWatermark(
        { date: '2026-07-15', recurrenceMonths: null, recurrenceLastDate: '2026-12-15' },
        anchor,
        today,
      ),
    ).toBe('2026-12-15');
    // Creating a series whose first occurrence is in the future keeps no watermark.
    expect(resolveRecurrenceWatermark(null, { date: '2026-12-01', recurrenceMonths: 1 }, today)).toBeNull();

    for (const date of ['2026-07-15', '2026-11-15', '2026-03-31']) {
      const created = { date, recurrenceMonths: 1, recurrenceEndDate: null };
      const watermark = resolveRecurrenceWatermark(null, created, today);
      const pending = pendingRecurrences({ ...created, recurrenceLastDate: watermark }, today);
      expect(pending.every((pendingDate) => pendingDate >= today)).toBe(true);
      expect(pending).toEqual(date.endsWith('-15') ? [today] : []);
    }
  });

  it('resolves the watermark when the anchor or interval change', () => {
    const today = '2026-12-15';
    const stored = { date: '2026-07-15', recurrenceMonths: 1, recurrenceLastDate: '2026-11-15' };
    // Interval: cutoff of the new rule is 2026-10-15, before the stored watermark, so it does not go back.
    expect(resolveRecurrenceWatermark(stored, { date: '2026-07-15', recurrenceMonths: 3 }, today)).toBe(
      '2026-11-15',
    );
    const behind = { ...stored, recurrenceLastDate: '2026-08-15' };
    expect(resolveRecurrenceWatermark(behind, { date: '2026-07-15', recurrenceMonths: 2 }, today)).toBe(
      '2026-11-15',
    );
    // Anchor.
    expect(resolveRecurrenceWatermark(behind, { date: '2026-07-20', recurrenceMonths: 1 }, today)).toBe(
      '2026-11-20',
    );
    expect(resolveRecurrenceWatermark(stored, { date: '2026-12-01', recurrenceMonths: 1 }, today)).toBe(
      '2026-11-15',
    );
    // Only the end date or the cost: untouched, even if behind the cutoff.
    expect(resolveRecurrenceWatermark(behind, { date: '2026-07-15', recurrenceMonths: 1 }, today)).toBe(
      '2026-08-15',
    );
    // Removing the recurrence keeps it.
    expect(resolveRecurrenceWatermark(behind, { date: '2026-07-15', recurrenceMonths: null }, today)).toBe(
      '2026-08-15',
    );
    expect(
      resolveRecurrenceWatermark(null, { date: '2026-07-15', recurrenceMonths: null }, today),
    ).toBeNull();
  });
});
