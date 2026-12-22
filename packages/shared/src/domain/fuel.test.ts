import { describe, expect, it } from 'vitest';
import { FUEL_TYPES, type FuelEnergy, type FuelType } from '../enums';
import {
  csvImportTarget,
  defaultFuelEnergy,
  editedFuelPrices,
  fuelEnergiesOf,
  fuelEnergyIssue,
  fuelEnergyUnit,
  fuelQuantityUnit,
  fuelTypeChange,
  resolveFuelPrices,
} from './fuel';

describe('fuelQuantityUnit', () => {
  it('uses kWh only for electric vehicles', () => {
    expect(fuelQuantityUnit('electric', 'l')).toBe('kwh');
    expect(fuelQuantityUnit('electric', 'gal')).toBe('kwh');
    expect(fuelQuantityUnit('gasoline', 'l')).toBe('l');
    expect(fuelQuantityUnit('diesel', 'gal')).toBe('gal');
    expect(fuelQuantityUnit('plugin_hybrid', 'l')).toBe('l');
    expect(fuelQuantityUnit('plugin_hybrid', 'gal')).toBe('gal');
  });
});

describe('energy of the fuel logs', () => {
  it('derives the unit from the energy', () => {
    expect(fuelEnergyUnit('fuel', 'l')).toBe('l');
    expect(fuelEnergyUnit('fuel', 'gal')).toBe('gal');
    expect(fuelEnergyUnit('electricity', 'l')).toBe('kwh');
    expect(fuelEnergyUnit('electricity', 'gal')).toBe('kwh');
  });

  it('admits both energies only in plug-in hybrids', () => {
    const special: Partial<Record<FuelType, { admitted: FuelEnergy[]; byDefault: FuelEnergy }>> = {
      plugin_hybrid: { admitted: ['fuel', 'electricity'], byDefault: 'fuel' },
      electric: { admitted: ['electricity'], byDefault: 'electricity' },
    };
    for (const fuelType of FUEL_TYPES) {
      const { admitted, byDefault } = special[fuelType] ?? { admitted: ['fuel'], byDefault: 'fuel' };
      expect(fuelEnergiesOf(fuelType), fuelType).toEqual(admitted);
      expect(defaultFuelEnergy(fuelType), fuelType).toBe(byDefault);
      expect(fuelEnergyIssue(fuelType, undefined), fuelType).toBeNull();
      for (const energy of ['fuel', 'electricity'] as const) {
        const issue = admitted.includes(energy)
          ? null
          : { path: 'energy', message: `A vehicle of type ${fuelType} does not admit the energy ${energy}` };
        expect(fuelEnergyIssue(fuelType, energy), `${fuelType} ${energy}`).toEqual(issue);
      }
    }
  });

  it.each<[FuelType, FuelType, FuelEnergy[], ReturnType<typeof fuelTypeChange>['kind'], FuelEnergy?]>([
    // Any type to a plug-in hybrid.
    ['gasoline', 'plugin_hybrid', ['fuel'], 'keep'],
    ['electric', 'plugin_hybrid', ['electricity'], 'keep'],
    // Between types of the same energy.
    ['gasoline', 'diesel', ['fuel'], 'keep'],
    // Between types of one energy each, which differ.
    ['gasoline', 'electric', ['fuel'], 'relabel', 'electricity'],
    ['electric', 'gasoline', ['electricity'], 'relabel', 'fuel'],
    // Out of a plug-in hybrid whose logs the new type admits.
    ['plugin_hybrid', 'gasoline', ['fuel'], 'keep'],
    ['plugin_hybrid', 'electric', ['electricity'], 'keep'],
    // Out of a plug-in hybrid with some log the new type does not admit.
    ['plugin_hybrid', 'gasoline', ['fuel', 'electricity'], 'rejected'],
    ['plugin_hybrid', 'gasoline', ['electricity'], 'rejected'],
    ['plugin_hybrid', 'electric', ['fuel', 'electricity'], 'rejected'],
    ['plugin_hybrid', 'electric', ['fuel'], 'rejected'],
    // Without logs.
    ['gasoline', 'electric', [], 'keep'],
    ['plugin_hybrid', 'electric', [], 'keep'],
  ])(
    'decides what a fuel type change does to the logs: %s to %s with %j',
    (from, to, stored, kind, energy) => {
      const change = fuelTypeChange(from, to, stored);
      expect(change.kind).toBe(kind);
      if (change.kind === 'relabel') expect(change.energy).toBe(energy);
      if (change.kind === 'rejected') {
        const other = to === 'electric' ? 'fuel' : 'electricity';
        expect(change.issue).toEqual({
          path: 'fuelType',
          message: `The vehicle has fuel logs with the energy ${other}, which the type ${to} does not admit`,
        });
      }
    },
  );

  it('builds the CSV target of a vehicle', () => {
    const units = { distanceUnit: 'mi', volumeUnit: 'gal' } as const;
    expect(csvImportTarget('gasoline', units)).toEqual({ distance: 'mi', quantity: 'gal', charges: false });
    expect(csvImportTarget('electric', units)).toEqual({ distance: 'mi', quantity: 'kwh', charges: false });
    expect(csvImportTarget('plugin_hybrid', units)).toEqual({
      distance: 'mi',
      quantity: 'gal',
      charges: true,
    });
  });
});

