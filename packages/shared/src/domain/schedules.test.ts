import { describe, expect, it } from 'vitest';
import {
  addDays,
  addMonths,
  averageDailyDistance,
  computeScheduleDue,
  hasIntervalAfterUpdate,
  type ScheduleRule,
  scheduleDefaults,
  scheduleLastDoneUpdate,
} from './schedules';

const today = '2026-06-30';

/** 2400 km in the 80 days before today (30 km/day), plus a reading outside the window. */
const readings = [
  { date: '2026-01-01', value: 5_000 },
  { date: '2026-04-11', value: 10_000 },
  { date: '2026-06-30', value: 12_400 },
];

const rule = (overrides: Partial<ScheduleRule>): ScheduleRule => ({
  intervalMonths: null,
  intervalDistance: null,
  warnDays: 30,
  warnDistance: 1000,
  lastDoneDate: '2026-01-15',
  lastDoneOdometer: 10_000,
  ...overrides,
});

describe('date helpers', () => {
  it('addMonths clamps to the end of the month', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2024-01-31', 1)).toBe('2024-02-29');
    expect(addMonths('2026-03-31', 1)).toBe('2026-04-30');
    expect(addMonths('2025-11-15', 3)).toBe('2026-02-15');
    expect(addMonths('2026-05-31', 12)).toBe('2027-05-31');
  });

  it('adds and subtracts days', () => {
    expect(addDays('2026-02-27', 2)).toBe('2026-03-01');
    expect(addDays('2026-03-29', 1)).toBe('2026-03-30');
    expect(addDays('2026-06-30', -90)).toBe('2026-04-01');
  });
});

describe('averageDailyDistance', () => {
  it('averages the distance of the last 90 days', () => {
    expect(averageDailyDistance(readings, today)).toBe(30);
    // The window starts 90 days before today, both ends included.
    expect(
      averageDailyDistance(
        [
          { date: '2026-04-01', value: 1_000 },
          { date: '2026-06-30', value: 10_000 },
        ],
        today,
      ),
    ).toBe(100);
  });

  it('returns a null average without enough data', () => {
    expect(averageDailyDistance([], today)).toBeNull();
    expect(averageDailyDistance([{ date: '2026-06-01', value: 10_000 }], today)).toBeNull();
    // Less than 30 days between the first and the last reading.
    expect(
      averageDailyDistance(
        [
          { date: '2026-06-10', value: 10_000 },
          { date: '2026-06-30', value: 11_000 },
        ],
        today,
      ),
    ).toBeNull();
    // No distance driven.
    expect(
      averageDailyDistance(
        [
          { date: '2026-04-10', value: 10_000 },
          { date: '2026-06-30', value: 10_000 },
        ],
        today,
      ),
    ).toBeNull();
    // Readings outside the window: older than 90 days or after today.
    expect(
      averageDailyDistance(
        [
          { date: '2026-01-01', value: 5_000 },
          { date: '2026-03-31', value: 8_000 },
          { date: '2026-06-20', value: 10_000 },
          { date: '2026-08-01', value: 12_000 },
        ],
        today,
      ),
    ).toBeNull();
  });
});

