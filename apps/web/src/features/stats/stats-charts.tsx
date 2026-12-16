import type { FuelType, VehicleStats } from '@ikrive/shared';
import { type CSSProperties, type ReactNode, useCallback, useId, useState } from 'react';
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
import { seriesDensity } from './series-density';
import { useStatsFormat } from './use-stats-format';

const CHART_HEIGHT = 240;
// The first paint uses this size until the container is measured (and in jsdom, which never measures it).
const INITIAL_DIMENSION = { width: 480, height: CHART_HEIGHT };
/** Width of the Y axis of the three time series charts. */
const Y_AXIS_WIDTH = 56;
/** Left and right margins of the three time series charts together (5 + 5 px). */
const CHART_MARGIN_X = 10;
/** Margins of the three time series charts: set here so that `usePlotWidth` does not rely on Recharts' default. */
const TIME_SERIES_MARGIN = { top: 5, right: CHART_MARGIN_X / 2, bottom: 5, left: CHART_MARGIN_X / 2 };

/** Width of the plot area (the container minus the Y axis and the side margins), and the callback that measures it. */
function usePlotWidth(): [number, (width: number) => void] {
  const [plotWidth, setPlotWidth] = useState(INITIAL_DIMENSION.width - Y_AXIS_WIDTH - CHART_MARGIN_X);
  // React does not render again when the width has not changed.
  const onResize = useCallback((width: number) => setPlotWidth(width - Y_AXIS_WIDTH - CHART_MARGIN_X), []);
  return [plotWidth, onResize];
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

const tick = { fill: COLORS.text, fontSize: 12 };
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
  children,
}: {
  title: string;
  empty: boolean;
  emptyText: string;
  /** Height of the chart, `CHART_HEIGHT` by default. */
  height?: number;
  /** Called with the measured width of the chart container. */
  onResize?: (width: number) => void;
  children: ReactNode;
}) {
  // Not every browser (nor jsdom) names a figure after its caption: link them explicitly.
  const captionId = useId();
  return (
    <figure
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

/**
 * The four statistics charts: distance and spending per month, consumption per segment and spending per
 * category (maintenance and other expenses together).
 */
export function StatsCharts({ stats, fuelType }: { stats: VehicleStats; fuelType: FuelType }) {
  const { t } = useTranslation();
  const format = useStatsFormat(fuelType);
  const { distanceByMonth, consumptionBySegment, spendingByMonth } = stats.series;
  const byCategory = categorySpendingRows(stats.spending, t);
  const [distanceWidth, onDistanceResize] = usePlotWidth();
  const [consumptionWidth, onConsumptionResize] = usePlotWidth();
  const [spendingWidth, onSpendingResize] = usePlotWidth();
  // Long histories keep every point, but drop the dots, the entry animation and the labels that do not fit.
  const distance = seriesDensity(distanceByMonth.length, distanceWidth);
  const consumption = seriesDensity(consumptionBySegment.length, consumptionWidth);
  const spending = seriesDensity(spendingByMonth.length, spendingWidth);

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <ChartFigure
        title={t('stats.charts.distanceByMonth')}
        empty={distanceByMonth.length === 0}
        emptyText={t('stats.empty.distanceByMonth')}
        onResize={onDistanceResize}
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

      <ChartFigure
        title={t('stats.charts.consumptionBySegment')}
        empty={consumptionBySegment.length === 0}
        emptyText={t('stats.empty.consumptionBySegment')}
        onResize={onConsumptionResize}
      >
        <LineChart data={consumptionBySegment} margin={TIME_SERIES_MARGIN}>
          <CartesianGrid vertical={false} stroke={COLORS.grid} />
          <XAxis
            dataKey="endDate"
            tickFormatter={format.shortDate}
            tick={tick}
            interval={consumption.interval}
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
              const segment = payload[0]?.payload as (typeof consumptionBySegment)[number] | undefined;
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
            dot={consumption.long ? false : { r: 3, fill: COLORS.primary }}
            isAnimationActive={consumption.animate}
            type="linear"
          />
        </LineChart>
      </ChartFigure>

      <ChartFigure
        title={t('stats.charts.spendingByMonth')}
        empty={spendingByMonth.length === 0}
        emptyText={t('stats.empty.spendingByMonth')}
        onResize={onSpendingResize}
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
            name={t('stats.series.fuel')}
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
