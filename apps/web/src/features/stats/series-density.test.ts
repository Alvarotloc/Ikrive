import { describe, expect, it } from 'vitest';
import { longSeriesTickCount, seriesDensity } from './series-density';

describe('seriesDensity', () => {
  it('keeps the defaults up to 60 points', () => {
    for (const length of [0, 1, 60]) {
      for (const width of [200, 1000]) {
        expect(seriesDensity(length, width)).toEqual({ long: false, interval: 'preserveEnd', animate: true });
      }
    }
  });

  it('marks a series of 61 points as long', () => {
    for (const width of [200, 1000]) {
      expect(seriesDensity(61, width)).toMatchObject({ long: true, animate: false });
    }
  });

  it('fits one label every 70 px between 2 and 6', () => {
    const cases: [number, number][] = [
      [0, 2],
      [Number.NaN, 2],
      [100, 2],
      [200, 2],
      [279, 3],
      [280, 4],
      [336, 4],
      [420, 6],
      [1000, 6],
    ];
    for (const [width, ticks] of cases) {
      expect(longSeriesTickCount(width)).toBe(ticks);
    }
  });

  it('shows at most the labels that fit on a long series', () => {
    for (const length of [61, 240, 3000]) {
      for (const width of [200, 336, 1000]) {
        const { interval } = seriesDensity(length, width);
        expect(typeof interval).toBe('number');
        const step = Number(interval);
        expect(Number.isInteger(step)).toBe(true);
        expect(step).toBeGreaterThanOrEqual(0);
        expect(Math.ceil(length / (step + 1))).toBeLessThanOrEqual(longSeriesTickCount(width));
      }
    }
  });
});
