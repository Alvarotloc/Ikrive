import { DEFAULT_USER_SETTINGS, type FuelType, type VehicleStats } from '@ikrive/shared';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { Suspense } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { type MockRoutes, mockApi, renderWithProviders } from '@/test/render';
import { createStatsFormatters } from './format';
import { axisFont, createTextMeasurer, longSeriesTickCount, widestLabel } from './series-density';
import { VehicleStatsSection } from './vehicle-stats-section';

// Testing Library normalizes the rendered text (the non-breaking space before the symbol becomes a
// plain one), so does `money`.
const money = (value: number, currency = 'EUR', fractionDigits?: { min: number; max: number }) =>
  new Intl.NumberFormat('es', {
    style: 'currency',
    currency,
    minimumFractionDigits: fractionDigits?.min,
    maximumFractionDigits: fractionDigits?.max,
  })
    .format(value)
    .replace(/\s/g, ' ');

const imperial = {
  ...DEFAULT_USER_SETTINGS,
  distanceUnit: 'mi',
  volumeUnit: 'gal',
  currency: 'USD',
} as const;

const withData: VehicleStats = {
  distance: { driven: 12_000, perYear: 14_600, perMonth: 1_217 },
  consumption: { average: 6.54 },
  byEnergy: null,
  costPerDistance: { fuel: 0.085, maintenance: 0.0412, expenses: 0.0453, total: 0.1715 },
  spending: {
    purchase: 18_000,
    fuel: 1_020.5,
    maintenance: 494.4,
    expenses: 543.8,
    total: 20_058.7,
    byCategory: [
      { category: 'tires', total: 400 },
      { category: 'oil_change', total: 94.4 },
    ],
    expensesByCategory: [
      { category: 'insurance', total: 512.3 },
      { category: 'other', total: 31.5 },
    ],
  },
  series: {
    distanceByMonth: [
      { month: '2025-01', distance: 1_100 },
      { month: '2025-02', distance: 1_300 },
    ],
    consumptionBySegment: [
      { startDate: '2025-01-05', endDate: '2025-02-01', distance: 640, quantity: 41.2, consumption: 6.44 },
      { startDate: '2025-02-01', endDate: '2025-03-01', distance: 700, quantity: 46.5, consumption: 6.64 },
    ],
    spendingByMonth: [
      { month: '2025-01', fuel: 60, maintenance: 94.4, expenses: 512.3 },
      { month: '2025-02', fuel: 70, maintenance: 0, expenses: 31.5 },
    ],
  },
};

