import { describe, expect, it } from 'vitest';
import {
  averageConsumption,
  computeVehicleStats,
  consumptionSegments,
  costPerDistance,
  distanceByMonth,
  distanceDriven,
  type StatsExpense,
  type StatsFuelLog,
  type StatsMaintenanceRecord,
  spendingByCategory,
  spendingByExpenseCategory,
  spendingByMonth,
  type VehicleStatsInput,
} from './stats';

const refuel = (
  date: string,
  odometer: number,
  quantity: number,
  options: Partial<StatsFuelLog> = {},
): StatsFuelLog => ({
  date,
  odometer,
  energy: 'fuel',
  quantity,
  totalPrice: 50,
  fullTank: true,
  missedPrevious: false,
  ...options,
});

const maintenance = (
  date: string,
  category: StatsMaintenanceRecord['category'],
  cost: number | null,
): StatsMaintenanceRecord => ({ date, category, cost });

const expense = (date: string, category: StatsExpense['category'], cost: number): StatsExpense => ({
  date,
  category,
  cost,
});

describe('distance', () => {
  it('computes the distance driven', () => {
    expect(distanceDriven([])).toBeNull();
    expect(distanceDriven([{ date: '2025-01-01', value: 10_000 }])).toBeNull();
    expect(
      distanceDriven([
        { date: '2025-06-01', value: 14_000 },
        { date: '2025-01-01', value: 10_000 },
        { date: '2025-06-01', value: 14_500 },
        { date: '2025-03-01', value: 12_000 },
      ]),
    ).toBe(4_500);
  });

  it('spreads the distance by month', () => {
    expect(
      distanceByMonth([
        { date: '2025-03-01', value: 15_900 },
        { date: '2025-01-01', value: 10_000 },
      ]),
    ).toEqual([
      { month: '2025-01', distance: 3_100 },
      { month: '2025-02', distance: 2_800 },
      { month: '2025-03', distance: 0 },
    ]);

    const midMonth = [
      { date: '2024-11-17', value: 1_000 },
      { date: '2025-02-20', value: 2_513 },
      { date: '2025-02-25', value: 2_600 },
      { date: '2025-05-10', value: 7_777 },
    ];
    const series = distanceByMonth(midMonth);
    expect(series.map((point) => point.month)).toEqual([
      '2024-11',
      '2024-12',
      '2025-01',
      '2025-02',
      '2025-03',
      '2025-04',
      '2025-05',
    ]);
    expect(series.every((point) => Number.isInteger(point.distance) && point.distance >= 0)).toBe(true);
    expect(series.reduce((total, point) => total + point.distance, 0)).toBe(distanceDriven(midMonth));
  });

  it('returns no monthly distance without two readings', () => {
    expect(distanceByMonth([])).toEqual([]);
    expect(distanceByMonth([{ date: '2025-01-01', value: 10_000 }])).toEqual([]);
  });
});

