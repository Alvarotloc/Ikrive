import { z } from 'zod';
import { resolveFuelPrices } from '../domain/fuel';
import { FUEL_ENERGIES } from '../enums';
import { MONEY_MAX, moneySchema, odometerValueSchema } from './common';
import { isoDateSchema } from './vehicles';

/** Fields of a refuel with both prices; the export zip reuses their limits. */
export const fuelLogFieldsSchema = z.object({
  date: isoDateSchema,
  /** Odometer at the time of the refuel. Creates or updates a linked `fuel` reading. */
  odometer: odometerValueSchema,
  /** No default: the services tell a missing energy apart (the vehicle's on create, unchanged on edit). */
  energy: z
    .enum(FUEL_ENERGIES)
    .optional()
    .describe(
      'Qué se repuso: `fuel` (cantidad en la unidad de volumen del usuario) o `electricity` (una carga, en kWh). ' +
        'Un vehículo `plugin_hybrid` admite las dos, uno `electric` solo `electricity` y el resto solo `fuel`; ' +
        'cualquier otra combinación da un 400. Sin este campo, un repostaje nuevo toma `electricity` en un ' +
        '`electric` y `fuel` en los demás, y uno editado conserva la que tenía.',
    ),
  /** In `fuelEnergyUnit(energy, settings.volumeUnit)`: litres, gallons or kWh. */
  quantity: z.number().positive().max(10_000),
  /** Decimal amounts in the user's currency. */
  totalPrice: moneySchema.positive(),
  pricePerUnit: moneySchema.positive(),
  fullTank: z.boolean().default(true),
  /** A previous refuel was not logged, so the consumption up to this one cannot be measured. */
  missedPrevious: z.boolean().default(false),
});

export type FuelPriceField = 'quantity' | 'totalPrice' | 'pricePerUnit';

/**
 * The issue of a computed price past MONEY_MAX or rounded to 0, on the field that was sent: the other
 * price, or the quantity when no price was sent. Null when every computed price is within the limits.
 */
export function computedFuelPriceIssue(
  sent: { quantity?: number; totalPrice?: number; pricePerUnit?: number },
  prices: { totalPrice?: number; pricePerUnit?: number },
): { path: FuelPriceField; message: string } | null {
  const blame = (other: 'totalPrice' | 'pricePerUnit'): FuelPriceField =>
    sent[other] !== undefined ? other : 'quantity';
  if (sent.totalPrice === undefined && prices.totalPrice !== undefined && prices.totalPrice > MONEY_MAX)
    return { path: blame('pricePerUnit'), message: `The computed totalPrice would exceed ${MONEY_MAX}` };
  if (sent.pricePerUnit === undefined && prices.pricePerUnit !== undefined && prices.pricePerUnit > MONEY_MAX)
    return { path: blame('totalPrice'), message: `The computed pricePerUnit would exceed ${MONEY_MAX}` };
  if (sent.totalPrice === undefined && prices.totalPrice !== undefined && prices.totalPrice <= 0)
    return { path: blame('pricePerUnit'), message: 'The computed totalPrice would round to 0' };
  if (sent.pricePerUnit === undefined && prices.pricePerUnit !== undefined && prices.pricePerUnit <= 0)
    return { path: blame('totalPrice'), message: 'The computed pricePerUnit would round to 0' };
  return null;
}

/** One of the two prices may be missing: it is computed from the quantity and the other one. */
export const createFuelLogSchema = fuelLogFieldsSchema
  .extend({ totalPrice: moneySchema.positive().optional(), pricePerUnit: moneySchema.positive().optional() })
  .refine((value) => value.totalPrice !== undefined || value.pricePerUnit !== undefined, {
    message: 'Either the total price or the price per unit is required',
    path: ['totalPrice'],
  })
  .transform((value, ctx) => {
    const prices = resolveFuelPrices(value);
    const issue = computedFuelPriceIssue(value, prices);
    if (issue) {
      ctx.addIssue({ code: 'custom', path: [issue.path], message: issue.message });
      return z.NEVER;
    }
    return { ...value, ...prices };
  });
export type CreateFuelLog = z.infer<typeof createFuelLogSchema>;
export type CreateFuelLogInput = z.input<typeof createFuelLogSchema>;

export const updateFuelLogSchema = fuelLogFieldsSchema
  // No defaults here: a partial PATCH must not reset the flags.
  .extend({ fullTank: z.boolean(), missedPrevious: z.boolean() })
  .partial();
export type UpdateFuelLog = z.infer<typeof updateFuelLogSchema>;
export type UpdateFuelLogInput = z.input<typeof updateFuelLogSchema>;

export const fuelLogSchema = z.object({
  id: z.string(),
  vehicleId: z.string(),
  date: isoDateSchema,
  odometer: z.number().int(),
  energy: z.enum(FUEL_ENERGIES),
  quantity: z.number(),
  totalPrice: z.number(),
  pricePerUnit: z.number(),
  fullTank: z.boolean(),
  missedPrevious: z.boolean(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type FuelLog = z.infer<typeof fuelLogSchema>;

export const fuelLogParamsSchema = z.object({ id: z.string().min(1), logId: z.string().min(1) });
