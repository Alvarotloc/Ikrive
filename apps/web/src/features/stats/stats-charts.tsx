import { defaultFuelEnergy, type FuelEnergy, type FuelType, type VehicleStats } from '@ikrive/shared';
import {
  type CSSProperties,
  type ReactNode,
  type RefObject,
  useCallback,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { categorySpendingRows } from './category-spending';
import { spansSeveralYears } from './format';
import {
  type AxisFont,
  axisFont,
  calibrate,
  createTextMeasurer,
  type DrawnLabel,
  LONG_SERIES_THRESHOLD,
  seriesDensity,
  widestLabel,
} from './series-density';
import { useStatsFormat } from './use-stats-format';

const CHART_HEIGHT = 240;
// The first paint uses this size until the container is measured (and in jsdom, which never measures it).
const INITIAL_DIMENSION = { width: 480, height: CHART_HEIGHT };
/** Width of the Y axis of the time series charts. */
const Y_AXIS_WIDTH = 56;
/** Left and right margins of the time series charts together (5 + 5 px). */
const CHART_MARGIN_X = 10;
/** Margins of the time series charts: set here so that `usePlotWidth` does not rely on Recharts' default. */
const TIME_SERIES_MARGIN = { top: 5, right: CHART_MARGIN_X / 2, bottom: 5, left: CHART_MARGIN_X / 2 };

/** Width of the plot area (the container minus the Y axis and the side margins), and the callback that measures it. */
function usePlotWidth(): [number, (width: number) => void] {
  const [plotWidth, setPlotWidth] = useState(INITIAL_DIMENSION.width - Y_AXIS_WIDTH - CHART_MARGIN_X);
  // React does not render again when the width has not changed.
  const onResize = useCallback((width: number) => setPlotWidth(width - Y_AXIS_WIDTH - CHART_MARGIN_X), []);
  return [plotWidth, onResize];
}

/** Font size of the axis labels, in px. */
const TICK_FONT_SIZE = 12;
/** The font of the axis labels until the chart is drawn: the size of `tick` in the browser's sans-serif font. */
const INITIAL_AXIS_FONT = axisFont(null, TICK_FONT_SIZE);

/** What the X axis labels of a chart are measured with: their font and one of them as the browser draws it. */
interface AxisLabelMeasure {
  font: AxisFont;
  drawn: DrawnLabel | null;
}

const sameMeasure = (a: AxisLabelMeasure, b: AxisLabelMeasure) =>
  a.font.font === b.font.font &&
  a.font.size === b.font.size &&
  a.drawn?.text === b.drawn?.text &&
  a.drawn?.width === b.drawn?.width;

/**
 * Width of the widest X axis label of a long series (`formatLabel` of the `key` of each point), and the ref of
 * the chart figure whose axis it is measured in. On every render, the font and the drawn width of the first
 * label are read once (one computed style and one text length per chart, not one per label); then every
 * label is measured with a canvas in that font, scaled to the drawn width.
 * Short series are not measured: Recharts' default interval measures their few labels itself.
 */
function useXAxisLabelWidth<K extends string>(
  series: readonly Record<K, string>[],
  key: K,
  formatLabel: (value: string) => string,
): [number, RefObject<HTMLElement | null>] {
  const figureRef = useRef<HTMLElement>(null);
  const [measure, setMeasure] = useState<AxisLabelMeasure>({ font: INITIAL_AXIS_FONT, drawn: null });
  const long = series.length > LONG_SERIES_THRESHOLD;

  useLayoutEffect(() => {
    if (!long) return;
    const figure = figureRef.current;
    // The first label is always the first point's (`interval` counts from it): the same text on every render.
    const label = figure?.querySelector<SVGTextElement>(
      '.recharts-xAxis-tick-labels .recharts-cartesian-axis-tick-value',
    );
    let next: AxisLabelMeasure = { font: INITIAL_AXIS_FONT, drawn: null };
    if (label) {
      // jsdom has no text layout.
      const width = typeof label.getComputedTextLength === 'function' ? label.getComputedTextLength() : 0;
      next = {
        font: axisFont(getComputedStyle(label), TICK_FONT_SIZE),
        drawn: width > 0 ? { text: label.textContent, width } : null,
      };
    } else if (figure) {
      // Before Recharts draws a label: the font of the chart in the size of `tick`.
      const { fontFamily, fontStyle, fontWeight } = getComputedStyle(figure);
      next = {
        font: axisFont({ fontFamily, fontStyle, fontWeight, fontSize: '' }, TICK_FONT_SIZE),
        drawn: null,
      };
    }
    // The same measure keeps the same state, so React does not render again.
    setMeasure((current) => (sameMeasure(current, next) ? current : next));
  });

  const width = useMemo(() => {
    if (!long) return 0;
    const measureText = calibrate(createTextMeasurer(measure.font), measure.drawn);
    return widestLabel(
      series.map((point) => formatLabel(point[key])),
      measureText,
    );
  }, [long, series, key, formatLabel, measure]);
  return [width, figureRef];
}

/** Height of a row of «Spending per category»: below it the axis would skip category names. */
const CATEGORY_ROW_HEIGHT = 22;
/** What the category chart takes besides its rows: the number axis, the legend and the margins. */
const CATEGORY_CHART_CHROME = 70;

// Theme tokens: the dark mode switches them, so the charts follow it with no extra code.
// Other expenses use the warning amber: `--color-deep` is almost the card in dark mode and almost the fuel
// series in light mode, while the amber stands out from both teal series and the card in both themes.
const COLORS = {
  primary: 'var(--color-primary)',
  fuel: 'var(--color-primary)',
  maintenance: 'var(--color-accent-strong)',
  expenses: 'var(--color-warning)',
  grid: 'var(--color-border)',
  text: 'var(--color-muted-foreground)',
};

const tick = { fill: COLORS.text, fontSize: TICK_FONT_SIZE };
const axis = { stroke: COLORS.grid };
const tooltipStyle: CSSProperties = {
  background: 'var(--color-card)',
  border: '1px solid var(--color-border)',
  borderRadius: 8,
  color: 'var(--color-foreground)',
  fontSize: 13,
};
const tooltipCursor = { fill: 'var(--color-accent)', opacity: 0.4 };

/** A chart with its caption, or the text that explains what is missing when there is no data. */
export function ChartFigure({
  title,
  empty,
  emptyText,
  height = CHART_HEIGHT,
  onResize,
  figureRef,
  children,
}: {
  title: string;
  empty: boolean;
  emptyText: string;
  /** Height of the chart, `CHART_HEIGHT` by default. */
  height?: number;
  /** Called with the measured width of the chart container. */
  onResize?: (width: number) => void;
  /** Ref of the `figure` element. */
  figureRef?: RefObject<HTMLElement | null>;
  children: ReactNode;
}) {
  // Not every browser (nor jsdom) names a figure after its caption: link them explicitly.
  const captionId = useId();
  return (
    <figure
      ref={figureRef}
      aria-labelledby={captionId}
      className="grid min-w-0 content-start gap-3 rounded-lg border bg-card/70 p-4"
    >
      <figcaption id={captionId} className="label-caps">
        {title}
      </figcaption>
      {empty ? (
        <p className="py-3 text-sm text-muted-foreground">{emptyText}</p>
      ) : (
        <ResponsiveContainer
          width="100%"
          height={height}
          initialDimension={{ ...INITIAL_DIMENSION, height }}
          onResize={(width) => onResize?.(width)}
        >
          {children}
        </ResponsiveContainer>
      )}
    </figure>
  );
}

/** The consumption per segment of one energy, in its unit. */
function ConsumptionChart({
  title,
  emptyText,
  energy,
  segments,
}: {
  title: string;
  emptyText: string;
  energy: FuelEnergy;
  segments: VehicleStats['series']['consumptionBySegment'];
}) {
  const { t } = useTranslation();
  const format = useStatsFormat(energy);
  const [plotWidth, onResize] = usePlotWidth();
  // With segments in more than one year, an axis label without its year could be any of them.
  const withYear = useMemo(() => spansSeveralYears(segments.map((segment) => segment.endDate)), [segments]);
  const formatTick = withYear ? format.shortDateWithYear : format.shortDate;
  const [labelWidth, figureRef] = useXAxisLabelWidth(segments, 'endDate', formatTick);
  const density = seriesDensity(segments.length, plotWidth, labelWidth);

  return (
    <ChartFigure
      title={title}
      empty={segments.length === 0}
      emptyText={emptyText}
      onResize={onResize}
      figureRef={figureRef}
    >
      <LineChart data={segments} margin={TIME_SERIES_MARGIN}>
        <CartesianGrid vertical={false} stroke={COLORS.grid} />
        <XAxis
          dataKey="endDate"
          tickFormatter={formatTick}
          tick={tick}
          interval={density.interval}
          {...axis}
        />
        <YAxis
          tickFormatter={format.number}
          tick={tick}
          width={Y_AXIS_WIDTH}
          allowDecimals={false}
          {...axis}
        />
        <Tooltip
          contentStyle={tooltipStyle}
          labelFormatter={(_, payload) => {
            const segment = payload[0]?.payload as (typeof segments)[number] | undefined;
            if (!segment) return null;
            return (
              <>
                {`${format.date(segment.startDate)} – ${format.date(segment.endDate)}`}
                <br />
                {format.distance(segment.distance)}
              </>
            );
          }}
          formatter={(value) => format.consumption(Number(value))}
        />
        <Line
          dataKey="consumption"
          name={t('stats.series.consumption')}
          stroke={COLORS.primary}
          strokeWidth={2}
          dot={density.long ? false : { r: 3, fill: COLORS.primary }}
          isAnimationActive={density.animate}
          type="linear"
        />
      </LineChart>
    </ChartFigure>
  );
}

/**
 * The statistics charts: distance and spending per month, consumption per segment (one chart per energy in a
 * plug-in hybrid) and spending per category (maintenance and other expenses together).
 */
export function StatsCharts({ stats, fuelType }: { stats: VehicleStats; fuelType: FuelType }) {
  const { t } = useTranslation();
  const energy = defaultFuelEnergy(fuelType);
  const format = useStatsFormat(energy);
  const { byEnergy } = stats;
  const { distanceByMonth, consumptionBySegment, spendingByMonth } = stats.series;
  const byCategory = categorySpendingRows(stats.spending, t);
  const [distanceWidth, onDistanceResize] = usePlotWidth();
  const [spendingWidth, onSpendingResize] = usePlotWidth();
  const [distanceLabelWidth, distanceRef] = useXAxisLabelWidth(distanceByMonth, 'month', format.month);
  const [spendingLabelWidth, spendingRef] = useXAxisLabelWidth(spendingByMonth, 'month', format.month);
  // Long histories keep every point, but drop the dots, the entry animation and the labels that do not fit.
  const distance = seriesDensity(distanceByMonth.length, distanceWidth, distanceLabelWidth);
  const spending = seriesDensity(spendingByMonth.length, spendingWidth, spendingLabelWidth);

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <ChartFigure
        title={t('stats.charts.distanceByMonth')}
        empty={distanceByMonth.length === 0}
        emptyText={t('stats.empty.distanceByMonth')}
        onResize={onDistanceResize}
        figureRef={distanceRef}
      >
        <BarChart data={distanceByMonth} margin={TIME_SERIES_MARGIN}>
          <CartesianGrid vertical={false} stroke={COLORS.grid} />
          <XAxis
            dataKey="month"
            tickFormatter={format.month}
            tick={tick}
            interval={distance.interval}
            {...axis}
          />
          <YAxis
            tickFormatter={format.number}
            tick={tick}
            width={Y_AXIS_WIDTH}
            allowDecimals={false}
            {...axis}
          />
          <Tooltip
            contentStyle={tooltipStyle}
            cursor={tooltipCursor}
            labelFormatter={(label) => format.month(String(label))}
            formatter={(value) => format.distance(Number(value))}
          />
          <Bar
            dataKey="distance"
            name={t('stats.series.distance')}
            fill={COLORS.primary}
            radius={[4, 4, 0, 0]}
            isAnimationActive={distance.animate}
          />
        </BarChart>
      </ChartFigure>

      {byEnergy ? (
        <>
          <ConsumptionChart
            title={t('stats.charts.consumptionFuel')}
            emptyText={t('stats.empty.consumptionBySegment')}
            energy="fuel"
            segments={byEnergy.fuel.consumptionBySegment}
          />
          <ConsumptionChart
            title={t('stats.charts.consumptionElectricity')}
            emptyText={t('stats.empty.consumptionElectricity')}
            energy="electricity"
            segments={byEnergy.electricity.consumptionBySegment}
          />
        </>
      ) : (
        <ConsumptionChart
          title={t('stats.charts.consumptionBySegment')}
          emptyText={t('stats.empty.consumptionBySegment')}
          energy={energy}
          segments={consumptionBySegment}
        />
      )}

      <ChartFigure
        title={t('stats.charts.spendingByMonth')}
        empty={spendingByMonth.length === 0}
        emptyText={t('stats.empty.spendingByMonth')}
        onResize={onSpendingResize}
        figureRef={spendingRef}
      >
        <BarChart data={spendingByMonth} margin={TIME_SERIES_MARGIN}>
          <CartesianGrid vertical={false} stroke={COLORS.grid} />
          <XAxis
            dataKey="month"
            tickFormatter={format.month}
            tick={tick}
            interval={spending.interval}
            {...axis}
          />
          <YAxis tickFormatter={format.number} tick={tick} width={Y_AXIS_WIDTH} {...axis} />
          <Tooltip
            contentStyle={tooltipStyle}
            cursor={tooltipCursor}
            labelFormatter={(label) => format.month(String(label))}
            formatter={(value) => format.money(Number(value))}
          />
          {/* Recharts colors the legend text like its series: keep it readable on both themes. */}
          <Legend
            wrapperStyle={{ fontSize: 13 }}
            formatter={(value) => <span style={{ color: 'var(--color-foreground)' }}>{value}</span>}
          />
          <Bar
            dataKey="fuel"
            name={byEnergy ? t('stats.series.fuelAndCharges') : t('stats.series.fuel')}
            stackId="spending"
            fill={COLORS.fuel}
            isAnimationActive={spending.animate}
          />
          <Bar
            dataKey="maintenance"
            name={t('stats.series.maintenance')}
            stackId="spending"
            fill={COLORS.maintenance}
            isAnimationActive={spending.animate}
          />
          <Bar
            dataKey="expenses"
            name={t('stats.series.expenses')}
            stackId="spending"
            fill={COLORS.expenses}
            radius={[4, 4, 0, 0]}
            isAnimationActive={spending.animate}
          />
        </BarChart>
      </ChartFigure>

      <ChartFigure
        title={t('stats.charts.spendingByCategory')}
        empty={byCategory.length === 0}
        emptyText={t('stats.empty.spendingByCategory')}
        height={Math.max(CHART_HEIGHT, byCategory.length * CATEGORY_ROW_HEIGHT + CATEGORY_CHART_CHROME)}
      >
        <BarChart data={byCategory} layout="vertical">
          <CartesianGrid horizontal={false} stroke={COLORS.grid} />
          <XAxis type="number" tickFormatter={format.number} tick={tick} {...axis} />
          {/* Wide enough for the longest category name ("Inspección", "Reparación", "Neumáticos"). */}
          {/* Every row is a different category: never skip its name. */}
          <YAxis type="category" dataKey="name" tick={tick} width={96} interval={0} {...axis} />
          {/* Each row has a value in one series only: `filterNull` (the default) leaves the other out. */}
          <Tooltip
            contentStyle={tooltipStyle}
            cursor={tooltipCursor}
            filterNull
            formatter={(value) => format.money(Number(value))}
          />
          <Legend
            wrapperStyle={{ fontSize: 13 }}
            formatter={(value) => <span style={{ color: 'var(--color-foreground)' }}>{value}</span>}
          />
          <Bar
            dataKey="maintenance"
            name={t('stats.series.maintenance')}
            stackId="category"
            fill={COLORS.maintenance}
            radius={[0, 4, 4, 0]}
          />
          <Bar
            dataKey="expenses"
            name={t('stats.series.expenses')}
            stackId="category"
            fill={COLORS.expenses}
            radius={[0, 4, 4, 0]}
          />
        </BarChart>
      </ChartFigure>
    </div>
  );
}
