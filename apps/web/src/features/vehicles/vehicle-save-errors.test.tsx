import { DEFAULT_USER_SETTINGS, type FuelType, type Me, type Vehicle } from '@ikrive/shared';
import { screen, waitFor } from '@testing-library/react';
import type { AsyncRemoteCallback } from 'drizzle-orm/sqlite-proxy';
import { toast } from 'sonner';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { setLocalMode } from '@/lib/app-mode';
import { dataSource } from '@/lib/data-source';
import { createMemorySqlite } from '@/test/memory-sqlite';
import { mockApi, mockMediaQuery } from '@/test/render';
import { renderApp } from '@/test/render-app';

/** The device database of the local mode: in memory, with inserts into `vehicles` failing as the plugin did. */
const device = vi.hoisted(() => ({ callback: null as AsyncRemoteCallback | null }));
vi.mock('@/lib/native-sqlite', () => ({
  openDeviceDatabase: async () => {
    if (!device.callback) throw new Error('No device database');
    return device.callback;
  },
}));

// Loaded before any test renders: see `features/mobile/welcome.test.tsx`.
beforeAll(async () => {
  await Promise.all([import('@/lib/data-source/local'), import('@/lib/native-sqlite')]);
});

const me: Me = { id: 'u1', name: 'Ana', email: 'ana@example.com', role: 'user' };
const serverError = {
  status: 500,
  body: { type: 'about:blank', title: 'Internal Server Error', status: 500 },
};

type User = Awaited<ReturnType<typeof renderApp>>['user'];

async function fillAndSubmit(user: User) {
  await user.type(await screen.findByLabelText('Marca'), 'Seat');
  await user.type(screen.getByLabelText('Modelo'), 'Ibiza');
  await user.click(screen.getByRole('button', { name: 'Añadir vehículo' }));
}

