import { describe, expect, it } from 'vitest';
import { computedFuelPriceIssue, createFuelLogSchema, updateFuelLogSchema } from './fuel-logs';

const valid = { date: '2026-05-10', odometer: 45_000, quantity: 40, totalPrice: 58.36 } as const;

describe('createFuelLogSchema', () => {
  it('requires at least one price', () => {
    const { totalPrice: _totalPrice, ...withoutPrices } = valid;
    const result = createFuelLogSchema.safeParse(withoutPrices);
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(['totalPrice']);
    expect(createFuelLogSchema.parse(valid)).toMatchObject({ totalPrice: 58.36, pricePerUnit: 1.459 });
    expect(createFuelLogSchema.parse({ ...withoutPrices, pricePerUnit: 1.459 })).toMatchObject({
      totalPrice: 58.36,
      pricePerUnit: 1.459,
    });
  });

  it('rejects non-positive quantity and prices', () => {
    for (const payload of [
      { ...valid, quantity: 0 },
      { ...valid, quantity: -5 },
      { ...valid, quantity: 10_001 },
      { ...valid, totalPrice: 0 },
      { ...valid, totalPrice: -1 },
      { ...valid, pricePerUnit: 0 },
    ]) {
      expect(createFuelLogSchema.safeParse(payload).success, JSON.stringify(payload)).toBe(false);
    }
    expect(updateFuelLogSchema.safeParse({ quantity: 0 }).success).toBe(false);
    expect(updateFuelLogSchema.safeParse({ pricePerUnit: -1.5 }).success).toBe(false);
  });

  it('requires the odometer on create', () => {
    const { odometer: _odometer, ...withoutOdometer } = valid;
    expect(createFuelLogSchema.safeParse(withoutOdometer).success).toBe(false);
    expect(createFuelLogSchema.safeParse({ ...valid, odometer: null }).success).toBe(false);
    expect(createFuelLogSchema.safeParse({ ...valid, odometer: 45_000.5 }).success).toBe(false);
    expect(updateFuelLogSchema.safeParse({ odometer: null }).success).toBe(false);
  });

  it('defaults fullTank and missedPrevious on create only', () => {
    expect(createFuelLogSchema.parse(valid)).toMatchObject({ fullTank: true, missedPrevious: false });
    expect(createFuelLogSchema.parse({ ...valid, fullTank: false, missedPrevious: true })).toMatchObject({
      fullTank: false,
      missedPrevious: true,
    });
    expect(updateFuelLogSchema.parse({ quantity: 30 })).toEqual({ quantity: 30 });
    expect(updateFuelLogSchema.parse({ fullTank: false })).toEqual({ fullTank: false });
  });

  it('leaves a missing energy undefined on create and edit', () => {
    expect(createFuelLogSchema.parse(valid).energy).toBeUndefined();
    expect(updateFuelLogSchema.parse({ quantity: 30 })).toEqual({ quantity: 30 });
    for (const energy of ['fuel', 'electricity'] as const) {
      expect(createFuelLogSchema.parse({ ...valid, energy }).energy).toBe(energy);
      expect(updateFuelLogSchema.parse({ energy })).toEqual({ energy });
    }
    for (const energy of ['diesel', '', null]) {
      for (const result of [
        createFuelLogSchema.safeParse({ ...valid, energy }),
        updateFuelLogSchema.safeParse({ energy }),
      ]) {
        expect(result.error?.issues.map((issue) => issue.path)).toEqual([['energy']]);
      }
    }
  });

  it('rejects a computed price over the money limit on the sent field', () => {
    const { totalPrice: _totalPrice, ...base } = valid;
    for (const [payload, path] of [
      [{ ...base, quantity: 10_000, pricePerUnit: 100_000.001 }, 'pricePerUnit'],
      [{ ...base, quantity: 0.001, totalPrice: 1_000_000.01 }, 'totalPrice'],
    ] as const) {
      const result = createFuelLogSchema.safeParse(payload);
      expect(result.success, JSON.stringify(payload)).toBe(false);
      expect(result.error?.issues).toEqual([expect.objectContaining({ code: 'custom', path: [path] })]);
    }
  });

  it('accepts a computed price at the money limit', () => {
    const { totalPrice: _totalPrice, ...base } = valid;
    expect(createFuelLogSchema.parse({ ...base, quantity: 10_000, pricePerUnit: 100_000 })).toMatchObject({
      totalPrice: 1_000_000_000,
      pricePerUnit: 100_000,
    });
    expect(createFuelLogSchema.parse({ ...base, quantity: 0.001, totalPrice: 1_000_000 })).toMatchObject({
      totalPrice: 1_000_000,
      pricePerUnit: 1_000_000_000,
    });
  });

  it('rejects a computed price that rounds to 0 on the sent field', () => {
    const { totalPrice: _totalPrice, ...base } = valid;
    for (const [payload, path] of [
      [{ ...base, quantity: 10_000, totalPrice: 0.01 }, 'totalPrice'],
      [{ ...base, quantity: 1, pricePerUnit: 0.004 }, 'pricePerUnit'],
    ] as const) {
      const result = createFuelLogSchema.safeParse(payload);
      expect(result.success, JSON.stringify(payload)).toBe(false);
      expect(result.error?.issues).toEqual([expect.objectContaining({ code: 'custom', path: [path] })]);
    }
  });

  it('accepts the smallest positive computed price', () => {
    const { totalPrice: _totalPrice, ...base } = valid;
    expect(createFuelLogSchema.parse({ ...base, quantity: 10_000, totalPrice: 5 })).toMatchObject({
      totalPrice: 5,
      pricePerUnit: 0.001,
    });
    expect(createFuelLogSchema.parse({ ...base, quantity: 0.5, pricePerUnit: 0.01 })).toMatchObject({
      totalPrice: 0.01,
      pricePerUnit: 0.01,
    });
  });
});

describe('computedFuelPriceIssue', () => {
  it('blames the quantity when no price was sent', () => {
    expect(computedFuelPriceIssue({ quantity: 0.5 }, { totalPrice: 1e9, pricePerUnit: 2e9 })).toEqual({
      path: 'quantity',
      message: 'The computed pricePerUnit would exceed 1000000000',
    });
    expect(computedFuelPriceIssue({ quantity: 0.5 }, { totalPrice: 1e9, pricePerUnit: 1e9 })).toBeNull();
  });

  it('blames the quantity when the computed price rounds to 0', () => {
    expect(computedFuelPriceIssue({ quantity: 10_000 }, { totalPrice: 0.01, pricePerUnit: 0 })).toEqual({
      path: 'quantity',
      message: 'The computed pricePerUnit would round to 0',
    });
  });

  it('ignores the prices that were sent', () => {
    const sent = { totalPrice: 2e9, pricePerUnit: 2e9 };
    expect(computedFuelPriceIssue(sent, sent)).toBeNull();
    expect(computedFuelPriceIssue({ totalPrice: 2e9 }, { totalPrice: 2e9, pricePerUnit: 1 })).toBeNull();
    expect(computedFuelPriceIssue({ pricePerUnit: 3e9 }, { totalPrice: 2e9, pricePerUnit: 3e9 })).toEqual({
      path: 'pricePerUnit',
      message: 'The computed totalPrice would exceed 1000000000',
    });
    expect(computedFuelPriceIssue({}, {})).toBeNull();
  });
});
