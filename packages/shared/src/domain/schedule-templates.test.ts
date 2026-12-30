import { describe, expect, it } from 'vitest';
import {
  DISTANCE_UNITS,
  type DistanceUnit,
  FUEL_TYPES,
  type FuelType,
  VEHICLE_TYPES,
  type VehicleType,
} from '../enums';
import {
  SCHEDULE_TEMPLATE_KEYS,
  suggestedLastDone,
  suggestedSchedules,
  suggestedWarnings,
} from './schedule-templates';
import { computeScheduleDue } from './schedules';

const today = '2026-06-30';

/** Every vehicle type with every fuel. */
const VEHICLES = VEHICLE_TYPES.flatMap((type) => FUEL_TYPES.map((fuelType) => ({ type, fuelType })));

type Row = [key: string, category: string, months: number, km: number | null];

// The approved table, written out by hand: the fuels that get each row are in `EXPECTED_FUELS`.
const CAR: Row[] = [
  ['oil', 'oil_change', 12, 15_000],
  ['air_filter', 'filters', 24, 30_000],
  ['cabin_filter', 'filters', 12, 15_000],
  ['fuel_filter', 'filters', 48, 60_000],
  ['spark_plugs', 'other', 48, 60_000],
  ['timing_belt', 'other', 96, 100_000],
  ['coolant', 'other', 48, null],
  ['brakes', 'brakes', 12, 20_000],
  ['brake_fluid', 'brakes', 24, null],
  ['tyres', 'tires', 12, 10_000],
  ['battery', 'battery', 24, null],
  ['inspection', 'inspection', 12, null],
];
const EXPECTED: Record<VehicleType, Row[]> = {
  car: CAR,
  van: CAR,
  motorcycle: [
    ['oil', 'oil_change', 12, 10_000],
    ['air_filter', 'filters', 24, 20_000],
    ['spark_plugs', 'other', 24, 20_000],
    ['brakes', 'brakes', 12, 10_000],
    ['brake_fluid', 'brakes', 24, null],
    ['tyres', 'tires', 12, 10_000],
    ['drive_chain', 'other', 12, 10_000],
    ['battery', 'battery', 24, null],
    ['inspection', 'inspection', 12, null],
  ],
  truck: [
    ['oil', 'oil_change', 12, 30_000],
    ['air_filter', 'filters', 24, 60_000],
    ['cabin_filter', 'filters', 12, 30_000],
    ['fuel_filter', 'filters', 24, 60_000],
    ['spark_plugs', 'other', 48, 60_000],
    ['coolant', 'other', 48, null],
    ['brakes', 'brakes', 12, 30_000],
    ['tyres', 'tires', 12, 20_000],
    ['battery', 'battery', 24, null],
    ['inspection', 'inspection', 12, null],
  ],
  other: [
    ['oil', 'oil_change', 12, 10_000],
    ['air_filter', 'filters', 24, 20_000],
    ['brakes', 'brakes', 12, 10_000],
    ['tyres', 'tires', 12, 10_000],
    ['battery', 'battery', 24, null],
    ['inspection', 'inspection', 12, null],
  ],
};

const COMBUSTION: FuelType[] = ['gasoline', 'diesel', 'hybrid', 'plugin_hybrid', 'lpg', 'cng'];
/** Fuels that get each row; the ones not listed here are for any fuel. */
const EXPECTED_FUELS: Record<string, FuelType[]> = {
  oil: COMBUSTION,
  air_filter: COMBUSTION,
  fuel_filter: ['diesel'],
  spark_plugs: ['gasoline', 'hybrid', 'plugin_hybrid', 'lpg', 'cng'],
  timing_belt: COMBUSTION,
  coolant: COMBUSTION,
};

const keysOf = (type: VehicleType, fuelType: FuelType) =>
  suggestedSchedules({ type, fuelType }, 'km').map(({ key }) => key);

