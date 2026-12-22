import {
  DEFAULT_USER_SETTINGS,
  type Me,
  type NotificationList,
  type Vehicle,
  type VehicleStats,
} from '@ikrive/shared';
import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { type MockResponse, mockApi, mockMediaQuery } from '@/test/render';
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
  fuelType: 'hybrid',
  purchaseDate: null,
  purchasePrice: null,
  purchaseOdometer: null,
  notes: null,
  soldAt: null,
  archivedAt: null,
  status: 'active',
  photoUrl: null,
  odometer: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const stats: VehicleStats = {
  distance: { driven: null, perYear: null, perMonth: null },
  consumption: { average: null },
  byEnergy: null,
  costPerDistance: { fuel: null, maintenance: null, expenses: null, total: null },
  spending: {
    purchase: null,
    fuel: 0,
    maintenance: 0,
    expenses: 0,
    total: 0,
    byCategory: [],
    expensesByCategory: [],
  },
  series: { distanceByMonth: [], consumptionBySegment: [], spendingByMonth: [] },
};

/** The vehicle page, with everything but the documents loading fine. */
function setup(documents: MockResponse) {
  mockApi({
    'GET /me': { body: me },
    'GET /settings': { body: DEFAULT_USER_SETTINGS },
    'GET /config': { body: { maxUploadMb: 10 } },
    'GET /notifications': { body: emptyList },
    'GET /vehicles/v1': { body: car },
    'GET /vehicles/v1/odometer': { body: [] },
    'GET /vehicles/v1/maintenance': { body: [] },
    'GET /vehicles/v1/maintenance/spending': { body: { total: 0 } },
    'GET /vehicles/v1/schedules': { body: [] },
    'GET /vehicles/v1/fuel-logs': { body: [] },
    'GET /vehicles/v1/expenses': { body: [] },
    'GET /vehicles/v1/stats': { body: stats },
    'GET /vehicles/v1/documents': documents,
  });
  return renderApp('/vehicles/v1');
}

describe('vehicle page documents', () => {
  beforeEach(() => {
    mockMediaQuery(true);
  });

  it('shows the section once the documents are loaded', async () => {
    await setup({ body: [] });

    expect(screen.getByRole('heading', { name: 'Toyota Corolla', level: 1 })).toBeInTheDocument();
    expect(screen.getByText('Todavía no hay documentos.')).toBeInTheDocument();
  });

  it('shows the route error when the documents cannot be loaded', async () => {
    // The router logs the error of a loader.
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await setup({ status: 500, body: { type: 'about:blank', title: 'Error', status: 500 } });

    expect(await screen.findByRole('alert')).toHaveTextContent('Algo ha ido mal');
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Documentos' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Toyota Corolla', level: 1 })).not.toBeInTheDocument();
  });
});