describe('resolveFuelPrices', () => {
  it('computes the price per unit rounded to 3 decimals', () => {
    expect(resolveFuelPrices({ quantity: 40, totalPrice: 58.36 })).toEqual({
      totalPrice: 58.36,
      pricePerUnit: 1.459,
    });
    // 50 / 3 = 16.6666...
    expect(resolveFuelPrices({ quantity: 3, totalPrice: 50 })).toEqual({
      totalPrice: 50,
      pricePerUnit: 16.667,
    });
  });

  it('computes the total price rounded to 2 decimals', () => {
    expect(resolveFuelPrices({ quantity: 40, pricePerUnit: 1.459 })).toEqual({
      totalPrice: 58.36,
      pricePerUnit: 1.459,
    });
    expect(resolveFuelPrices({ quantity: 35.27, pricePerUnit: 1.549 })).toEqual({
      totalPrice: 54.63,
      pricePerUnit: 1.549,
    });
    // 3 × 0.1 is 0.30000000000000004 in floating point.
    expect(resolveFuelPrices({ quantity: 3, pricePerUnit: 0.1 })).toEqual({
      totalPrice: 0.3,
      pricePerUnit: 0.1,
    });
  });

  it('keeps both prices when both are given', () => {
    expect(resolveFuelPrices({ quantity: 40, totalPrice: 60, pricePerUnit: 1.459 })).toEqual({
      totalPrice: 60,
      pricePerUnit: 1.459,
    });
  });

  it('throws without any price', () => {
    expect(() => resolveFuelPrices({ quantity: 40 })).toThrow();
  });
});

describe('editedFuelPrices', () => {
  const stored = { quantity: 40, totalPrice: 60 };

  it('keeps both prices sent', () => {
    expect(editedFuelPrices(stored, { quantity: 50, totalPrice: 70, pricePerUnit: 1.399 })).toEqual({
      totalPrice: 70,
      pricePerUnit: 1.399,
    });
  });

  it('recomputes the other price from the resulting quantity', () => {
    expect(editedFuelPrices(stored, { totalPrice: 58.36 })).toEqual({
      totalPrice: 58.36,
      pricePerUnit: 1.459,
    });
    expect(editedFuelPrices(stored, { quantity: 50, pricePerUnit: 1.5 })).toEqual({
      totalPrice: 75,
      pricePerUnit: 1.5,
    });
  });

  it('keeps the total when only the quantity changes', () => {
    expect(editedFuelPrices(stored, { quantity: 48 })).toEqual({ totalPrice: 60, pricePerUnit: 1.25 });
  });

  it('returns nothing without price or quantity', () => {
    expect(editedFuelPrices(stored, {})).toEqual({});
  });
});
