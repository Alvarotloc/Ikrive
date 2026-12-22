import {
  addDays,
  DEFAULT_USER_SETTINGS,
  type FuelLog,
  type Me,
  type NotificationList,
  type Vehicle,
  type VehicleStats,
} from '@ikrive/shared';
import { screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { mockApi, mockMediaQuery } from '@/test/render';
import { renderApp } from '@/test/render-app';

const me: Me = { id: 'u1', name: 'Ana', email: 'ana@example.com', role: 'user' };
const emptyList: NotificationList = { items: [], total: 0, unreadCount: 0 };

const car: Vehicle = {
  id: 'v1',
  name: null,
  make: 'Toyota',
  model: 'Corolla',
  version: null,
  year: 2021,
  plate: null,
  vin: null,
  type: 'car',
  fuelType: 'gasoline',
  purchaseDate: null,
  purchasePrice: null,
  purchaseOdometer: null,
  notes: null,
  soldAt: null,
  archivedAt: null,
  status: 'active',
  photoUrl: null,
  odometer: null,
  createdAt: '2016-01-01T00:00:00.000Z',
  updatedAt: '2016-01-01T00:00:00.000Z',
};

/** 3000 refuels, one a day from 2017-01-01, like a history imported from another app. */
const refuels: FuelLog[] = Array.from({ length: 3000 }, (_, index) => ({
  id: `f${index}`,
  vehicleId: 'v1',
  date: addDays('2017-01-01', index),
  odometer: 10_000 + index * 100,
  energy: 'fuel',
  quantity: 40,
  totalPrice: 58.36,
  pricePerUnit: 1.459,
  fullTank: true,
  missedPrevious: false,
  createdAt: '2025-03-10T10:00:00.000Z',
  updatedAt: '2025-03-10T10:00:00.000Z',
}));

// Totals of the data layer, on purpose unrelated to the rows (3000 × 58,36 € would be 175.080 €): the
// page must show them as they come.
const stats: VehicleStats = {
  distance: { driven: null, perYear: null, perMonth: null },
  consumption: { average: null },
  byEnergy: null,
  costPerDistance: { fuel: null, maintenance: null, expenses: null, total: null },
  spending: {
    purchase: null,
    fuel: 9876.54,
    maintenance: 1234.56,
    expenses: 0,
    total: 11_111.1,
    byCategory: [],
    expensesByCategory: [],
  },
  series: { distanceByMonth: [], consumptionBySegment: [], spendingByMonth: [] },
};
const maintenanceSpending = { total: 1234.56 };

// Same formatter as `useFormat` with DEFAULT_USER_SETTINGS (EUR) in Spanish. Testing Library normalizes
// the rendered text (the non-breaking space before "€" becomes a plain one), so does `money`.
const money = (value: number) =>
  new Intl.NumberFormat('es', { style: 'currency', currency: 'EUR' }).format(value).replace(/\s/g, ' ');
const date = (iso: string) =>
  new Intl.DateTimeFormat('es', { dateStyle: 'medium', timeZone: 'UTC' }).format(
    new Date(`${iso}T00:00:00Z`),
  );

/** The metric box with this label. */
const metric = (label: string) => screen.getByText(label).parentElement as HTMLElement;

describe('vehicle page with a long history', () => {
  beforeEach(() => {
    mockMediaQuery(true);
  });

  it('opens the vehicle page with 3000 refuels painting 20 and the same totals', async () => {
    mockApi({
      'GET /me': { body: me },
      'GET /settings': { body: DEFAULT_USER_SETTINGS },
      'GET /config': { body: { maxUploadMb: 10 } },
      'GET /notifications': { body: emptyList },
      'GET /vehicles/v1': { body: car },
      'GET /vehicles/v1/odometer': { body: [] },
      'GET /vehicles/v1/maintenance': { body: [] },
      'GET /vehicles/v1/maintenance/spending': { body: maintenanceSpending },
      'GET /vehicles/v1/schedules': { body: [] },
      'GET /vehicles/v1/fuel-logs': { body: refuels },
      'GET /vehicles/v1/expenses': { body: [] },
      'GET /vehicles/v1/stats': { body: stats },
      'GET /vehicles/v1/documents': { body: [] },
    });
    await renderApp('/vehicles/v1');

    expect(screen.getByRole('heading', { name: 'Toyota Corolla', level: 1 })).toBeInTheDocument();
    const pages = screen.getByRole('navigation', { name: 'Páginas de repostajes' });
    expect(within(pages).getByText('1–20 de 3000')).toBeInTheDocument();
    const fuelRows = within(pages.parentElement as HTMLElement).getAllByRole('listitem');
    expect(fuelRows).toHaveLength(20);
    expect(fuelRows[0]).toHaveTextContent(date(addDays('2017-01-01', 2999)));
    expect(screen.getAllByRole('button', { name: /^Editar el repostaje/ })).toHaveLength(20);

    expect(metric('Gasto en mantenimiento')).toHaveTextContent(money(maintenanceSpending.total));
    const totalCost = metric('Coste total');
    expect(totalCost).toHaveTextContent(money(stats.spending.total));
    expect(totalCost).toHaveTextContent(`Combustible ${money(stats.spending.fuel)}`);
    expect(totalCost).toHaveTextContent(`mantenimiento ${money(stats.spending.maintenance)}`);
  });
});