describe('consumption', () => {
  it('computes consumption between full tanks', () => {
    const logs = [
      refuel('2025-02-10', 10_800, 25),
      refuel('2025-01-05', 9_700, 15, { fullTank: false }),
      refuel('2025-01-10', 10_000, 40),
      refuel('2025-01-25', 10_300, 20, { fullTank: false }),
    ];
    expect(consumptionSegments(logs)).toEqual([
      { startDate: '2025-01-10', endDate: '2025-02-10', distance: 800, quantity: 45, consumption: 5.63 },
    ]);
    expect(averageConsumption(logs)).toBe(5.63);
  });

  it('skips segments with a missed refuel', () => {
    const logs = [
      refuel('2025-01-10', 10_000, 40),
      refuel('2025-01-20', 10_300, 20, { fullTank: false, missedPrevious: true }),
      refuel('2025-02-10', 10_800, 25),
      refuel('2025-03-10', 11_400, 30, { missedPrevious: true }),
      refuel('2025-04-10', 12_000, 36),
    ];
    expect(consumptionSegments(logs)).toEqual([
      { startDate: '2025-03-10', endDate: '2025-04-10', distance: 600, quantity: 36, consumption: 6 },
    ]);
    expect(averageConsumption(logs)).toBe(6);
  });

  it('skips segments without distance', () => {
    const logs = [
      refuel('2025-01-10', 10_000, 40),
      refuel('2025-01-10', 10_000, 2),
      refuel('2025-02-10', 10_500, 30),
    ];
    expect(consumptionSegments(logs)).toEqual([
      { startDate: '2025-01-10', endDate: '2025-02-10', distance: 500, quantity: 30, consumption: 6 },
    ]);
    expect(
      averageConsumption([refuel('2025-01-10', 10_000, 40), refuel('2025-01-11', 10_000, 2)]),
    ).toBeNull();
  });

  it('weights the average consumption by distance', () => {
    const logs = [
      refuel('2025-01-01', 10_000, 40),
      refuel('2025-01-02', 10_100, 10),
      refuel('2025-02-01', 11_000, 45),
    ];
    expect(consumptionSegments(logs).map((segment) => segment.consumption)).toEqual([10, 5]);
    expect(averageConsumption(logs)).toBe(5.5);
  });

  it('returns null consumption without two full tanks', () => {
    expect(averageConsumption([])).toBeNull();
    const oneFull = [
      refuel('2025-01-01', 10_000, 40),
      refuel('2025-01-10', 10_300, 20, { fullTank: false }),
      refuel('2025-01-20', 10_600, 20, { fullTank: false }),
    ];
    expect(averageConsumption(oneFull)).toBeNull();
    expect(consumptionSegments(oneFull)).toEqual([]);
  });
});

