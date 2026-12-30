import type { DistanceUnit, FuelType, MaintenanceCategory, VehicleType } from '../enums';

/** Suggested schedules, in the order they are listed. */
export const SCHEDULE_TEMPLATE_KEYS = [
  'oil',
  'air_filter',
  'cabin_filter',
  'fuel_filter',
  'spark_plugs',
  'timing_belt',
  'coolant',
  'brakes',
  'brake_fluid',
  'tyres',
  'drive_chain',
  'battery',
  'inspection',
] as const;
export type ScheduleTemplateKey = (typeof SCHEDULE_TEMPLATE_KEYS)[number];

export interface SuggestedSchedule {
  key: ScheduleTemplateKey;
  category: MaintenanceCategory;
  intervalMonths: number;
  /** In `unit`; null when it only counts by date. */
  intervalDistance: number | null;
  /** The last done date must be given: counting from today would be misleading (inspection). */
  lastDoneDateRequired: boolean;
}

type EngineTrait = 'combustion' | 'spark_ignition' | 'diesel';

/** What each fuel says about the engine. Nothing is known about `other`, so it only gets what suits any vehicle. */
const ENGINE_TRAITS: Record<FuelType, readonly EngineTrait[]> = {
  gasoline: ['combustion', 'spark_ignition'],
  diesel: ['combustion', 'diesel'],
  hybrid: ['combustion', 'spark_ignition'],
  plugin_hybrid: ['combustion', 'spark_ignition'],
  electric: [],
  lpg: ['combustion', 'spark_ignition'],
  cng: ['combustion', 'spark_ignition'],
  other: [],
};

/** Vehicles that share the same intervals. */
type IntervalGroup = 'car' | 'motorcycle' | 'truck' | 'other';

const INTERVAL_GROUPS: Record<VehicleType, IntervalGroup> = {
  car: 'car',
  van: 'car',
  motorcycle: 'motorcycle',
  truck: 'truck',
  other: 'other',
};

interface ScheduleTemplate {
  category: MaintenanceCategory;
  /** Only for engines with this trait; any vehicle when omitted. */
  engine?: EngineTrait;
  lastDoneDateRequired?: true;
  /** Months and km (null: only by date). A group left out does not get the suggestion. */
  intervals: Partial<Record<IntervalGroup, readonly [months: number, km: number | null]>>;
}

/** Cautious starting points, not taken from any manufacturer: the vehicle's manual always comes first. */
const TEMPLATES: Record<ScheduleTemplateKey, ScheduleTemplate> = {
  oil: {
    category: 'oil_change',
    engine: 'combustion',
    intervals: { car: [12, 15_000], motorcycle: [12, 10_000], truck: [12, 30_000], other: [12, 10_000] },
  },
  air_filter: {
    category: 'filters',
    engine: 'combustion',
    intervals: { car: [24, 30_000], motorcycle: [24, 20_000], truck: [24, 60_000], other: [24, 20_000] },
  },
  cabin_filter: {
    category: 'filters',
    intervals: { car: [12, 15_000], truck: [12, 30_000] },
  },
  fuel_filter: {
    category: 'filters',
    engine: 'diesel',
    intervals: { car: [48, 60_000], truck: [24, 60_000] },
  },
  spark_plugs: {
    category: 'other',
    engine: 'spark_ignition',
    intervals: { car: [48, 60_000], motorcycle: [24, 20_000], truck: [48, 60_000] },
  },
  timing_belt: {
    category: 'other',
    engine: 'combustion',
    intervals: { car: [96, 100_000] },
  },
  coolant: {
    category: 'other',
    engine: 'combustion',
    intervals: { car: [48, null], truck: [48, null] },
  },
  brakes: {
    category: 'brakes',
    intervals: { car: [12, 20_000], motorcycle: [12, 10_000], truck: [12, 30_000], other: [12, 10_000] },
  },
  brake_fluid: {
    category: 'brakes',
    intervals: { car: [24, null], motorcycle: [24, null] },
  },
  tyres: {
    category: 'tires',
    intervals: { car: [12, 10_000], motorcycle: [12, 10_000], truck: [12, 20_000], other: [12, 10_000] },
  },
  drive_chain: {
    category: 'other',
    intervals: { motorcycle: [12, 10_000] },
  },
  battery: {
    category: 'battery',
    intervals: { car: [24, null], motorcycle: [24, null], truck: [24, null], other: [24, null] },
  },
  inspection: {
    category: 'inspection',
    lastDoneDateRequired: true,
    intervals: { car: [12, null], motorcycle: [12, null], truck: [12, null], other: [12, null] },
  },
};

/**
 * km × 0.6: always a round number for the km of the table, and never longer than the interval in km
 * (1 km = 0.6214 mi), so it warns a little early rather than late.
 */
const kmToRoundMiles = (km: number) => (km * 6) / 10;

/** Schedules to suggest for a vehicle, in the order of `SCHEDULE_TEMPLATE_KEYS`. */
export function suggestedSchedules(
  vehicle: { type: VehicleType; fuelType: FuelType },
  unit: DistanceUnit,
): SuggestedSchedule[] {
  const traits = ENGINE_TRAITS[vehicle.fuelType];
  const group = INTERVAL_GROUPS[vehicle.type];
  return SCHEDULE_TEMPLATE_KEYS.flatMap((key) => {
    const { category, engine, lastDoneDateRequired = false, intervals } = TEMPLATES[key];
    const interval = intervals[group];
    if (!interval || (engine && !traits.includes(engine))) return [];
    const [intervalMonths, km] = interval;
    const intervalDistance = km === null || unit === 'km' ? km : kmToRoundMiles(km);
    return [{ key, category, intervalMonths, intervalDistance, lastDoneDateRequired }];
  });
}

const MAX_WARN_DAYS = 30;
const MAX_WARN_DISTANCE: Record<DistanceUnit, number> = { km: 1000, mi: 600 };

/**
 * Warning thresholds of a suggested schedule: 10 % of each interval (3 days per month) up to 30 days and
 * 1000 km or 600 mi, so a short interval does not start as due soon. The maximum without that interval.
 */
export function suggestedWarnings(
  { intervalMonths, intervalDistance }: { intervalMonths: number | null; intervalDistance: number | null },
  unit: DistanceUnit,
): { warnDays: number; warnDistance: number } {
  const maxDistance = MAX_WARN_DISTANCE[unit];
  return {
    warnDays: intervalMonths === null ? MAX_WARN_DAYS : Math.min(MAX_WARN_DAYS, intervalMonths * 3),
    warnDistance:
      intervalDistance === null ? maxDistance : Math.min(maxDistance, Math.floor(intervalDistance / 10)),
  };
}

/**
 * Last done values of a suggested schedule. Blank ones start at today and the latest reading (`odometer`),
 * never at the purchase as in `scheduleDefaults`: a used vehicle would get overdue schedules at once.
 */
export function suggestedLastDone(
  input: { lastDoneDate?: string | undefined; lastDoneOdometer: number | null },
  odometer: number | null,
  today: string,
): { lastDoneDate: string; lastDoneOdometer: number | null } {
  return {
    lastDoneDate: input.lastDoneDate ?? today,
    lastDoneOdometer: input.lastDoneOdometer ?? odometer,
  };
}