describe('computeScheduleDue', () => {
  it('computes the due date from months', () => {
    expect(computeScheduleDue(rule({ intervalMonths: 12, lastDoneDate: '2026-01-31' }), [], today)).toEqual({
      nextDueDate: '2027-01-31',
      nextDueDateEstimated: false,
      nextDueOdometer: null,
      status: 'ok',
      dueSoonByEstimate: false,
    });
    expect(
      computeScheduleDue(rule({ intervalMonths: 1, lastDoneDate: '2026-12-31' }), [], today),
    ).toMatchObject({ nextDueDate: '2027-01-31' });
  });

  it('computes the due odometer from distance', () => {
    expect(computeScheduleDue(rule({ intervalDistance: 5_000 }), [], today)).toEqual({
      nextDueDate: null,
      nextDueDateEstimated: false,
      nextDueOdometer: 15_000,
      status: 'ok',
      dueSoonByEstimate: false,
    });
    // Without a last done odometer there is nothing to add the interval to.
    expect(
      computeScheduleDue(rule({ intervalDistance: 5_000, lastDoneOdometer: null }), readings, today),
    ).toEqual({
      nextDueDate: null,
      nextDueDateEstimated: false,
      nextDueOdometer: null,
      status: 'ok',
      dueSoonByEstimate: false,
    });
  });

  it('estimates the due date from the daily average', () => {
    // 2600 km left at 30 km/day = 86.7 → 87 days after the latest reading.
    expect(computeScheduleDue(rule({ intervalDistance: 5_000 }), readings, today)).toEqual({
      nextDueDate: '2026-09-25',
      nextDueDateEstimated: true,
      nextDueOdometer: 15_000,
      status: 'ok',
      dueSoonByEstimate: false,
    });
    // Without enough data the estimate is null.
    expect(
      computeScheduleDue(rule({ intervalDistance: 5_000 }), [{ date: '2026-06-30', value: 12_400 }], today),
    ).toMatchObject({ nextDueDate: null, nextDueDateEstimated: false });
  });

  it('uses whichever comes first', () => {
    expect(
      computeScheduleDue(rule({ intervalMonths: 12, intervalDistance: 5_000 }), readings, today),
    ).toMatchObject({ nextDueDate: '2026-09-25', nextDueDateEstimated: true, nextDueOdometer: 15_000 });
    expect(
      computeScheduleDue(rule({ intervalMonths: 7, intervalDistance: 5_000 }), readings, today),
    ).toMatchObject({ nextDueDate: '2026-08-15', nextDueDateEstimated: false, nextDueOdometer: 15_000 });
  });

  it('marks due_soon within the warning thresholds', () => {
    // Due by months on 2026-07-15; warned 30 days before.
    const byMonths = rule({ intervalMonths: 6 });
    expect(computeScheduleDue(byMonths, [], '2026-06-14').status).toBe('ok');
    expect(computeScheduleDue(byMonths, [], '2026-06-15').status).toBe('due_soon');
    expect(computeScheduleDue(byMonths, [], '2026-07-14').status).toBe('due_soon');
    expect(computeScheduleDue({ ...byMonths, warnDays: 0 }, [], '2026-07-14').status).toBe('ok');

    // Due at 15 000; warned 1000 before.
    const byDistance = rule({ intervalDistance: 5_000 });
    expect(computeScheduleDue(byDistance, [{ date: today, value: 13_999 }], today).status).toBe('ok');
    expect(computeScheduleDue(byDistance, [{ date: today, value: 14_000 }], today).status).toBe('due_soon');
    expect(computeScheduleDue(byDistance, [{ date: today, value: 14_999 }], today).status).toBe('due_soon');
  });

  it('marks overdue by date and by distance', () => {
    expect(computeScheduleDue(rule({ intervalMonths: 6 }), [], '2026-07-15').status).toBe('overdue');
    expect(computeScheduleDue(rule({ intervalMonths: 6 }), [], '2027-01-01').status).toBe('overdue');
    expect(
      computeScheduleDue(rule({ intervalDistance: 5_000 }), [{ date: today, value: 15_000 }], today).status,
    ).toBe('overdue');
    // Whichever comes first: distance reached long before the date.
    expect(
      computeScheduleDue(
        rule({ intervalMonths: 24, intervalDistance: 5_000 }),
        [{ date: today, value: 16_000 }],
        today,
      ).status,
    ).toBe('overdue');
  });

  it('warns by an estimated date that has passed but never marks it overdue', () => {
    // 100 km/day: the estimate (2026-05-21) is already past, but only 13 000 of 15 000 are driven.
    const due = computeScheduleDue(
      rule({ intervalDistance: 5_000 }),
      [
        { date: '2026-04-01', value: 10_000 },
        { date: '2026-05-01', value: 13_000 },
      ],
      today,
    );
    expect(due).toEqual({
      nextDueDate: '2026-05-21',
      nextDueDateEstimated: true,
      nextDueOdometer: 15_000,
      status: 'due_soon',
      dueSoonByEstimate: true,
    });
  });

  it('marks due_soon by the estimated date within warnDays', () => {
    // Due at 13 200: 800 km left (more than warnDistance 500) at 30 km/day = 26.7 → 2026-07-27.
    const byEstimate = rule({ intervalDistance: 3_200, warnDistance: 500 });
    expect(computeScheduleDue({ ...byEstimate, warnDays: 27 }, readings, today)).toEqual({
      nextDueDate: '2026-07-27',
      nextDueDateEstimated: true,
      nextDueOdometer: 13_200,
      status: 'due_soon',
      dueSoonByEstimate: true,
    });
    expect(computeScheduleDue({ ...byEstimate, warnDays: 26 }, readings, today)).toMatchObject({
      status: 'ok',
      dueSoonByEstimate: false,
    });
  });

  it('keeps the status without enough data to estimate', () => {
    const byEstimate = rule({ intervalDistance: 3_200, warnDistance: 500 });
    // A single reading: no average.
    expect(computeScheduleDue(byEstimate, [{ date: today, value: 12_400 }], today)).toEqual({
      nextDueDate: null,
      nextDueDateEstimated: false,
      nextDueOdometer: 13_200,
      status: 'ok',
      dueSoonByEstimate: false,
    });
    // Two readings less than 30 days apart: no average.
    const close = [
      { date: '2026-06-10', value: 11_800 },
      { date: today, value: 12_400 },
    ];
    expect(computeScheduleDue(byEstimate, close, today)).toMatchObject({
      nextDueDate: null,
      status: 'ok',
      dueSoonByEstimate: false,
    });
    // The date by months (2026-07-15) still warns within warnDays.
    expect(computeScheduleDue({ ...byEstimate, intervalMonths: 6 }, close, today)).toMatchObject({
      nextDueDate: '2026-07-15',
      status: 'due_soon',
      dueSoonByEstimate: false,
    });
  });

  it('reports dueSoonByEstimate only when the estimate is the only cause', () => {
    // Estimate 2026-07-27 within warnDays 30, and 12 400 reaches the distance warning at 13 200 − 800.
    expect(
      computeScheduleDue(rule({ intervalDistance: 3_200, warnDistance: 800 }), readings, today),
    ).toMatchObject({ status: 'due_soon', dueSoonByEstimate: false });
    // Mixed rule: the date by months (2026-07-15) is also within warnDays.
    expect(
      computeScheduleDue(
        rule({ intervalMonths: 6, intervalDistance: 3_200, warnDistance: 500 }),
        readings,
        today,
      ),
    ).toMatchObject({ status: 'due_soon', dueSoonByEstimate: false });
    // Overdue by distance.
    expect(computeScheduleDue(rule({ intervalDistance: 2_000 }), readings, today)).toMatchObject({
      status: 'overdue',
      dueSoonByEstimate: false,
    });
  });
});

