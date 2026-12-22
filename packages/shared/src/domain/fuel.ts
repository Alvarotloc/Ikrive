import type { DistanceUnit, FuelEnergy, FuelQuantityUnit, FuelType, VolumeUnit } from '../enums';

/** Energies a vehicle admits in its fuel logs: only a plug-in hybrid takes both. */
export function fuelEnergiesOf(fuelType: FuelType): readonly FuelEnergy[] {
  if (fuelType === 'plugin_hybrid') return ['fuel', 'electricity'];
  return fuelType === 'electric' ? ['electricity'] : ['fuel'];
}

/** Energy of a fuel log that does not say it: `fuel` in a plug-in hybrid. */
export function defaultFuelEnergy(fuelType: FuelType): FuelEnergy {
  return fuelType === 'electric' ? 'electricity' : 'fuel';
}

/** Unit of a fuel log's quantity. It is not stored: charges are in kWh and fuel in the user's volume unit. */
export function fuelEnergyUnit(energy: FuelEnergy, volumeUnit: VolumeUnit): FuelQuantityUnit {
  return energy === 'electricity' ? 'kwh' : volumeUnit;
}

/** Unit of the vehicle's default energy: kWh in an electric one, the user's volume unit in the rest. */
export function fuelQuantityUnit(fuelType: FuelType, volumeUnit: VolumeUnit): FuelQuantityUnit {
  return fuelEnergyUnit(defaultFuelEnergy(fuelType), volumeUnit);
}

/** The issue of an energy the vehicle does not admit; null when it does or when none was sent. */
export function fuelEnergyIssue(
  fuelType: FuelType,
  energy: FuelEnergy | undefined,
): { path: 'energy'; message: string } | null {
  if (energy === undefined || fuelEnergiesOf(fuelType).includes(energy)) return null;
  return { path: 'energy', message: `A vehicle of type ${fuelType} does not admit the energy ${energy}` };
}

export type FuelTypeChange =
  | { kind: 'keep' }
  | { kind: 'relabel'; energy: FuelEnergy }
  | { kind: 'rejected'; issue: { path: 'fuelType'; message: string } };

/**
 * What to do with the fuel logs when the fuel type of their vehicle changes (`stored`: the distinct
 * energies they have). Out of a plug-in hybrid the energy follows from the vehicle, so changing the type
 * corrects it and the logs are relabelled. In a plug-in hybrid it is a fact of each log and is never
 * reinterpreted: the change is rejected when the new type does not admit it.
 */
export function fuelTypeChange(from: FuelType, to: FuelType, stored: readonly FuelEnergy[]): FuelTypeChange {
  const admitted = fuelEnergiesOf(to);
  const rejected = stored.filter((energy) => !admitted.includes(energy));
  if (rejected.length === 0) return { kind: 'keep' };
  if (from !== 'plugin_hybrid') return { kind: 'relabel', energy: defaultFuelEnergy(to) };
  return {
    kind: 'rejected',
    issue: {
      path: 'fuelType',
      message: `The vehicle has fuel logs with the energy ${rejected.join(', ')}, which the type ${to} does not admit`,
    },
  };
}

/** `target` of the CSV parser for a vehicle: `charges` when some rows may be charges and others fuel. */
export function csvImportTarget(
  fuelType: FuelType,
  { distanceUnit, volumeUnit }: { distanceUnit: DistanceUnit; volumeUnit: VolumeUnit },
): { distance: DistanceUnit; quantity: FuelQuantityUnit; charges: boolean } {
  return {
    distance: distanceUnit,
    quantity: fuelQuantityUnit(fuelType, volumeUnit),
    charges: fuelType === 'plugin_hybrid',
  };
}

const round = (value: number, decimals: number) => {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
};

export interface FuelPricesInput {
  quantity: number;
  totalPrice?: number;
  pricePerUnit?: number;
}

/**
 * Completes the price that is missing from the quantity and the other one: the total is rounded to
 * cents (2 decimals) and the price per unit to 3 decimals, as pumps show it. When both are given they
 * are kept as they are, because tickets round them separately.
 */
export function resolveFuelPrices({ quantity, totalPrice, pricePerUnit }: FuelPricesInput): {
  totalPrice: number;
  pricePerUnit: number;
} {
  if (totalPrice !== undefined && pricePerUnit !== undefined) return { totalPrice, pricePerUnit };
  if (totalPrice !== undefined) return { totalPrice, pricePerUnit: round(totalPrice / quantity, 3) };
  if (pricePerUnit !== undefined) return { totalPrice: round(quantity * pricePerUnit, 2), pricePerUnit };
  throw new Error('Either the total price or the price per unit is required');
}

/**
 * Prices of an edited fuel log. Both sent: kept as they are. One sent: the other one is recomputed
 * from the resulting quantity. Only the quantity sent: the total is kept and the price per unit
 * recomputed. Neither: nothing changes (`{}`).
 */
export function editedFuelPrices(
  stored: { quantity: number; totalPrice: number },
  { quantity, totalPrice, pricePerUnit }: { quantity?: number; totalPrice?: number; pricePerUnit?: number },
): { totalPrice?: number; pricePerUnit?: number } {
  if (totalPrice !== undefined && pricePerUnit !== undefined) return { totalPrice, pricePerUnit };
  const resulting = quantity ?? stored.quantity;
  if (totalPrice !== undefined) return resolveFuelPrices({ quantity: resulting, totalPrice });
  if (pricePerUnit !== undefined) return resolveFuelPrices({ quantity: resulting, pricePerUnit });
  if (quantity !== undefined)
    return resolveFuelPrices({ quantity: resulting, totalPrice: stored.totalPrice });
  return {};
}