describe('costs', () => {
  it('computes the cost per distance', () => {
    const stats = computeVehicleStats({
      fuelType: 'gasoline',
      purchasePrice: null,
      readings: [
        { date: '2025-01-01', value: 10_000 },
        { date: '2025-07-01', value: 13_000 },
      ],
      fuelLogs: [
        refuel('2025-02-01', 10_500, 40, { totalPrice: 60.1 }),
        refuel('2025-03-01', 11_000, 30, { totalPrice: 45.2 }),
      ],
      maintenance: [maintenance('2025-04-01', 'oil_change', 120), maintenance('2025-05-01', 'tires', null)],
      expenses: [],
    });
    expect(stats.costPerDistance).toEqual({ fuel: 0.035, maintenance: 0.04, expenses: 0, total: 0.075 });
    expect(costPerDistance(100, 3_000)).toBe(0.033);
  });

  it('returns null cost per distance without distance', () => {
    expect(costPerDistance(100, null)).toBeNull();
    expect(costPerDistance(100, 0)).toBeNull();
    const base = {
      fuelType: 'gasoline' as const,
      purchasePrice: null,
      fuelLogs: [refuel('2025-01-01', 10_000, 40)],
      maintenance: [],
      expenses: [expense('2025-01-01', 'tax', 110)],
    };
    const none = { fuel: null, maintenance: null, expenses: null, total: null };
    expect(computeVehicleStats({ ...base, readings: [] }).costPerDistance).toEqual(none);
    const stopped = [
      { date: '2025-01-01', value: 10_000 },
      { date: '2025-03-01', value: 10_000 },
    ];
    expect(computeVehicleStats({ ...base, readings: stopped }).costPerDistance).toEqual(none);
  });

  it('computes the total cost of ownership', () => {
    const input = {
      fuelType: 'gasoline' as const,
      readings: [],
      fuelLogs: [
        refuel('2025-01-01', 10_000, 40, { totalPrice: 0.1 }),
        refuel('2025-02-01', 10_500, 30, { totalPrice: 0.2 }),
      ],
      maintenance: [maintenance('2025-03-01', 'repair', 10.1), maintenance('2025-04-01', 'brakes', 20.2)],
      expenses: [],
    };
    expect(computeVehicleStats({ ...input, purchasePrice: 15_000 }).spending).toMatchObject({
      purchase: 15_000,
      fuel: 0.3,
      maintenance: 30.3,
      total: 15_030.6,
    });
    expect(computeVehicleStats({ ...input, purchasePrice: null }).spending).toMatchObject({
      purchase: null,
      fuel: 0.3,
      maintenance: 30.3,
      total: 30.6,
    });
  });

  it('groups maintenance spending by category', () => {
    expect(
      spendingByCategory([
        maintenance('2025-01-01', 'oil_change', 10.1),
        maintenance('2025-02-01', 'tires', 400),
        maintenance('2025-03-01', 'oil_change', 20.2),
        maintenance('2025-04-01', 'repair', null),
        maintenance('2025-05-01', 'inspection', 0),
      ]),
    ).toEqual([
      { category: 'tires', total: 400 },
      { category: 'oil_change', total: 30.3 },
      { category: 'inspection', total: 0 },
    ]);
  });

  it('spreads spending by month', () => {
    expect(spendingByMonth([], [maintenance('2025-01-01', 'repair', null)], [])).toEqual([]);
    expect(
      spendingByMonth(
        [
          refuel('2025-03-20', 11_000, 30, { totalPrice: 0.2 }),
          refuel('2024-12-05', 10_000, 40, { totalPrice: 60 }),
          refuel('2025-03-02', 10_500, 30, { totalPrice: 0.1 }),
        ],
        [
          maintenance('2025-01-15', 'oil_change', 89.9),
          maintenance('2025-03-10', 'tires', 300),
          maintenance('2025-06-10', 'repair', null),
        ],
        [],
      ),
    ).toEqual([
      { month: '2024-12', fuel: 60, maintenance: 0, expenses: 0 },
      { month: '2025-01', fuel: 0, maintenance: 89.9, expenses: 0 },
      { month: '2025-02', fuel: 0, maintenance: 0, expenses: 0 },
      { month: '2025-03', fuel: 0.3, maintenance: 300, expenses: 0 },
    ]);
  });

  it('adds expenses to the total cost of ownership', () => {
    const input = {
      fuelType: 'gasoline' as const,
      readings: [],
      fuelLogs: [refuel('2025-01-01', 10_000, 40, { totalPrice: 0.1 })],
      maintenance: [maintenance('2025-03-01', 'repair', 10.1)],
      expenses: [expense('2025-02-01', 'insurance', 0.2), expense('2025-04-01', 'tolls', 20.2)],
    };
    expect(computeVehicleStats({ ...input, purchasePrice: 15_000 }).spending).toMatchObject({
      purchase: 15_000,
      fuel: 0.1,
      maintenance: 10.1,
      expenses: 20.4,
      total: 15_030.6,
    });
    expect(computeVehicleStats({ ...input, purchasePrice: null }).spending).toMatchObject({
      purchase: null,
      expenses: 20.4,
      total: 30.6,
    });
    expect(computeVehicleStats({ ...input, expenses: [], purchasePrice: null }).spending).toMatchObject({
      expenses: 0,
      total: 10.2,
    });
  });

  it('computes the cost per distance of expenses and in total', () => {
    const input = {
      fuelType: 'gasoline' as const,
      purchasePrice: 20_000,
      readings: [
        { date: '2025-01-01', value: 10_000 },
        { date: '2025-07-01', value: 13_000 },
      ],
      fuelLogs: [refuel('2025-02-01', 10_500, 40, { totalPrice: 105.3 })],
      maintenance: [maintenance('2025-04-01', 'oil_change', 120)],
      expenses: [expense('2025-03-01', 'insurance', 400), expense('2025-05-01', 'parking', 3.5)],
    };
    // Expenses: 403.5 / 3000; total without the purchase: (105.3 + 120 + 403.5) / 3000.
    expect(computeVehicleStats(input).costPerDistance).toEqual({
      fuel: 0.035,
      maintenance: 0.04,
      expenses: 0.135,
      total: 0.21,
    });
    expect(computeVehicleStats({ ...input, readings: [] }).costPerDistance).toEqual({
      fuel: null,
      maintenance: null,
      expenses: null,
      total: null,
    });
  });

  it('groups expenses by category without touching maintenance', () => {
    const expenses = [
      expense('2025-01-01', 'parking', 10.1),
      expense('2025-02-01', 'insurance', 400),
      expense('2025-03-01', 'parking', 20.2),
      expense('2025-04-01', 'other', 5),
    ];
    const grouped = [
      { category: 'insurance', total: 400 },
      { category: 'parking', total: 30.3 },
      { category: 'other', total: 5 },
    ];
    expect(spendingByExpenseCategory(expenses)).toEqual(grouped);
    expect(spendingByExpenseCategory([])).toEqual([]);
    const stats = computeVehicleStats({
      fuelType: 'gasoline',
      purchasePrice: null,
      readings: [],
      fuelLogs: [],
      maintenance: [maintenance('2025-01-01', 'other', 50)],
      expenses,
    });
    expect(stats.spending.expensesByCategory).toEqual(grouped);
    expect(stats.spending.byCategory).toEqual([{ category: 'other', total: 50 }]);
  });

  it('spreads expenses by month', () => {
    expect(spendingByMonth([], [], [expense('2025-02-10', 'fines', 200)])).toEqual([
      { month: '2025-02', fuel: 0, maintenance: 0, expenses: 200 },
    ]);
    // Months with only expenses widen the range on both ends.
    expect(
      spendingByMonth(
        [refuel('2025-03-02', 10_500, 30, { totalPrice: 50 })],
        [maintenance('2025-03-10', 'tires', 300)],
        [
          expense('2025-05-01', 'tolls', 0.1),
          expense('2025-01-20', 'insurance', 400),
          expense('2025-05-31', 'tolls', 0.2),
          expense('2025-03-15', 'parking', 2.5),
        ],
      ),
    ).toEqual([
      { month: '2025-01', fuel: 0, maintenance: 0, expenses: 400 },
      { month: '2025-02', fuel: 0, maintenance: 0, expenses: 0 },
      { month: '2025-03', fuel: 50, maintenance: 300, expenses: 2.5 },
      { month: '2025-04', fuel: 0, maintenance: 0, expenses: 0 },
      { month: '2025-05', fuel: 0, maintenance: 0, expenses: 0.3 },
    ]);
  });
});

