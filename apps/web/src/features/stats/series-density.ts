/** Above this many points a series is «long»: no dots, no entry animation and a sparse X axis. */
export const LONG_SERIES_THRESHOLD = 60;
/** Least room, in px, for each X axis label of a long series (month dates are 49–58 px, dates with a year ~60–75). */
export const LONG_SERIES_TICK_SPACING = 70;
/** Fewest and most X axis labels of a long series. */
export const LONG_SERIES_MIN_TICKS = 2;
export const LONG_SERIES_MAX_TICKS = 6;

export interface SeriesDensity {
  long: boolean;
  /** `XAxis.interval`: Recharts' default for short series, every n-th label for long ones. */
  interval: 'preserveEnd' | number;
  /** `isAnimationActive` of the series. */
  animate: boolean;
}

/** Labels that fit on the X axis of a long series drawn `plotWidth` px wide: ⌊plotWidth / 70⌋ within [2, 6]. */
export function longSeriesTickCount(plotWidth: number): number {
  const fit = Math.floor(plotWidth / LONG_SERIES_TICK_SPACING);
  // NaN, 0 or negative widths (not measured yet) fall back to the fewest labels.
  if (!Number.isFinite(fit)) return LONG_SERIES_MIN_TICKS;
  return Math.min(LONG_SERIES_MAX_TICKS, Math.max(LONG_SERIES_MIN_TICKS, fit));
}

/**
 * How densely a chart `plotWidth` px wide draws a series of `length` points. A long series keeps all its
 * points (the data and the tooltip do not change), but skips what costs one SVG element or one DOM measure
 * per point.
 */
export function seriesDensity(length: number, plotWidth: number): SeriesDensity {
  if (length <= LONG_SERIES_THRESHOLD) return { long: false, interval: 'preserveEnd', animate: true };
  // A numeric interval shows one label every `interval + 1` points without measuring any label in the DOM.
  return { long: true, interval: Math.ceil(length / longSeriesTickCount(plotWidth)) - 1, animate: false };
}