describe('scheduleLastDoneUpdate', () => {
  const schedule = { lastDoneDate: '2026-03-01' };

  it('moves last done for a newer or same-day record', () => {
    expect(scheduleLastDoneUpdate(schedule, { date: '2026-04-01', odometer: 12_000 })).toEqual({
      date: '2026-04-01',
      odometer: 12_000,
    });
    expect(scheduleLastDoneUpdate(schedule, { date: '2026-03-01', odometer: null })).toEqual({
      date: '2026-03-01',
      odometer: null,
    });
  });

  it('keeps last done for an older record', () => {
    expect(scheduleLastDoneUpdate(schedule, { date: '2026-02-28', odometer: 12_000 })).toBeNull();
  });
});

describe('scheduleDefaults', () => {
  const noPurchase = { purchaseDate: null, purchaseOdometer: null };
  const purchase = { purchaseDate: '2024-05-01', purchaseOdometer: 3_000 };

  it('defaults last done to the input', () => {
    expect(
      scheduleDefaults({ lastDoneDate: '2026-01-01', lastDoneOdometer: 9_000 }, purchase, readings, today),
    ).toEqual({ lastDoneDate: '2026-01-01', lastDoneOdometer: 9_000 });
  });

  it('defaults last done to the vehicle purchase', () => {
    expect(scheduleDefaults({}, purchase, readings, today)).toEqual({
      lastDoneDate: '2024-05-01',
      lastDoneOdometer: 3_000,
    });
  });

  it('defaults last done to today and the latest reading', () => {
    expect(scheduleDefaults({}, noPurchase, readings, today)).toEqual({
      lastDoneDate: today,
      lastDoneOdometer: 12_400,
    });
    expect(scheduleDefaults({}, noPurchase, [], today)).toEqual({
      lastDoneDate: today,
      lastDoneOdometer: null,
    });
  });

  it('keeps a null last done odometer from the input', () => {
    expect(scheduleDefaults({ lastDoneOdometer: null }, purchase, readings, today)).toEqual({
      lastDoneDate: '2024-05-01',
      lastDoneOdometer: null,
    });
  });
});

describe('hasIntervalAfterUpdate', () => {
  it('requires an interval after an update', () => {
    const both = { intervalMonths: 12, intervalDistance: 15_000 };
    expect(hasIntervalAfterUpdate(both, { intervalMonths: null })).toBe(true);
    expect(hasIntervalAfterUpdate(both, { intervalMonths: null, intervalDistance: null })).toBe(false);
    expect(
      hasIntervalAfterUpdate({ intervalMonths: 12, intervalDistance: null }, { intervalMonths: null }),
    ).toBe(false);
    expect(
      hasIntervalAfterUpdate({ intervalMonths: null, intervalDistance: null }, { intervalDistance: 5_000 }),
    ).toBe(true);
    expect(hasIntervalAfterUpdate({ intervalMonths: 12, intervalDistance: null }, {})).toBe(true);
  });
});