/** Every number in a value, at any depth. */
function numbersIn(value: unknown): number[] {
  if (typeof value === 'number') return [value];
  if (Array.isArray(value)) return value.flatMap(numbersIn);
  if (value !== null && typeof value === 'object') return Object.values(value).flatMap(numbersIn);
  return [];
}

describe('computeVehicleStats', () => {
  it('never returns NaN or Infinity with zero quantities or prices', () => {
    // Rows as the API stores them, `pricePerUnit` included (0 after rounding in `resolveFuelPrices`).
    const rows = [
      { ...refuel('2025-01-01', 10_000, 0, { totalPrice: 0 }), pricePerUnit: 0 },
      { ...refuel('2025-01-01', 10_000, 0, { totalPrice: 0 }), pricePerUnit: 0 },
      { ...refuel('2025-02-01', 10_400, 0, { totalPrice: 0.01 }), pricePerUnit: 0 },
      { ...refuel('2025-03-01', 10_800, 30, { totalPrice: 0 }), pricePerUnit: 0 },
    ];
    const stats = computeVehicleStats({
      fuelType: 'gasoline',
      purchasePrice: 0,
      readings: [
        { date: '2025-01-01', value: 10_000 },
        { date: '2025-01-01', value: 10_000 },
      ],
      fuelLogs: rows,
      maintenance: [maintenance('2025-01-01', 'other', 0)],
      expenses: [expense('2025-01-01', 'parking', 0.01)],
    });
    const numbers = numbersIn(stats);
    expect(numbers.length).toBeGreaterThan(0);
    expect(numbers.every(Number.isFinite)).toBe(true);
    expect(stats.distance).toEqual({ driven: 0, perYear: null, perMonth: null });
    expect(stats.costPerDistance).toEqual({ fuel: null, maintenance: null, expenses: null, total: null });
    expect(stats.spending).toMatchObject({ expenses: 0.01, total: 0.02 });
    expect(stats.consumption.average).toBe(3.75);
    expect(stats.series.consumptionBySegment).toEqual([
      { startDate: '2025-01-01', endDate: '2025-02-01', distance: 400, quantity: 0, consumption: 0 },
      { startDate: '2025-02-01', endDate: '2025-03-01', distance: 400, quantity: 30, consumption: 7.5 },
    ]);
  });
});

