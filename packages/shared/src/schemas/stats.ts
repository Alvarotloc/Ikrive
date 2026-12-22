import { z } from 'zod';
import { EXPENSE_CATEGORIES, MAINTENANCE_CATEGORIES } from '../enums';
import { isoDateSchema } from './vehicles';

/** Calendar month, `YYYY-MM`. */
export const monthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);

/** Consumption of each valid segment between full tanks, or between full charges. */
const consumptionSegmentsSchema = z.array(
  z.object({
    startDate: isoDateSchema,
    endDate: isoDateSchema,
    distance: z.number().int(),
    quantity: z.number(),
    consumption: z.number(),
  }),
);

/** One energy of a plug-in hybrid, computed only from its own logs. */
const energyStatsSchema = z.object({
  /** Quantity per 100 units of distance, over all the distance between full tanks or full charges. */
  consumption: z.number().nullable(),
  /** Over all the distance driven, whatever the energy it was driven with. */
  costPerDistance: z.number().nullable(),
  spending: z.number(),
  consumptionBySegment: consumptionSegmentsSchema,
});

/**
 * Statistics of a vehicle (`GET /api/vehicles/:id/stats`). Distances, quantities and amounts are in
 * the units and currency they were stored in; ratios are null when there is not enough data.
 */
export const vehicleStatsSchema = z.object({
  distance: z.object({
    /** Last reading minus the first one. */
    driven: z.number().int().nullable(),
    perYear: z.number().int().nullable(),
    perMonth: z.number().int().nullable(),
  }),
  /** Quantity per 100 units of distance (L/100 km, kWh/100 km, gal/100 mi). Only fuel in a plug-in hybrid. */
  consumption: z.object({ average: z.number().nullable() }),
  /** Breakdown of the fuel logs of a plug-in hybrid; null in the other vehicles. */
  byEnergy: z.object({ fuel: energyStatsSchema, electricity: energyStatsSchema }).nullable(),
  costPerDistance: z.object({
    /** Fuel and charges, like every other `fuel` amount. */
    fuel: z.number().nullable(),
    maintenance: z.number().nullable(),
    expenses: z.number().nullable(),
    /** Cost of use per unit of distance: fuel + maintenance + expenses, without the purchase. */
    total: z.number().nullable(),
  }),
  spending: z.object({
    purchase: z.number().nullable(),
    fuel: z.number(),
    maintenance: z.number(),
    expenses: z.number(),
    /** Total cost of ownership: purchase + fuel + maintenance + expenses. */
    total: z.number(),
    /** Maintenance cost per category. */
    byCategory: z.array(z.object({ category: z.enum(MAINTENANCE_CATEGORIES), total: z.number() })),
    /** Expenses per category. */
    expensesByCategory: z.array(z.object({ category: z.enum(EXPENSE_CATEGORIES), total: z.number() })),
  }),
  series: z.object({
    distanceByMonth: z.array(z.object({ month: monthSchema, distance: z.number().int() })),
    /** Only fuel in a plug-in hybrid. */
    consumptionBySegment: consumptionSegmentsSchema,
    spendingByMonth: z.array(
      z.object({ month: monthSchema, fuel: z.number(), maintenance: z.number(), expenses: z.number() }),
    ),
  }),
});
export type VehicleStats = z.infer<typeof vehicleStatsSchema>;