describe('saving a vehicle fails', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    // Toasts live in sonner's module state: the next test must not see this one's.
    toast.dismiss();
  });

  it('shows an error and stays on the form when the API fails', async () => {
    mockMediaQuery(true);
    const fetchMock = mockApi({
      'GET /me': { body: me },
      'GET /settings': { body: DEFAULT_USER_SETTINGS },
      'GET /notifications': { body: { items: [], total: 0, unreadCount: 0 } },
      'POST /vehicles': serverError,
    });
    const { user, router } = await renderApp('/vehicles/new');

    await fillAndSubmit(user);

    expect(await screen.findByText('Algo ha ido mal')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/vehicles/new');
    expect(fetchMock.mock.calls.some(([input]) => String(input).includes('/vehicles'))).toBe(true);
  });

  it('shows an error and stays on the form when the phone database fails', async () => {
    vi.stubEnv('MODE', 'native');
    mockMediaQuery(true);
    const fetchMock = mockApi({});
    const memory = createMemorySqlite();
    device.callback = async (sql, params, method) => {
      if (/^insert into "vehicles"/i.test(sql)) throw new Error('disk I/O error');
      return memory(sql, params, method);
    };
    setLocalMode(true);
    const { user, router } = await renderApp('/vehicles/new');

    await fillAndSubmit(user);

    expect(await screen.findByText('Algo ha ido mal')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/vehicles/new');
    await waitFor(async () => expect(await dataSource().vehicles.list('all')).toEqual([]));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  const phev: Vehicle = {
    id: 'v1',
    name: null,
    make: 'Kia',
    model: 'Niro',
    version: null,
    year: 2022,
    plate: null,
    vin: null,
    type: 'car',
    fuelType: 'plugin_hybrid',
    purchaseDate: null,
    purchasePrice: null,
    purchaseOdometer: null,
    notes: null,
    status: 'active',
    soldAt: null,
    archivedAt: null,
    photoUrl: null,
    odometer: null,
    createdAt: '2025-01-01T10:00:00.000Z',
    updatedAt: '2025-01-01T10:00:00.000Z',
  };
  const editRoutes = {
    'GET /me': { body: me },
    'GET /settings': { body: DEFAULT_USER_SETTINGS },
    'GET /notifications': { body: { items: [], total: 0, unreadCount: 0 } },
    'GET /vehicles/v1': { body: phev },
  };

  it.each<{ fuelType: FuelType; message: string }>([
    {
      fuelType: 'gasoline',
      message:
        'Hay cargas eléctricas guardadas y este tipo no las admite. Corrige las que estén mal apuntadas o elimina las que sobren, y vuelve a intentarlo.',
    },
    {
      fuelType: 'electric',
      message:
        'Hay repostajes de combustible guardados y este tipo no los admite. Corrige los que estén mal apuntados o elimina los que sobren, y vuelve a intentarlo.',
    },
  ])(
    'explains on the field why a plug-in hybrid cannot change its fuel type ($fuelType)',
    async ({ fuelType, message }) => {
      mockMediaQuery(true);
      mockApi({
        ...editRoutes,
        'PATCH /vehicles/v1': {
          status: 400,
          body: {
            type: 'about:blank',
            title: 'Validation failed',
            status: 400,
            errors: [{ path: 'fuelType', message: 'The vehicle has fuel logs with another energy' }],
          },
        },
      });
      const { user, router } = await renderApp('/vehicles/v1/edit');

      const model = await screen.findByLabelText('Modelo');
      await user.clear(model);
      await user.type(model, 'Niro PHEV');
      const select = screen.getByLabelText('Combustible');
      await user.selectOptions(select, fuelType);
      await user.click(screen.getByRole('button', { name: 'Guardar' }));

      expect(await screen.findByRole('alert')).toHaveTextContent(message);
      expect(select).toHaveAttribute('aria-invalid', 'true');
      expect(select).toHaveAccessibleDescription(message);
      expect(select).toHaveFocus();
      expect(select).toHaveValue(fuelType);
      expect(model).toHaveValue('Niro PHEV');
      expect(screen.queryByText('Algo ha ido mal')).not.toBeInTheDocument();
      expect(router.state.location.pathname).toBe('/vehicles/v1/edit');
    },
  );

  it('keeps the generic error for other failures when editing', async () => {
    mockMediaQuery(true);
    for (const response of [
      serverError,
      {
        status: 400,
        body: {
          type: 'about:blank',
          title: 'Validation failed',
          status: 400,
          errors: [{ path: 'year', message: 'Too big' }],
        },
      },
    ]) {
      mockApi({ ...editRoutes, 'PATCH /vehicles/v1': response });
      const { user, unmount } = await renderApp('/vehicles/v1/edit');

      await user.selectOptions(await screen.findByLabelText('Combustible'), 'gasoline');
      await user.click(screen.getByRole('button', { name: 'Guardar' }));

      expect(await screen.findByText('Algo ha ido mal')).toBeInTheDocument();
      expect(screen.getByLabelText('Combustible')).not.toHaveAttribute('aria-invalid', 'true');
      expect(screen.queryByText(/este tipo no l[ao]s admite/)).not.toBeInTheDocument();
      toast.dismiss();
      unmount();
    }
  });

  it('shows an error when saving the settings fails', async () => {
    mockMediaQuery(true);
    mockApi({
      'GET /me': { body: me },
      'GET /settings': { body: DEFAULT_USER_SETTINGS },
      'GET /notifications': { body: { items: [], total: 0, unreadCount: 0 } },
      'GET /notification-channels': { body: [] },
      'GET /settings/calendar-feed': { body: { enabled: false, createdAt: null } },
      'GET /me/api-tokens': { body: [] },
      'GET /public/auth-config': { body: { oidc: null } },
      'GET /auth/list-accounts': { body: [{ providerId: 'credential' }] },
      'PATCH /settings': serverError,
    });
    const { user } = await renderApp('/settings');

    await user.click(await screen.findByRole('button', { name: 'Guardar' }));

    expect(await screen.findByText('Algo ha ido mal')).toBeInTheDocument();
    expect(screen.queryByText('Ajustes guardados')).not.toBeInTheDocument();
  });
});