describe('plug-in hybrid', () => {
  const charge = (date: string, odometer: number, quantity: number, options: Partial<StatsFuelLog> = {}) =>
    refuel(date, odometer, quantity, { energy: 'electricity', ...options });
  const partial = { fullTank: false };
  const lastRefuel = refuel('2025-04-01', 12_000, 50, { totalPrice: 75 });
  // Newest first, with refuels and charges interleaved.
  const fuelLogs = [
    lastRefuel,
    charge('2025-03-01', 11_250, 20, { totalPrice: 4 }),
    charge('2025-02-10', 11_050, 12, { totalPrice: 2.4, missedPrevious: true }),
    refuel('2025-02-01', 11_000, 20, { totalPrice: 30 }),
    charge('2025-01-20', 10_450, 14, { totalPrice: 2.8 }),
    refuel('2025-01-15', 10_400, 10, { totalPrice: 15, ...partial }),
    charge('2025-01-10', 10_250, 6, { totalPrice: 1.2, ...partial }),
    charge('2025-01-02', 10_050, 10, { totalPrice: 2 }),
    refuel('2025-01-01', 10_000, 40, { totalPrice: 60 }),
  ];
  const input: VehicleStatsInput = {
    fuelType: 'plugin_hybrid',
    purchasePrice: null,
    readings: [
      { date: '2025-01-01', value: 10_000 },
      { date: '2025-04-01', value: 12_000 },
    ],
    fuelLogs,
    maintenance: [maintenance('2025-02-15', 'oil_change', 100)],
    expenses: [],
  };
  const fuelSegments = [
    { startDate: '2025-01-01', endDate: '2025-02-01', distance: 1_000, quantity: 30, consumption: 3 },
    { startDate: '2025-02-01', endDate: '2025-04-01', distance: 1_000, quantity: 50, consumption: 5 },
  ];
  const chargeSegments = [
    { startDate: '2025-01-02', endDate: '2025-01-20', distance: 400, quantity: 20, consumption: 5 },
    { startDate: '2025-02-10', endDate: '2025-03-01', distance: 200, quantity: 20, consumption: 10 },
  ];

  it('computes each consumption from its own logs', () => {
    // The missed charge of 2025-02-10 only voids the segment of charges that it closes.
    expect(computeVehicleStats(input).byEnergy).toMatchObject({
      fuel: { consumption: 4, consumptionBySegment: fuelSegments },
      electricity: { consumption: 6.67, consumptionBySegment: chargeSegments },
    });
    // And a missed refuel, only the one of fuel.
    const missed = [{ ...lastRefuel, missedPrevious: true }, ...fuelLogs.slice(1)];
    expect(computeVehicleStats({ ...input, fuelLogs: missed }).byEnergy).toMatchObject({
      fuel: { consumption: 3, consumptionBySegment: fuelSegments.slice(0, 1) },
      electricity: { consumption: 6.67, consumptionBySegment: chargeSegments },
    });
  });

  it('splits spending and cost per distance by energy', () => {
    expect(computeVehicleStats(input).byEnergy).toMatchObject({
      // Both over the 2,000 km driven: 180 / 2000 and 12.4 / 2000.
      fuel: { spending: 180, costPerDistance: 0.09 },
      electricity: { spending: 12.4, costPerDistance: 0.006 },
    });
    expect(computeVehicleStats({ ...input, readings: [] }).byEnergy).toMatchObject({
      fuel: { spending: 180, costPerDistance: null },
      electricity: { spending: 12.4, costPerDistance: null },
    });
  });

  it('adds charges to the fuel totals', () => {
    const stats = computeVehicleStats(input);
    expect(stats.spending).toMatchObject({ fuel: 192.4, maintenance: 100, total: 292.4 });
    expect(stats.costPerDistance).toEqual({ fuel: 0.096, maintenance: 0.05, expenses: 0, total: 0.146 });
    expect(stats.series.spendingByMonth.map(({ month, fuel }) => [month, fuel])).toEqual([
      ['2025-01', 81],
      ['2025-02', 32.4],
      ['2025-03', 4],
      ['2025-04', 75],
    ]);
  });

  it('keeps the top-level consumption for fuel only', () => {
    const stats = computeVehicleStats(input);
    expect(stats.consumption).toEqual({ average: 4 });
    expect(stats.series.consumptionBySegment).toEqual(fuelSegments);
  });

  it('returns null consumption for an energy without two full logs', () => {
    const none = { consumption: null, costPerDistance: 0, spending: 0, consumptionBySegment: [] };
    const onlyFuel = fuelLogs.filter((log) => log.energy === 'fuel');
    expect(computeVehicleStats({ ...input, fuelLogs: onlyFuel }).byEnergy).toEqual({
      fuel: { consumption: 4, costPerDistance: 0.09, spending: 180, consumptionBySegment: fuelSegments },
      electricity: none,
    });
    // One full refuel and one full charge do not make a segment together.
    const stats = computeVehicleStats({
      ...input,
      fuelLogs: [refuel('2025-01-01', 10_000, 40), charge('2025-02-01', 10_500, 10)],
    });
    expect(stats.byEnergy).toMatchObject({
      fuel: { consumption: null, consumptionBySegment: [], spending: 50 },
      electricity: { consumption: null, consumptionBySegment: [], spending: 50 },
    });
    expect(stats.consumption.average).toBeNull();
  });

  it.each([
    ['gasoline', 'fuel'],
    ['electric', 'electricity'],
  ] as const)('returns no breakdown for other fuel types: %s', (fuelType, energy) => {
    const stats = computeVehicleStats({
      ...input,
      fuelType,
      purchasePrice: 9_000,
      fuelLogs: [
        refuel('2025-01-01', 10_000, 40, { energy, totalPrice: 60 }),
        refuel('2025-02-01', 10_500, 30, { energy, totalPrice: 45 }),
      ],
    });
    expect(stats).toEqual({
      distance: { driven: 2_000, perYear: 8_111, perMonth: 676 },
      consumption: { average: 6 },
      byEnergy: null,
      costPerDistance: { fuel: 0.053, maintenance: 0.05, expenses: 0, total: 0.103 },
      spending: {
        purchase: 9_000,
        fuel: 105,
        maintenance: 100,
        expenses: 0,
        total: 9_205,
        byCategory: [{ category: 'oil_change', total: 100 }],
        expensesByCategory: [],
      },
      series: {
        distanceByMonth: [
          { month: '2025-01', distance: 689 },
          { month: '2025-02', distance: 622 },
          { month: '2025-03', distance: 689 },
          { month: '2025-04', distance: 0 },
        ],
        consumptionBySegment: [
          { startDate: '2025-01-01', endDate: '2025-02-01', distance: 500, quantity: 30, consumption: 6 },
        ],
        spendingByMonth: [
          { month: '2025-01', fuel: 60, maintenance: 0, expenses: 0 },
          { month: '2025-02', fuel: 45, maintenance: 100, expenses: 0 },
        ],
      },
    });
  });
});