/** `YYYY-MM-DD` plus `days`, in UTC. */
const addDays = (iso: string, days: number) =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
/** `YYYY-MM` plus `months`. */
const addMonths = (month: string, months: number) => {
  const [year, index] = month.split('-').map(Number) as [number, number];
  const total = year * 12 + index - 1 + months;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`;
};

/**
 * About 3000 refuels over 20 years: the key figures and the category spending of `withData`, 3000
 * consecutive segments, each with its own distance and consumption, and 240 months.
 */
const longHistory: VehicleStats = {
  ...withData,
  series: {
    consumptionBySegment: Array.from({ length: 3000 }, (_, i) => {
      const distance = 300 + i;
      const consumption = 3 + i / 100;
      return {
        startDate: addDays('2006-01-01', i * 2),
        endDate: addDays('2006-01-01', i * 2 + 2),
        distance,
        quantity: Math.round(distance * consumption) / 100,
        consumption,
      };
    }),
    distanceByMonth: Array.from({ length: 240 }, (_, i) => ({
      month: addMonths('2006-01', i),
      distance: 1_000 + i,
    })),
    // Every third month has no maintenance: Recharts draws no bar for a 0.
    spendingByMonth: Array.from({ length: 240 }, (_, i) => ({
      month: addMonths('2006-01', i),
      fuel: 50 + i,
      maintenance: i % 3 === 0 ? 0 : 20 + i,
      expenses: 10 + i,
    })),
  },
};

/**
 * A long history that is lighter to draw than `longHistory`, for the tests that need a long series (more than
 * `LONG_SERIES_THRESHOLD` points) but not 3000 segments: 120 segments and 120 months. 120 is a multiple of
 * 2, 5 and 6, so the X axis shows exactly the labels that fit (`interval` = 120 / labels − 1).
 */
const mediumHistory: VehicleStats = {
  ...longHistory,
  series: {
    consumptionBySegment: longHistory.series.consumptionBySegment.slice(0, 120),
    distanceByMonth: longHistory.series.distanceByMonth.slice(0, 120),
    spendingByMonth: longHistory.series.spendingByMonth.slice(0, 120),
  },
};

/** A vehicle with no readings, refuels nor maintenance, only a purchase price. */
const withoutData: VehicleStats = {
  distance: { driven: null, perYear: null, perMonth: null },
  consumption: { average: null },
  byEnergy: null,
  costPerDistance: { fuel: null, maintenance: null, expenses: null, total: null },
  spending: {
    purchase: 18_000,
    fuel: 0,
    maintenance: 0,
    expenses: 0,
    total: 18_000,
    byCategory: [],
    expensesByCategory: [],
  },
  series: { distanceByMonth: [], consumptionBySegment: [], spendingByMonth: [] },
};

function setup(
  stats: VehicleStats,
  { fuelType = 'gasoline', routes = {} }: { fuelType?: FuelType; routes?: MockRoutes } = {},
) {
  const fetchMock = mockApi({
    'GET /settings': { body: DEFAULT_USER_SETTINGS },
    'GET /vehicles/v1/stats': { body: stats },
    ...routes,
  });
  const rendered = renderWithProviders(
    <Suspense fallback={null}>
      <VehicleStatsSection vehicle={{ id: 'v1', fuelType }} />
    </Suspense>,
  );
  return { fetchMock, ...rendered };
}

/** A plug-in hybrid with both energies: what `computeStats` returns has the fuel in the common figures. */
const plugInHybrid: VehicleStats = {
  ...withData,
  consumption: { average: 2.1 },
  byEnergy: {
    fuel: {
      consumption: 2.1,
      costPerDistance: 0.031,
      spending: 820.5,
      consumptionBySegment: withData.series.consumptionBySegment,
    },
    electricity: {
      consumption: 13.25,
      costPerDistance: 0.054,
      spending: 200,
      consumptionBySegment: [
        { startDate: '2025-01-08', endDate: '2025-01-20', distance: 90, quantity: 11.7, consumption: 13 },
        { startDate: '2025-01-20', endDate: '2025-02-10', distance: 80, quantity: 10.8, consumption: 13.5 },
      ],
    },
  },
};

/** A key figure card, found by its label. */
const metric = async (label: string) => (await screen.findByText(label)).closest('div') as HTMLElement;

const chartNames = ['Distancia por mes', 'Consumo por tramo', 'Gasto por mes', 'Gasto por categoría'];

// Compiling Recharts and drawing the four charts for the first time is most of the time of this file, whatever
// the test: it is done here so that the first test does not pay for it out of its timeout.
beforeAll(async () => {
  setup(withData);
  await screen.findByText('Estadísticas');
  cleanup();
  vi.unstubAllGlobals();
});

/** Width of every chart container as the fake ResizeObserver reports it. */
let observedWidth = 480;
/** Width of the plot area of a time series chart 480 px wide: minus the Y axis (56) and the margins (10). */
const DEFAULT_PLOT_WIDTH = 414;

/** Adds CSS to the document until the end of the test. */
const stylesheets: HTMLStyleElement[] = [];
function addStylesheet(css: string) {
  const style = document.createElement('style');
  style.textContent = css;
  document.head.append(style);
  stylesheets.push(style);
}

afterEach(() => {
  for (const style of stylesheets.splice(0)) style.remove();
});

beforeEach(() => {
  observedWidth = 480;
  // jsdom ignores SVG presentation attributes: give the axis labels the 12 px a browser takes from their
  // `font-size`, which the charts read to measure them.
  addStylesheet('.recharts-cartesian-axis-tick-value { font-size: 12px; }');
  // jsdom has no layout: every element measures 0×0, so Recharts' ResponsiveContainer would draw
  // nothing. This ResizeObserver reports a chart-sized box instead (the setup unstubs it).
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(
        private readonly callback: (entries: { contentRect: { width: number; height: number } }[]) => void,
      ) {}
      observe() {
        this.callback([{ contentRect: { width: observedWidth, height: 240 } }]);
      }
      unobserve() {}
      disconnect() {}
    },
  );
});

describe('VehicleStatsSection', () => {
  it("shows the key figures in the user's units and currency", async () => {
    const { fetchMock } = setup(withData, { routes: { 'GET /settings': { body: imperial } } });

    expect(await within(await metric('Distancia al año')).findByText('14.600 mi')).toBeInTheDocument();
    expect(await within(await metric('Consumo medio')).findByText('6,54 gal/100 mi')).toBeInTheDocument();
    expect(
      await within(await metric('Combustible por mi')).findByText(
        `${money(0.085, 'USD', { min: 2, max: 3 })}/mi`,
      ),
    ).toBeInTheDocument();
    expect(
      await within(await metric('Mantenimiento por mi')).findByText(
        `${money(0.041, 'USD', { min: 2, max: 3 })}/mi`,
      ),
    ).toBeInTheDocument();
    expect(
      await within(await metric('Otros gastos por mi')).findByText(
        `${money(0.045, 'USD', { min: 2, max: 3 })}/mi`,
      ),
    ).toBeInTheDocument();

    const total = await metric('Coste total');
    expect(await within(total).findByText(money(20_058.7, 'USD'))).toBeInTheDocument();
    expect(
      within(total).getByText(
        `Compra ${money(18_000, 'USD')} · combustible ${money(1_020.5, 'USD')} · mantenimiento ${money(494.4, 'USD')} · otros gastos ${money(543.8, 'USD')}`,
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Estadísticas' })).toBeInTheDocument();
    expect(screen.queryByText('—')).not.toBeInTheDocument();

    const requested = fetchMock.mock.calls.map(([input]) => new URL(String(input), location.origin).pathname);
    expect(requested).toContain('/api/vehicles/v1/stats');
  });

  it('shows the consumption of an electric vehicle in kWh', async () => {
    setup(withData, { fuelType: 'electric', routes: { 'GET /settings': { body: imperial } } });

    expect(await within(await metric('Consumo medio')).findByText('6,54 kWh/100 mi')).toBeInTheDocument();
  });

  it('explains what is missing for each empty figure', async () => {
    setup(withoutData);

    const perYear = await metric('Distancia al año');
    expect(within(perYear).getByText('—')).toBeInTheDocument();
    expect(
      within(perYear).getByText('Hacen falta lecturas del odómetro separadas al menos 30 días'),
    ).toBeInTheDocument();

    const consumption = await metric('Consumo medio');
    expect(within(consumption).getByText('—')).toBeInTheDocument();
    expect(
      within(consumption).getByText(
        'Hacen falta dos repostajes de depósito lleno sin repostajes olvidados entre ellos',
      ),
    ).toBeInTheDocument();

    for (const label of ['Combustible por km', 'Mantenimiento por km', 'Otros gastos por km']) {
      const card = await metric(label);
      expect(within(card).getByText('—')).toBeInTheDocument();
      expect(
        within(card).getByText('Hacen falta al menos dos lecturas del odómetro con distancia recorrida'),
      ).toBeInTheDocument();
    }

    const total = await metric('Coste total');
    expect(within(total).getByText(money(18_000))).toBeInTheDocument();
    expect(total).not.toHaveTextContent('—');
  });

  it('leaves the purchase out of the total breakdown when there is no purchase price', async () => {
    setup({
      ...withoutData,
      spending: { ...withoutData.spending, purchase: null, fuel: 50, expenses: 20, total: 70 },
    });

    const total = await metric('Coste total');
    expect(within(total).getByText(money(70))).toBeInTheDocument();
    expect(
      within(total).getByText(
        `Combustible ${money(50)} · mantenimiento ${money(0)} · otros gastos ${money(20)}`,
      ),
    ).toBeInTheDocument();
  });

  it('renders the four charts when there is data', async () => {
    setup(withData);

    for (const name of chartNames) {
      const figure = await screen.findByRole('figure', { name });
      expect(figure.querySelector('svg')).not.toBeNull();
      expect(figure).not.toHaveTextContent('Hace falta');
      expect(figure).not.toHaveTextContent('Hacen falta');
    }
    const categories = screen.getByRole('figure', { name: 'Gasto por categoría' });
    expect(within(categories).getByText('Neumáticos')).toBeInTheDocument();
    expect(within(categories).getByText('Aceite')).toBeInTheDocument();
  });

  it('explains what is missing for each empty chart', async () => {
    setup(withoutData);

    const empty = {
      'Distancia por mes': 'Hacen falta al menos dos lecturas del odómetro para ver la distancia por mes.',
      'Consumo por tramo':
        'Hacen falta dos repostajes de depósito lleno sin repostajes olvidados entre ellos para ver el consumo.',
      'Gasto por mes':
        'Hace falta un repostaje, un mantenimiento con coste o un gasto para ver el gasto por mes.',
      'Gasto por categoría':
        'Hace falta un mantenimiento con coste o un gasto para ver el gasto por categoría.',
    };
    for (const [name, text] of Object.entries(empty)) {
      const figure = await screen.findByRole('figure', { name });
      expect(within(figure).getByText(text)).toBeInTheDocument();
      expect(figure.querySelector('svg')).toBeNull();
    }
  });
  it('shows expense categories next to maintenance in the category breakdown', async () => {
    setup(withData);

    const figure = await screen.findByRole('figure', { name: 'Gasto por categoría' });
    const ticks = [
      ...figure.querySelectorAll('.recharts-yAxis-tick-labels .recharts-cartesian-axis-tick-value'),
    ];
    // Highest total first, each label from its own namespace.
    expect(ticks.map((tick) => tick.textContent)).toEqual(['Seguro', 'Neumáticos', 'Aceite', 'Varios']);
    expect(within(figure).getByText('Mantenimiento')).toBeInTheDocument();
    expect(within(figure).getByText('Otros gastos')).toBeInTheDocument();
  });

  it('shows the expense categories even without maintenance spending', async () => {
    setup({
      ...withoutData,
      spending: {
        ...withoutData.spending,
        expenses: 31.5,
        total: 18_031.5,
        expensesByCategory: [{ category: 'other', total: 31.5 }],
      },
    });

    const figure = await screen.findByRole('figure', { name: 'Gasto por categoría' });
    expect(figure.querySelector('svg')).not.toBeNull();
    expect(within(figure).getByText('Varios')).toBeInTheDocument();
  });

  it('stacks other expenses in the spending per month', async () => {
    setup(withData);

    const figure = await screen.findByRole('figure', { name: 'Gasto por mes' });
    expect(figure.querySelectorAll('.recharts-bar')).toHaveLength(3);
    const legend = [...figure.querySelectorAll('.recharts-legend-item-text')];
    expect(legend.map((item) => item.textContent)).toEqual(['Combustible', 'Mantenimiento', 'Otros gastos']);
  });
});

// The formatters of the charts with the default settings (Spanish, km, EUR, gasoline).
const statsFormat = createStatsFormatters({
  locale: 'es',
  currency: 'EUR',
  distanceUnit: 'km',
  quantityUnitLabel: 'L',
});
const dateFormat = new Intl.DateTimeFormat('es', { dateStyle: 'medium', timeZone: 'UTC' });
/** Labels a long series fits at `plotWidth` px, with its labels measured as in jsdom (no canvas: estimated). */
const fittingLabels = (plotWidth: number, labels: string[]) =>
  longSeriesTickCount(plotWidth, widestLabel(labels, createTextMeasurer(axisFont(null, 12))));
const formatDate = (iso: string) => dateFormat.format(new Date(`${iso}T00:00:00Z`));
const formatDistance = (value: number) =>
  `${new Intl.NumberFormat('es', { maximumFractionDigits: 0 }).format(value)} km`;
const normalize = (text: string | null | undefined) => (text ?? '').replace(/\s/g, ' ');

type Segment = VehicleStats['series']['consumptionBySegment'][number];
type SpendingMonth = VehicleStats['series']['spendingByMonth'][number];

/** The date range of a segment as its tooltip shows it. */
const segmentRange = (segment: Segment) =>
  `${formatDate(segment.startDate)} – ${formatDate(segment.endDate)}`;

const pointDots = (figure: HTMLElement) => figure.querySelectorAll('.recharts-line-dots circle');
const xAxisTicks = (figure: HTMLElement) =>
  figure.querySelectorAll('.recharts-xAxis .recharts-cartesian-axis-tick');
/** The text of the X axis labels (Recharts draws them apart from the tick lines). */
const xAxisLabels = (figure: HTMLElement) =>
  [...figure.querySelectorAll('.recharts-xAxis-tick-labels .recharts-cartesian-axis-tick-value')].map(
    (label) => normalize(label.textContent),
  );
const barRectangles = (figure: HTMLElement) => figure.querySelectorAll('.recharts-bar-rectangle');

/** A chart once Recharts has drawn it. */
async function chart(name: string) {
  const figure = await screen.findByRole('figure', { name });
  await waitFor(() => expect(figure.querySelector('.recharts-wrapper svg')).not.toBeNull());
  return figure;
}

/** Moves the pointer over the middle of a chart and returns its tooltip once it shows. */
async function hover(figure: HTMLElement) {
  fireEvent.mouseMove(figure.querySelector('.recharts-wrapper') as HTMLElement, {
    clientX: 240,
    clientY: 120,
  });
  const label = await waitFor(() => {
    const element = figure.querySelector('.recharts-tooltip-wrapper .recharts-tooltip-label');
    expect(element?.textContent).toBeTruthy();
    return element as HTMLElement;
  });
  const items = [...figure.querySelectorAll('.recharts-tooltip-wrapper .recharts-tooltip-item')];
  return { label: normalize(label.textContent), items: items.map((item) => normalize(item.textContent)) };
}

/** The tooltip of «Consumo por tramo» and the segment of `segments` it belongs to, found by its dates. */
async function hoverSegment(segments: Segment[]) {
  const tooltip = await hover(await chart('Consumo por tramo'));
  const segment = segments.find((candidate) => tooltip.label.startsWith(segmentRange(candidate)));
  expect(segment).toBeDefined();
  return { tooltip, segment: segment as Segment };
}

/** What the tooltip of a segment shows: its dates and distance, then its consumption. */
const segmentTooltip = (segment: Segment) => ({
  label: `${segmentRange(segment)}${formatDistance(segment.distance)}`,
  items: [`Consumo : ${statsFormat.consumption(segment.consumption)}`],
});

const keyFigures = [
  'Distancia al año',
  'Consumo medio',
  'Combustible por km',
  'Mantenimiento por km',
  'Otros gastos por km',
  'Coste total',
];

describe('VehicleStatsSection with a long history', () => {
  it('does not paint a dot per segment with 3000 segments', async () => {
    setup(longHistory);

    const figure = await chart('Consumo por tramo');
    expect(figure.querySelector('svg')).not.toBeNull();
    expect(figure.querySelector('.recharts-line-curve')).not.toBeNull();
    expect(pointDots(figure)).toHaveLength(0);
    const ticks = xAxisLabels(figure);
    expect(ticks.length).toBeGreaterThan(0);
    // 20 years of segments: every label has its year.
    const labels = longHistory.series.consumptionBySegment.map((segment) =>
      statsFormat.shortDateWithYear(segment.endDate),
    );
    expect(ticks.length).toBeLessThanOrEqual(fittingLabels(DEFAULT_PLOT_WIDTH, labels));
    for (const tick of ticks) expect(labels).toContain(tick);
  });

  it('paints a dot of radius 3 per segment with few segments', async () => {
    setup(withData);

    const consumption = await chart('Consumo por tramo');
    const dots = [...pointDots(consumption)];
    expect(dots).toHaveLength(2);
    for (const dot of dots) expect(dot).toHaveAttribute('r', '3');
    // Recharts' default interval: one label per point while they fit.
    for (const name of ['Distancia por mes', 'Consumo por tramo', 'Gasto por mes']) {
      expect(xAxisTicks(await chart(name))).toHaveLength(2);
    }
  });

  it('shows the segment tooltip of a short series', async () => {
    setup(withData);

    const { tooltip, segment } = await hoverSegment(withData.series.consumptionBySegment);
    // The reference format: dates, distance and consumption of the segment.
    expect(segment).toBe(withData.series.consumptionBySegment[0]);
    expect(tooltip).toEqual({ label: '5 ene 2025 – 1 feb 2025640 km', items: ['Consumo : 6,44 L/100 km'] });
    expect(tooltip).toEqual(segmentTooltip(segment));
  });

  it('leaves the year out of the X axis labels when all the segments end in the same year', async () => {
    setup(withData);

    expect(xAxisLabels(await chart('Consumo por tramo'))).toEqual(['1 feb', '1 mar']);
  });

  it('adds the year to the X axis labels when the segments end in more than one year', async () => {
    const segments: Segment[] = [
      { startDate: '2024-11-25', endDate: '2024-12-20', distance: 640, quantity: 41.2, consumption: 6.44 },
      { startDate: '2024-12-20', endDate: '2025-01-10', distance: 700, quantity: 46.5, consumption: 6.64 },
    ];
    setup({ ...withData, series: { ...withData.series, consumptionBySegment: segments } });

    expect(xAxisLabels(await chart('Consumo por tramo'))).toEqual(['20 dic 2024', '10 ene 2025']);
    // The tooltip does not change: the full dates of the segment, its distance and its consumption.
    const { tooltip, segment } = await hoverSegment(segments);
    expect(tooltip).toEqual(segmentTooltip(segment));
  });

  it('shows the same segment tooltip with 3000 segments', async () => {
    setup(longHistory);

    const { tooltip, segment } = await hoverSegment(longHistory.series.consumptionBySegment);
    // Distances and consumptions are different in every segment: they are those of the hovered one.
    expect(tooltip).toEqual(segmentTooltip(segment));
  });

  it('keeps one bar per month and its tooltip with 240 months', async () => {
    setup(longHistory);
    const { distanceByMonth, spendingByMonth } = longHistory.series;

    const distance = await chart('Distancia por mes');
    expect(barRectangles(distance)).toHaveLength(distanceByMonth.length);
    const months = distanceByMonth.map((point) => statsFormat.month(point.month));
    expect(xAxisTicks(distance).length).toBeLessThanOrEqual(fittingLabels(DEFAULT_PLOT_WIDTH, months));

    const spending = await chart('Gasto por mes');
    const nonZero = spendingByMonth.flatMap(({ fuel, maintenance, expenses }) =>
      [fuel, maintenance, expenses].filter((value) => value !== 0),
    );
    expect(barRectangles(spending)).toHaveLength(nonZero.length);
    expect(xAxisTicks(spending).length).toBeLessThanOrEqual(fittingLabels(DEFAULT_PLOT_WIDTH, months));

    const tooltip = await hover(spending);
    const month = spendingByMonth.find((candidate) => tooltip.label === statsFormat.month(candidate.month));
    expect(month).toBeDefined();
    const { fuel, maintenance, expenses } = month as SpendingMonth;
    expect(tooltip.items).toEqual([
      `Combustible : ${money(fuel)}`,
      `Mantenimiento : ${money(maintenance)}`,
      `Otros gastos : ${money(expenses)}`,
    ]);
  });

  // One mount per test: drawing the four charts is most of the time of each test and a CI runner is about
  // four times slower than a laptop, so two mounts in one test came close to its 5 s timeout.
  const timeSeries = ['Distancia por mes', 'Consumo por tramo', 'Gasto por mes'];
  const tickCounts = async () => {
    const counts: number[] = [];
    for (const name of timeSeries) counts.push(xAxisTicks(await chart(name)).length);
    return counts;
  };

  it.each([
    // A phone: the plot area is 266 − 56 − 10 = 200 px. Without a canvas the labels are estimated at
    // 7.2 px per character plus a 12 px gap: room for 2 months («ene 2006») and 3 dates of 2006 («29 ago»).
    { width: 266, labels: [2, 3, 2] },
    // A wide screen: 934 px, more than the 6 labels at most.
    { width: 1000, labels: [6, 6, 6] },
  ])('fits the X axis labels to the chart width ($width px)', async ({ width, labels }) => {
    observedWidth = width;
    setup(mediumHistory);
    expect(await tickCounts()).toEqual(labels);
  });

  it('measures the X axis labels with a canvas in the font of the axis', async () => {
    const fonts: string[] = [];
    const measured = new Set<string>();
    let canvases = 0;
    // 10 px per character: wider than the estimate without a canvas, so the counts tell which one is used.
    vi.stubGlobal(
      'OffscreenCanvas',
      class {
        constructor() {
          canvases++;
        }
        getContext() {
          return {
            set font(font: string) {
              fonts.push(font);
            },
            measureText(text: string) {
              measured.add(text);
              return { width: text.length * 10 };
            },
          };
        }
      },
    );
    addStylesheet(`.recharts-xAxis-tick-labels .recharts-cartesian-axis-tick-value {
      font-family: Inter; font-style: italic; font-weight: 600; font-size: 12px;
    }`);
    setup(mediumHistory);

    // 414 px: 4 months of 80 + 12 px and 5 dates of 60 + 12 px (the estimate would give 5 and 6).
    expect(await tickCounts()).toEqual([4, 5, 4]);
    // The font of the drawn labels (the first measure, before they are drawn, is in the font of the chart).
    expect(fonts.at(-1)).toBe('italic 600 12px Inter');
    const { distanceByMonth, consumptionBySegment } = mediumHistory.series;
    for (const point of distanceByMonth) expect(measured).toContain(statsFormat.month(point.month));
    for (const segment of consumptionBySegment)
      expect(measured).toContain(statsFormat.shortDate(segment.endDate));
    // One canvas per chart and font (the initial one, the chart's and the labels'), not one per label.
    expect(canvases).toBeLessThanOrEqual(3 * 3);
  });

  it('scales the measures to the width of a drawn X axis label', async () => {
    // The canvas measures 10 px per character, but the browser draws the labels at 5 px per character (as
    // when the computed font is bigger than the drawn one): the labels are as narrow as they are drawn.
    vi.stubGlobal(
      'OffscreenCanvas',
      class {
        getContext() {
          return { font: '', measureText: (text: string) => ({ width: text.length * 10 }) };
        }
      },
    );
    Object.defineProperty(SVGElement.prototype, 'getComputedTextLength', {
      configurable: true,
      value(this: SVGElement) {
        return (this.textContent ?? '').length * 5;
      },
    });
    try {
      setup(mediumHistory);
      // 414 px: months of 40 + 12 px and dates of 30 + 12 px, more than the 6 labels at most (10 px per
      // character would give 4 and 5).
      expect(await tickCounts()).toEqual([6, 6, 6]);
    } finally {
      Reflect.deleteProperty(SVGElement.prototype, 'getComputedTextLength');
    }
  });

  it("keeps Recharts' default X axis labels on a short series at the chart width", async () => {
    // One label per point, also where a long series would show 2.
    observedWidth = 266;
    setup(withData);
    expect(await tickCounts()).toEqual([2, 2, 2]);
  });

  it.each([
    { width: 480, plotWidth: DEFAULT_PLOT_WIDTH },
    { width: 266, plotWidth: 200 },
  ])(
    'draws the plot area as wide as the X axis calculation assumes ($width px)',
    async ({ width, plotWidth }) => {
      // Recharts clips the plot area to this rectangle: its width is the container minus the Y axis and the margins.
      const plotArea = async (name: string) => {
        const rect = (await chart(name)).querySelector('.recharts-wrapper svg defs clipPath rect');
        return { x: Number(rect?.getAttribute('x')), width: Number(rect?.getAttribute('width')) };
      };

      observedWidth = width;
      setup(mediumHistory);
      for (const name of timeSeries) expect(await plotArea(name)).toEqual({ x: 61, width: plotWidth });
    },
  );

  it('keeps the key figures and the category chart with a long history', async () => {
    setup(mediumHistory);

    // The figures of `withData`, the same as with its short series.
    const values: Record<string, string> = {
      'Distancia al año': '14.600 km',
      'Consumo medio': '6,54 L/100 km',
      'Combustible por km': `${money(0.085, 'EUR', { min: 2, max: 3 })}/km`,
      'Mantenimiento por km': `${money(0.041, 'EUR', { min: 2, max: 3 })}/km`,
      'Otros gastos por km': `${money(0.045, 'EUR', { min: 2, max: 3 })}/km`,
      'Coste total': money(20_058.7),
    };
    for (const label of keyFigures) {
      expect(await within(await metric(label)).findByText(values[label] as string)).toBeInTheDocument();
    }
    expect(
      within(await metric('Coste total')).getByText(
        `Compra ${money(18_000)} · combustible ${money(1_020.5)} · mantenimiento ${money(494.4)} · otros gastos ${money(543.8)}`,
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText('—')).not.toBeInTheDocument();

    const categories = await chart('Gasto por categoría');
    const ticks = [
      ...categories.querySelectorAll('.recharts-yAxis-tick-labels .recharts-cartesian-axis-tick-value'),
    ];
    expect(ticks.map((tick) => tick.textContent)).toEqual(['Seguro', 'Neumáticos', 'Aceite', 'Varios']);
    expect(within(categories).getByText('Mantenimiento')).toBeInTheDocument();
    expect(within(categories).getByText('Otros gastos')).toBeInTheDocument();
  });
});

/** Everything that only a plug-in hybrid shows. */
const plugInHybridTexts =
  /Consumo medio de combustible|Consumo eléctrico|Consumo de combustible|cargas|Sobre toda la distancia/i;

describe('VehicleStatsSection by energy', () => {
  it('shows a single consumption without a breakdown', async () => {
    for (const [fuelType, unit] of [
      ['gasoline', 'L'],
      ['electric', 'kWh'],
    ] as const) {
      const { container, unmount } = setup(withData, { fuelType });

      expect(
        await within(await metric('Consumo medio')).findByText(`6,54 ${unit}/100 km`),
      ).toBeInTheDocument();
      const cards = [...container.querySelectorAll('span.label-caps')].map((label) => label.textContent);
      expect(cards).toEqual(keyFigures);
      const figures = screen.getAllByRole('figure');
      expect(figures.map((figure) => figure.querySelector('figcaption')?.textContent)).toEqual(chartNames);
      expect((await hover(await chart('Consumo por tramo'))).items).toEqual([
        `Consumo : 6,44 ${unit}/100 km`,
      ]);
      const total = await metric('Coste total');
      expect(total).toHaveTextContent(`combustible ${money(1_020.5)} · mantenimiento`);
      expect(container).not.toHaveTextContent(plugInHybridTexts);
      unmount();
    }
  });

  describe('plug-in hybrid', () => {
    const basis = 'Sobre toda la distancia recorrida, con cualquier energía';
    const phev = (stats: VehicleStats, routes?: MockRoutes) =>
      setup(stats, { fuelType: 'plugin_hybrid', routes });

    it.each([
      { units: 'metric', settings: DEFAULT_USER_SETTINGS, fuel: '2,1 L/100 km', charge: '13,25 kWh/100 km' },
      { units: 'imperial', settings: imperial, fuel: '2,1 gal/100 mi', charge: '13,25 kWh/100 mi' },
    ])('shows both average consumptions in their units ($units)', async ({ settings, fuel, charge }) => {
      phev(plugInHybrid, { 'GET /settings': { body: settings } });

      const fuelCard = await metric('Consumo medio de combustible');
      expect(await within(fuelCard).findByText(fuel)).toBeInTheDocument();
      expect(within(fuelCard).getByText(basis)).toBeInTheDocument();
      const chargeCard = await metric('Consumo eléctrico medio');
      expect(await within(chargeCard).findByText(charge)).toBeInTheDocument();
      expect(within(chargeCard).getByText(basis)).toBeInTheDocument();
      expect(screen.queryByText('Consumo medio')).not.toBeInTheDocument();
    });

    it.each([
      {
        missing: 'electricity',
        card: 'Consumo eléctrico medio',
        cardText: 'Hacen falta dos cargas completas sin cargas olvidadas entre ellas',
        figure: 'Consumo eléctrico por tramo',
        figureText: 'Hacen falta dos cargas completas sin cargas olvidadas entre ellas para ver el consumo.',
        kept: {
          card: 'Consumo medio de combustible',
          value: '2,1 L/100 km',
          figure: 'Consumo de combustible por tramo',
        },
      },
      {
        missing: 'fuel',
        card: 'Consumo medio de combustible',
        cardText: 'Hacen falta dos repostajes de depósito lleno sin repostajes olvidados entre ellos',
        figure: 'Consumo de combustible por tramo',
        figureText:
          'Hacen falta dos repostajes de depósito lleno sin repostajes olvidados entre ellos para ver el consumo.',
        kept: {
          card: 'Consumo eléctrico medio',
          value: '13,25 kWh/100 km',
          figure: 'Consumo eléctrico por tramo',
        },
      },
    ] as const)(
      'explains what is missing for one energy and keeps the other ($missing)',
      async ({ missing, card, cardText, figure, figureText, kept }) => {
        const byEnergy = plugInHybrid.byEnergy as NonNullable<VehicleStats['byEnergy']>;
        phev({
          ...plugInHybrid,
          byEnergy: {
            ...byEnergy,
            [missing]: { ...byEnergy[missing], consumption: null, consumptionBySegment: [] },
          },
        });

        const emptyCard = await metric(card);
        expect(within(emptyCard).getByText('—')).toBeInTheDocument();
        expect(within(emptyCard).getByText(cardText)).toBeInTheDocument();
        expect(emptyCard).not.toHaveTextContent(basis);
        const emptyFigure = screen.getByRole('figure', { name: figure });
        expect(within(emptyFigure).getByText(figureText)).toBeInTheDocument();
        expect(emptyFigure.querySelector('svg')).toBeNull();

        expect(within(await metric(kept.card)).getByText(kept.value)).toBeInTheDocument();
        expect(within(await metric(kept.card)).getByText(basis)).toBeInTheDocument();
        expect((await chart(kept.figure)).querySelector('.recharts-line-curve')).not.toBeNull();
      },
    );

    it('draws a consumption chart per energy', async () => {
      phev(plugInHybrid);

      const fuel = await chart('Consumo de combustible por tramo');
      const electricity = await chart('Consumo eléctrico por tramo');
      expect(screen.getAllByRole('figure')).toHaveLength(5);
      expect(screen.queryByRole('figure', { name: 'Consumo por tramo' })).not.toBeInTheDocument();
      expect(pointDots(fuel)).toHaveLength(2);
      expect(pointDots(electricity)).toHaveLength(2);
      expect(await hover(fuel)).toEqual({
        label: '5 ene 2025 – 1 feb 2025640 km',
        items: ['Consumo : 6,44 L/100 km'],
      });
      expect(await hover(electricity)).toEqual({
        label: '8 ene 2025 – 20 ene 202590 km',
        items: ['Consumo : 13 kWh/100 km'],
      });
    });

    it('splits the cost per distance and the total cost into fuel and charges', async () => {
      const cost = (value: number) => `${money(value, 'EUR', { min: 2, max: 3 })}/km`;
      const { unmount } = phev(plugInHybrid);

      const perDistance = await metric('Combustible y cargas por km');
      expect(within(perDistance).getByText(cost(0.085))).toBeInTheDocument();
      expect(
        within(perDistance).getByText(`Combustible ${cost(0.031)} · cargas ${cost(0.054)}`),
      ).toBeInTheDocument();
      expect(screen.queryByText('Combustible por km')).not.toBeInTheDocument();
      const rest = `cargas ${money(200)} · mantenimiento ${money(494.4)} · otros gastos ${money(543.8)}`;
      const total = await metric('Coste total');
      expect(within(total).getByText(money(20_058.7))).toBeInTheDocument();
      expect(
        within(total).getByText(`Compra ${money(18_000)} · combustible ${money(820.5)} · ${rest}`),
      ).toBeInTheDocument();
      unmount();

      phev({ ...plugInHybrid, spending: { ...plugInHybrid.spending, purchase: null, total: 2_058.7 } });
      expect(
        within(await metric('Coste total')).getByText(`Combustible ${money(820.5)} · ${rest}`),
      ).toBeInTheDocument();
    });

    it('explains what is missing for the cost per distance', async () => {
      const none = { consumption: null, costPerDistance: null, spending: 0, consumptionBySegment: [] };
      phev({ ...withoutData, byEnergy: { fuel: none, electricity: none } });

      const card = await metric('Combustible y cargas por km');
      expect(within(card).getByText('—')).toBeInTheDocument();
      expect(
        within(card).getByText('Hacen falta al menos dos lecturas del odómetro con distancia recorrida'),
      ).toBeInTheDocument();
    });

    it('names the monthly series as fuel and charges', async () => {
      phev(plugInHybrid);

      const figure = await chart('Gasto por mes');
      const legend = [...figure.querySelectorAll('.recharts-legend-item-text')];
      expect(legend.map((item) => item.textContent)).toEqual([
        'Combustible y cargas',
        'Mantenimiento',
        'Otros gastos',
      ]);
      expect((await hover(figure)).items[0]).toBe(`Combustible y cargas : ${money(60)}`);
    });
  });
});
