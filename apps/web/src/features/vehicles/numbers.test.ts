import { describe, expect, it } from 'vitest';
import { parseDecimal, parseInteger } from './numbers';

describe('parseInteger', () => {
  it.each([
    ['', null],
    ['132480', 132_480],
    ['132.480', 132_480],
    ['132,480', 132_480],
    ['132 480', 132_480],
    ['12a', Number.NaN],
    ['-5', Number.NaN],
  ])('%j -> %s', (input, expected) => {
    expect(parseInteger(input)).toBe(expected);
  });

  it.each([
    ['1.234', 1234],
    ['1,234', 1234],
    ['12 345', 12_345],
    ["1'234'567", 1_234_567],
    ['1’234', 1234],
    ['1.234.567', 1_234_567],
    ['12\u00a0345', 12_345],
    [' 15000 ', 15_000],
    ['007', 7],
  ])('accepts the thousands separators of %j -> %s', (input, expected) => {
    expect(parseInteger(input)).toBe(expected);
  });

  it.each([
    '1.5',
    '1,5',
    '12.34',
    '1.2345',
    '0.500',
    '1234.567',
    '1.234,567',
    '1,234.567',
    '1..234',
    '1.234.',
    '.234',
  ])('rejects %j, which is not a whole number with thousands separators', (input) => {
    expect(parseInteger(input)).toBeNaN();
  });
});

describe('parseDecimal', () => {
  it.each([
    ['', null],
    ['15000', 15_000],
    ['15.000', 15_000],
    ['1.234,56', 1_234.56],
    ['1,234.56', 1_234.56],
    ['99,9', 99.9],
    ['0.5', 0.5],
    ['abc', Number.NaN],
  ])('%j -> %s', (input, expected) => {
    expect(parseDecimal(input)).toBe(expected);
  });
});
