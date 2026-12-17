/** Above this many points a series is «long»: no dots, no entry animation and a sparse X axis. */
export const LONG_SERIES_THRESHOLD = 60;
/** Least room, in px, between two X axis labels of a long series. */
export const LONG_SERIES_LABEL_GAP = 12;
/** Fewest and most X axis labels of a long series. */
export const LONG_SERIES_MIN_TICKS = 1;
export const LONG_SERIES_MAX_TICKS = 6;

export interface SeriesDensity {
  long: boolean;
  /** `XAxis.interval`: Recharts' default for short series, every n-th label for long ones. */
  interval: 'preserveEnd' | number;
  /** `isAnimationActive` of the series. */
  animate: boolean;
}

/**
 * Labels `labelWidth` px wide that fit on the X axis of a long series drawn `plotWidth` px wide, each with
 * `LONG_SERIES_LABEL_GAP` px around it: ⌊plotWidth / (labelWidth + gap)⌋ within [1, 6].
 */
export function longSeriesTickCount(plotWidth: number, labelWidth: number): number {
  const fit = Math.floor(plotWidth / (Math.max(0, labelWidth) + LONG_SERIES_LABEL_GAP));
  // NaN, 0 or negative widths (not measured yet) fall back to the fewest labels.
  if (!Number.isFinite(fit)) return LONG_SERIES_MIN_TICKS;
  return Math.min(LONG_SERIES_MAX_TICKS, Math.max(LONG_SERIES_MIN_TICKS, fit));
}

/**
 * How densely a chart `plotWidth` px wide draws a series of `length` points whose widest X axis label is
 * `labelWidth` px. A long series keeps all its points (the data and the tooltip do not change), but skips
 * what costs one SVG element or one DOM measure per point.
 */
export function seriesDensity(length: number, plotWidth: number, labelWidth: number): SeriesDensity {
  if (length <= LONG_SERIES_THRESHOLD) return { long: false, interval: 'preserveEnd', animate: true };
  // A numeric interval shows one label every `interval + 1` points without measuring any label in the DOM.
  // Consecutive labels are then at least plotWidth / count px apart, so they never overlap.
  const count = longSeriesTickCount(plotWidth, labelWidth);
  return { long: true, interval: Math.ceil(length / count) - 1, animate: false };
}

/** Width, in px, of a text in the font of the axis. */
export type MeasureText = (text: string) => number;

/** Width of the widest of `labels`, measuring each different label once. 0 without labels. */
export function widestLabel(labels: Iterable<string>, measure: MeasureText): number {
  let widest = 0;
  for (const label of new Set(labels)) widest = Math.max(widest, measure(label));
  return widest;
}

/** A label as the browser draws it: its text and its width in px. */
export interface DrawnLabel {
  text: string;
  width: number;
}

/**
 * `measure` scaled by how wide the browser really draws `drawn`. The computed font of an SVG label is not
 * always the one it is drawn in (a minimum font size set in Chrome changes the first, not the second), so a
 * drawn label corrects every measure. Without a drawn label, or one that cannot be measured, `measure` as is.
 */
export function calibrate(measure: MeasureText, drawn: DrawnLabel | null | undefined): MeasureText {
  if (!drawn || !(drawn.width > 0)) return measure;
  const expected = measure(drawn.text);
  if (!(expected > 0)) return measure;
  const scale = drawn.width / expected;
  return (text) => measure(text) * scale;
}

/** Average width of a character relative to the font size: a little more than the digits and lowercase letters of a sans-serif font. */
const FALLBACK_CHARACTER_WIDTH = 0.6;

/** The font of the axis labels, as `CanvasRenderingContext2D.font` and its size in px. */
export interface AxisFont {
  font: string;
  size: number;
}

/**
 * Measures texts in `font` with a canvas. Without one (old browsers, jsdom), estimates them from their
 * length and the font size.
 */
export function createTextMeasurer(
  { font, size }: AxisFont,
  createCanvas: () => OffscreenCanvas | null = () =>
    typeof OffscreenCanvas === 'undefined' ? null : new OffscreenCanvas(1, 1),
): MeasureText {
  const context = createCanvas()?.getContext('2d');
  if (!context) return (text) => text.length * size * FALLBACK_CHARACTER_WIDTH;
  context.font = font;
  return (text) => context.measureText(text).width;
}

/** What `axisFont` reads of a computed style. */
export type FontStyle = Pick<CSSStyleDeclaration, 'fontFamily' | 'fontSize' | 'fontStyle' | 'fontWeight'>;

/**
 * The font of the axis labels from the computed style of one of them (or of their chart before Recharts
 * draws them), so that the measures follow the page font and a minimum font size set in the browser.
 * `defaultSize` stands in for a missing or unreadable size.
 */
export function axisFont(style: FontStyle | null | undefined, defaultSize: number): AxisFont {
  const parsed = Number.parseFloat(style?.fontSize ?? '');
  const size = Number.isFinite(parsed) && parsed > 0 ? parsed : defaultSize;
  const family = style?.fontFamily || 'sans-serif';
  const weight = style?.fontWeight || 'normal';
  const fontStyle = style?.fontStyle || 'normal';
  return { font: `${fontStyle} ${weight} ${size}px ${family}`, size };
}