describe('suggestedSchedules', () => {
  it('suggests the plans of the table for each vehicle type and fuel', () => {
    for (const vehicle of VEHICLES) {
      const rows = suggestedSchedules(vehicle, 'km').map(
        ({ key, category, intervalMonths, intervalDistance }) => [
          key,
          category,
          intervalMonths,
          intervalDistance,
        ],
      );
      const expected = EXPECTED[vehicle.type].filter(
        ([key]) => EXPECTED_FUELS[key]?.includes(vehicle.fuelType) ?? true,
      );
      expect(rows, `${vehicle.type} ${vehicle.fuelType}`).toEqual(expected);
    }
    expect(keysOf('car', 'gasoline')).toHaveLength(11);
    expect(keysOf('car', 'diesel')).toHaveLength(11);
    expect(keysOf('car', 'electric')).toHaveLength(6);
  });

  it('suggests no engine maintenance for electric and other fuels', () => {
    expect(keysOf('car', 'electric')).toEqual([
      'cabin_filter',
      'brakes',
      'brake_fluid',
      'tyres',
      'battery',
      'inspection',
    ]);
    const engine = ['oil', 'air_filter', 'fuel_filter', 'spark_plugs', 'timing_belt', 'coolant'];
    for (const type of VEHICLE_TYPES) {
      for (const fuelType of ['electric', 'other'] as const) {
        const keys = keysOf(type, fuelType);
        expect(keys.length, `${type} ${fuelType}`).toBeGreaterThanOrEqual(4);
        expect(
          keys.filter((key) => engine.includes(key)),
          `${type} ${fuelType}`,
        ).toEqual([]);
      }
    }
  });

  it('gives round intervals in miles that never exceed the ones in km', () => {
    const miles: Record<number, number> = {
      10000: 6_000,
      15000: 9_000,
      20000: 12_000,
      30000: 18_000,
      60000: 36_000,
      100000: 60_000,
    };
    for (const vehicle of VEHICLES) {
      const inKm = suggestedSchedules(vehicle, 'km');
      const inMiles = suggestedSchedules(vehicle, 'mi');
      expect(inMiles).toEqual(
        inKm.map((suggestion) => ({
          ...suggestion,
          intervalDistance: suggestion.intervalDistance && miles[suggestion.intervalDistance],
        })),
      );
      for (const [index, { intervalDistance }] of inMiles.entries()) {
        if (intervalDistance === null) continue;
        expect(intervalDistance % 1_000).toBe(0);
        expect(intervalDistance * 1.609344).toBeLessThanOrEqual(inKm[index]?.intervalDistance as number);
      }
    }
  });

  it('always has an interval in months', () => {
    for (const vehicle of VEHICLES) {
      for (const { key, intervalMonths } of suggestedSchedules(vehicle, 'km')) {
        expect(intervalMonths, key).toBeGreaterThan(0);
      }
    }
  });

  it('requires the last done date only for the inspection', () => {
    for (const vehicle of VEHICLES) {
      const required = suggestedSchedules(vehicle, 'km').filter((plan) => plan.lastDoneDateRequired);
      expect(required.map(({ key }) => key)).toEqual(['inspection']);
    }
  });

  it('suggests every template to some vehicle', () => {
    const suggested = new Set(VEHICLES.flatMap(({ type, fuelType }) => keysOf(type, fuelType)));
    expect([...suggested].sort()).toEqual([...SCHEDULE_TEMPLATE_KEYS].sort());
  });
});

describe('suggestedWarnings', () => {
  const warnings = (intervalMonths: number | null, intervalDistance: number | null, unit: DistanceUnit) =>
    suggestedWarnings({ intervalMonths, intervalDistance }, unit);

  it('warns at 10 % of the interval up to a maximum', () => {
    expect(warnings(12, 15_000, 'km')).toEqual({ warnDays: 30, warnDistance: 1_000 });
    expect(warnings(96, 60_000, 'mi')).toEqual({ warnDays: 30, warnDistance: 600 });
    expect(warnings(10, 10_000, 'km')).toEqual({ warnDays: 30, warnDistance: 1_000 });
    expect(warnings(9, 6_000, 'mi')).toEqual({ warnDays: 27, warnDistance: 600 });
    expect(warnings(1, 800, 'km')).toEqual({ warnDays: 3, warnDistance: 80 });
    expect(warnings(1, 805, 'mi')).toEqual({ warnDays: 3, warnDistance: 80 });
    expect(warnings(null, 800, 'km')).toEqual({ warnDays: 30, warnDistance: 80 });
    expect(warnings(1, null, 'km')).toEqual({ warnDays: 3, warnDistance: 1_000 });
    expect(warnings(1, null, 'mi')).toEqual({ warnDays: 3, warnDistance: 600 });
  });
});

describe('suggestedLastDone', () => {
  it('starts blank last done values at today and the latest reading', () => {
    expect(suggestedLastDone({ lastDoneOdometer: null }, 84_000, today)).toEqual({
      lastDoneDate: today,
      lastDoneOdometer: 84_000,
    });
    expect(suggestedLastDone({ lastDoneDate: '2025-11-02', lastDoneOdometer: null }, 84_000, today)).toEqual({
      lastDoneDate: '2025-11-02',
      lastDoneOdometer: 84_000,
    });
    expect(suggestedLastDone({ lastDoneOdometer: 80_000 }, 84_000, today)).toEqual({
      lastDoneDate: today,
      lastDoneOdometer: 80_000,
    });
    // Zero is a value, not a blank.
    expect(suggestedLastDone({ lastDoneOdometer: 0 }, 84_000, today).lastDoneOdometer).toBe(0);
    expect(suggestedLastDone({ lastDoneOdometer: null }, null, today)).toEqual({
      lastDoneDate: today,
      lastDoneOdometer: null,
    });
  });

  it('a suggested plan starts up to date', () => {
    for (const unit of DISTANCE_UNITS) {
      for (const vehicle of VEHICLES) {
        for (const odometer of [null, 84_000]) {
          const readings = odometer === null ? [] : [{ date: today, value: odometer }];
          for (const suggestion of suggestedSchedules(vehicle, unit)) {
            const rule = {
              ...suggestion,
              ...suggestedWarnings(suggestion, unit),
              ...suggestedLastDone({ lastDoneOdometer: null }, odometer, today),
            };
            expect(computeScheduleDue(rule, readings, today).status, suggestion.key).toBe('ok');
          }
        }
      }
    }
  });
});
