import { describe, expect, it, vi } from 'vitest';
import {
  axisFont,
  calibrate,
  createTextMeasurer,
  LONG_SERIES_LABEL_GAP,
  longSeriesTickCount,
  seriesDensity,
  widestLabel,
} from './series-density';

describe('seriesDensity', () => {
  it('keeps the defaults up to 60 points', () => {
    for (const length of [0, 1, 60]) {
      for (const width of [200, 1000]) {
        expect(seriesDensity(length, width, 60)).toEqual({
          long: false,
          interval: 'preserveEnd',
          animate: true,
        });
      }
    }
  });

  it('marks a series of 61 points as long', () => {
    for (const width of [200, 1000]) {
      expect(seriesDensity(61, width, 60)).toMatchObject({ long: true, animate: false });
    }
  });

  it('fits as many labels as their measured width and the gap allow, between 1 and 6', () => {
    // [plot width, label width, labels]
    const cases: [number, number, number][] = [
      [0, 50, 1],
      [Number.NaN, 50, 1],
      [200, Number.NaN, 1],
      // A phone: 2 dates with their year (~70 px), 3 month labels (~50 px), 1 label in a font twice as big.
      [200, 70, 2],
      [200, 50, 3],
      [200, 140, 1],
      // A wide screen.
      [335, 70, 4],
      [335, 50, 5],
      [1000, 70, 6],
      // Exactly the room of 4 labels, and 1 px less.
      [4 * (50 + LONG_SERIES_LABEL_GAP), 50, 4],
      [4 * (50 + LONG_SERIES_LABEL_GAP) - 1, 50, 3],
      // Not measured yet (no labels): as many as fit with the gap alone, at most 6.
      [200, 0, 6],
    ];
    for (const [plotWidth, labelWidth, ticks] of cases) {
      expect(longSeriesTickCount(plotWidth, labelWidth)).toBe(ticks);
    }
  });

  it('never lets two labels of a long series overlap', () => {
    for (const length of [61, 240, 3000]) {
      for (const plotWidth of [200, 335, 1000]) {
        for (const labelWidth of [40, 75, 120]) {
          const { interval } = seriesDensity(length, plotWidth, labelWidth);
          expect(typeof interval).toBe('number');
          const step = Number(interval) + 1;
          expect(Number.isInteger(step)).toBe(true);
          const labels = Math.ceil(length / step);
          expect(labels).toBeLessThanOrEqual(longSeriesTickCount(plotWidth, labelWidth));
          // Centers of consecutive labels on a point scale (the narrowest of Recharts' scales), at least as far
          // apart as a label and the gap whenever more than one label fits.
          if (labels > 1) {
            expect((step * plotWidth) / (length - 1)).toBeGreaterThanOrEqual(
              labelWidth + LONG_SERIES_LABEL_GAP,
            );
          }
        }
      }
    }
  });
});

describe('widestLabel', () => {
  it('measures each different label once and keeps the widest', () => {
    const measure = vi.fn((text: string) => text.length * 7);
    expect(widestLabel(['2 ene 2017', '22 sept 2017', '2 ene 2017', '9 may 2018'], measure)).toBe(84);
    expect(measure.mock.calls.map(([text]) => text)).toEqual(['2 ene 2017', '22 sept 2017', '9 may 2018']);
  });

  it('is 0 without labels', () => {
    expect(widestLabel([], () => 50)).toBe(0);
  });
});

describe('createTextMeasurer', () => {
  it('measures the texts with a canvas in the font of the axis', () => {
    const context = {
      font: '',
      measureText: vi.fn((text: string) => ({ width: text.length * 6.5 })),
    };
    const getContext = vi.fn(() => context);
    const createCanvas = vi.fn(() => ({ getContext }) as unknown as OffscreenCanvas);

    const measure = createTextMeasurer({ font: 'normal 400 12px Inter', size: 12 }, createCanvas);
    expect(measure('2 ene 2017')).toBe(65);
    expect(measure('22 sept 2017')).toBe(78);
    // One canvas per chart, not one per label.
    expect(createCanvas).toHaveBeenCalledTimes(1);
    expect(getContext).toHaveBeenCalledWith('2d');
    expect(context.font).toBe('normal 400 12px Inter');
    expect(context.measureText).toHaveBeenCalledTimes(2);
  });

  it('estimates the width from the length and the font size without a canvas', () => {
    expect(createTextMeasurer({ font: '12px sans-serif', size: 12 }, () => null)('2 ene 2017')).toBeCloseTo(
      72,
    );
    expect(createTextMeasurer({ font: '24px sans-serif', size: 24 }, () => null)('2 ene')).toBeCloseTo(72);
    // jsdom has no OffscreenCanvas: the default canvas falls back to the estimate.
    expect(createTextMeasurer({ font: '12px sans-serif', size: 12 })('ene 2017')).toBeCloseTo(57.6);
  });
});

describe('calibrate', () => {
  const measure = (text: string) => text.length * 10;

  it('scales every measure to the width the browser draws a label with', () => {
    // A minimum font size of 20 px in the computed style, but the label is drawn at 12 px.
    const scaled = calibrate(measure, { text: '2 ene 2017', width: 60 });
    expect(scaled('2 ene 2017')).toBeCloseTo(60);
    expect(scaled('22 sept 2017')).toBeCloseTo(72);
  });

  it('keeps the measure without a drawn label or a width', () => {
    for (const drawn of [null, undefined, { text: '2 ene', width: 0 }, { text: '', width: 30 }]) {
      expect(calibrate(measure, drawn)('2 ene 2017')).toBe(100);
    }
  });
});

describe('axisFont', () => {
  it('builds the canvas font from the computed style of an axis label', () => {
    const style = {
      fontStyle: 'italic',
      fontWeight: '600',
      fontSize: '20px',
      fontFamily: 'Inter, sans-serif',
    };
    expect(axisFont(style, 12)).toEqual({ font: 'italic 600 20px Inter, sans-serif', size: 20 });
  });

  it('falls back to the default size and a sans-serif font', () => {
    expect(axisFont(null, 12)).toEqual({ font: 'normal normal 12px sans-serif', size: 12 });
    const unreadable = { fontStyle: '', fontWeight: '', fontSize: '', fontFamily: '' };
    expect(axisFont(unreadable, 12)).toEqual({ font: 'normal normal 12px sans-serif', size: 12 });
  });
});
