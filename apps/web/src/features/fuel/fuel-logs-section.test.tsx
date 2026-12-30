import { fuelLogs } from '@ikrive/db/schema';
import { addDays, DEFAULT_USER_SETTINGS, type FuelLog, type Vehicle } from '@ikrive/shared';
import { screen, within } from '@testing-library/react';
import { Suspense } from 'react';
import { Toaster, toast } from 'sonner';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';
import i18n from '@/i18n';
import { setDataSource } from '@/lib/data-source';
import { createLocalDataSource, openLocalDatabase } from '@/lib/data-source/local';
import { queryKeys } from '@/lib/query-keys';
import { fakeImages } from '@/test/fake-images';
import { createMemoryFileStore } from '@/test/memory-file-store';
import { createMemorySqlite } from '@/test/memory-sqlite';
import { type MockRoutes, mockApi, mockMediaQuery, renderWithProviders } from '@/test/render';
import { FuelLogsSection } from './fuel-logs-section';

type FuelVehicle = Pick<Vehicle, 'id' | 'status' | 'fuelType' | 'odometer'>;

const car: FuelVehicle = {
  id: 'v1',
  status: 'active',
  fuelType: 'gasoline',
  odometer: { value: 132_480, date: '2025-09-01' },
};

const fuelLog = (overrides: Partial<FuelLog>): FuelLog => ({
  id: 'f1',
  vehicleId: 'v1',
  date: '2025-03-10',
  odometer: 120_000,
  energy: 'fuel',
  quantity: 40,
  totalPrice: 58.36,
  pricePerUnit: 1.459,
  fullTank: true,
  missedPrevious: false,
  createdAt: '2025-03-10T10:00:00.000Z',
  updatedAt: '2025-03-10T10:00:00.000Z',
  ...overrides,
});

const march = fuelLog({ id: 'march' });
const june = fuelLog({
  id: 'june',
  date: '2025-06-02',
  odometer: 125_300,
  quantity: 35.5,
  totalPrice: 55.1,
  pricePerUnit: 1.552,
  fullTank: false,
});
const september = fuelLog({ id: 'september', date: '2025-09-01', odometer: 132_480, quantity: 42.125 });

// Same formatters as `useFormat` with DEFAULT_USER_SETTINGS (km, EUR) in Spanish. Testing Library
// normalizes the rendered text (the non-breaking space before "€" becomes a plain one), so does `money`.
const money = (value: number) =>
  new Intl.NumberFormat('es', { style: 'currency', currency: 'EUR' }).format(value).replace(/\s/g, ' ');
const date = (iso: string) =>
  new Intl.DateTimeFormat('es', { dateStyle: 'medium', timeZone: 'UTC' }).format(
    new Date(`${iso}T00:00:00Z`),
  );

function setup(routes: MockRoutes, vehicle: Partial<FuelVehicle> = {}) {
  const fetchMock = mockApi({ 'GET /settings': { body: DEFAULT_USER_SETTINGS }, ...routes });
  const rendered = renderWithProviders(
    <>
      <Toaster />
      <Suspense fallback={null}>
        <FuelLogsSection vehicle={{ ...car, ...vehicle }} />
      </Suspense>
    </>,
  );
  return { fetchMock, ...rendered };
}

const calls = (fetchMock: Mock<typeof fetch>, method: string, path: string) =>
  fetchMock.mock.calls.filter(
    ([url, init]) => String(url) === `/api${path}` && (init?.method ?? 'GET') === method,
  );

/** Listed rows, in display order (toasts are list items too: skip them). */
const rows = () => screen.getAllByRole('listitem').filter((item) => !item.hasAttribute('data-sonner-toast'));

describe('FuelLogsSection', () => {
  // Sonner keeps toasts in a module-level store and replays the active ones to every new Toaster.
  afterEach(() => {
    toast.dismiss();
  });

  it("lists the vehicle's fuel logs newest first", async () => {
    setup({ 'GET /vehicles/v1/fuel-logs': { body: [june, march, september] } });

    expect(await screen.findByRole('heading', { name: 'Repostajes' })).toBeInTheDocument();
    expect(rows().map((row) => within(row).getByText(/·/, { selector: 'span' }).textContent)).toEqual([
      expect.stringContaining(date('2025-09-01')),
      expect.stringContaining(date('2025-06-02')),
      expect.stringContaining(date('2025-03-10')),
    ]);
  });

  it('shows date, km, quantity, prices and full tank of each log', async () => {
    setup({ 'GET /vehicles/v1/fuel-logs': { body: [march, june] } });

    const [first, second] = await screen.findAllByRole('listitem');
    expect(first).toHaveTextContent(`${money(55.1)} · 35,5 L`);
    expect(first).toHaveTextContent(`${date('2025-06-02')} · 125.300 km · 1,552 €/L`);
    expect(within(first as HTMLElement).getByText('Parcial')).toBeInTheDocument();
    expect(second).toHaveTextContent(`${money(58.36)} · 40 L`);
    expect(second).toHaveTextContent(`${date('2025-03-10')} · 120.000 km · 1,459 €/L`);
    expect(within(second as HTMLElement).getByText('Lleno')).toBeInTheDocument();
  });

  it('shows quantities in kWh for electric vehicles', async () => {
    setup(
      {
        'GET /vehicles/v1/fuel-logs': {
          body: [fuelLog({ energy: 'electricity', quantity: 52.125, pricePerUnit: 0.39 })],
        },
      },
      { fuelType: 'electric' },
    );

    const [row] = await screen.findAllByRole('listitem');
    expect(row).toHaveTextContent('52,125 kWh');
    expect(row).toHaveTextContent('0,39 €/kWh');
  });

  const charge = fuelLog({
    id: 'charge',
    date: '2025-06-02',
    odometer: 125_300,
    energy: 'electricity',
    quantity: 12.5,
    totalPrice: 2.25,
    pricePerUnit: 0.18,
  });

  it('shows each log of a plug-in hybrid in the unit of its energy', async () => {
    setup({ 'GET /vehicles/v1/fuel-logs': { body: [march, charge] } }, { fuelType: 'plugin_hybrid' });

    const [first, second] = await screen.findAllByRole('listitem');
    expect(first).toHaveTextContent(`${money(2.25)} · 12,5 kWh`);
    expect(first).toHaveTextContent(`Carga · ${date('2025-06-02')} · 125.300 km · 0,18 €/kWh`);
    expect(second).toHaveTextContent(`${money(58.36)} · 40 L`);
    expect(second).toHaveTextContent(`Combustible · ${date('2025-03-10')} · 120.000 km · 1,459 €/L`);
  });

  it('names a charge in its badge, actions and delete dialog', async () => {
    let logs = [march, charge];
    const { user } = setup(
      {
        'GET /vehicles/v1/fuel-logs': () => ({ body: logs }),
        'DELETE /vehicles/v1/fuel-logs/charge': () => {
          logs = [march];
          return { status: 204 };
        },
      },
      { fuelType: 'plugin_hybrid' },
    );

    const [first, second] = (await screen.findAllByRole('listitem')) as [HTMLElement, HTMLElement];
    expect(within(first).getByText('Completa')).toBeInTheDocument();
    expect(
      within(first).getByRole('button', { name: `Editar la carga del ${date('2025-06-02')}` }),
    ).toBeInTheDocument();
    // The refuel next to it keeps its own texts.
    expect(within(second).getByText('Lleno')).toBeInTheDocument();
    expect(
      within(second).getByRole('button', { name: `Eliminar el repostaje del ${date('2025-03-10')}` }),
    ).toBeInTheDocument();

    await user.click(
      within(first).getByRole('button', { name: `Eliminar la carga del ${date('2025-06-02')}` }),
    );
    const confirm = screen.getByRole('alertdialog');
    expect(confirm).toHaveTextContent(`¿Eliminar la carga del ${date('2025-06-02')}?`);
    expect(confirm).toHaveTextContent(
      'Se borrarán la carga y su lectura de kilómetros. No se puede deshacer.',
    );
    await user.click(within(confirm).getByRole('button', { name: 'Eliminar' }));

    expect(await screen.findByText('Carga eliminada')).toBeInTheDocument();
    expect(rows()).toHaveLength(1);
  });

  it('does not name the energy in other vehicles', async () => {
    for (const [fuelType, log] of [
      ['gasoline', march],
      ['electric', charge],
    ] as const) {
      const { unmount } = setup({ 'GET /vehicles/v1/fuel-logs': { body: [log] } }, { fuelType });
      const [row] = (await screen.findAllByRole('listitem')) as [HTMLElement];
      expect(within(row).getByText(/·/, { selector: 'span' }).textContent).toMatch(
        new RegExp(`^${date(log.date)} · `),
      );
      expect(row).not.toHaveTextContent(/Combustible|Carga/);
      expect(within(row).getByText('Lleno')).toBeInTheDocument();
      expect(
        within(row).getByRole('button', { name: `Editar el repostaje del ${date(log.date)}` }),
      ).toBeInTheDocument();
      unmount();
    }
  });

  it('shows the empty message when there are no logs', async () => {
    setup({ 'GET /vehicles/v1/fuel-logs': { body: [] } });

    expect(await screen.findByText('Todavía no hay repostajes registrados.')).toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });

  it('shows the add button only for active vehicles', async () => {
    const { unmount } = setup({ 'GET /vehicles/v1/fuel-logs': { body: [] } });
    expect(await screen.findByRole('button', { name: 'Añadir repostaje' })).toBeInTheDocument();
    unmount();

    for (const status of ['sold', 'archived'] as const) {
      const rendered = setup({ 'GET /vehicles/v1/fuel-logs': { body: [march] } }, { status });
      expect(await screen.findByRole('heading', { name: 'Repostajes' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Añadir repostaje' })).not.toBeInTheDocument();
      // Editing and deleting stay available.
      expect(
        screen.getByRole('button', { name: `Editar el repostaje del ${date('2025-03-10')}` }),
      ).toBeEnabled();
      rendered.unmount();
    }
  });

  it('opens the add form when the button is pressed', async () => {
    const { user } = setup({ 'GET /vehicles/v1/fuel-logs': { body: [] } });

    await user.click(await screen.findByRole('button', { name: 'Añadir repostaje' }));

    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByRole('heading', { name: 'Añadir repostaje' })).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Kilometraje (km)')).toHaveValue('132480');
  });

  it('opens the form prefilled when editing a log', async () => {
    const { user } = setup({ 'GET /vehicles/v1/fuel-logs': { body: [march, june] } });

    await user.click(
      await screen.findByRole('button', { name: `Editar el repostaje del ${date('2025-06-02')}` }),
    );

    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByRole('heading', { name: 'Editar repostaje' })).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Kilometraje (km)')).toHaveValue('125300');
    expect(within(dialog).getByLabelText('Cantidad (L)')).toHaveValue('35,5');
    expect(within(dialog).getByLabelText('Precio total (EUR)')).toHaveValue('55,1');
    expect(within(dialog).getByLabelText('Precio por L (EUR)')).toHaveValue('1,552');
    expect(within(dialog).getByLabelText('Depósito lleno')).not.toBeChecked();
  });

  it('deletes a log only after confirming', async () => {
    let logs = [march, june];
    const { user, fetchMock, queryClient } = setup({
      'GET /vehicles/v1/fuel-logs': () => ({ body: logs }),
      'DELETE /vehicles/v1/fuel-logs/june': () => {
        logs = [march];
        return { status: 204 };
      },
    });
    queryClient.setQueryData(queryKeys.vehicles.detail('v1'), { id: 'v1' });
    const deleteLabel = `Eliminar el repostaje del ${date('2025-06-02')}`;

    await user.click(await screen.findByRole('button', { name: deleteLabel }));
    const confirm = screen.getByRole('alertdialog');
    expect(confirm).toHaveTextContent(`¿Eliminar el repostaje del ${date('2025-06-02')}?`);
    await user.click(within(confirm).getByRole('button', { name: 'Cancelar' }));

    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(calls(fetchMock, 'DELETE', '/vehicles/v1/fuel-logs/june')).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: deleteLabel }));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Eliminar' }));

    expect(await screen.findByText('Repostaje eliminado')).toBeInTheDocument();
    expect(calls(fetchMock, 'DELETE', '/vehicles/v1/fuel-logs/june')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: deleteLabel })).not.toBeInTheDocument();
    expect(rows()).toHaveLength(1);
    expect(calls(fetchMock, 'GET', '/vehicles/v1/fuel-logs')).toHaveLength(2);
    expect(queryClient.getQueryState(queryKeys.vehicles.detail('v1'))?.isInvalidated).toBe(true);
  });

  it('shows the generic error when deleting fails', async () => {
    const { user } = setup({
      'GET /vehicles/v1/fuel-logs': { body: [march] },
      'DELETE /vehicles/v1/fuel-logs/march': {
        status: 500,
        body: { type: 'about:blank', title: 'Error', status: 500 },
      },
    });

    await user.click(
      await screen.findByRole('button', { name: `Eliminar el repostaje del ${date('2025-03-10')}` }),
    );
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Eliminar' }));

    expect(await screen.findByText(i18n.t('common.error'))).toBeInTheDocument();
    expect(rows()).toHaveLength(1);
  });
});

/** `count` refuels, one a day from 2017-01-01: the last one is the newest. */
const history = (count: number): FuelLog[] =>
  Array.from({ length: count }, (_, index) =>
    fuelLog({ id: `f${index}`, date: addDays('2017-01-01', index), odometer: 10_000 + index * 100 }),
  );

/** Date of each listed refuel, in display order. */
const listedDates = () =>
  rows().map((row) => within(row).getByText(/·/, { selector: 'span' }).textContent?.split(' · ')[0]);

const pages = () => screen.getByRole('navigation', { name: 'Páginas de repostajes' });
const pageButton = (name: string) => within(pages()).getByRole('button', { name });

describe('FuelLogsSection pages', () => {
  const scrollIntoView = vi.fn();

  // jsdom lacks `scrollIntoView` and `matchMedia` (read by the pager when changing page).
  beforeEach(() => {
    scrollIntoView.mockClear();
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      value: scrollIntoView,
    });
    mockMediaQuery(false);
  });

  afterEach(() => {
    Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView');
    toast.dismiss();
  });

  const logs = history(3000);
  // Newest first: the refuel shown at position `n` (0-based) of the whole history.
  const nth = (n: number) => date((logs[logs.length - 1 - n] as FuelLog).date);
  const expectedDates = (first: number, count: number) =>
    Array.from({ length: count }, (_, index) => nth(first + index));

  it('paints only the newest 20 of 3000 refuels', async () => {
    setup({ 'GET /vehicles/v1/fuel-logs': { body: logs } });

    expect(await screen.findByText('1–20 de 3000')).toBeInTheDocument();
    expect(rows()).toHaveLength(20);
    expect(listedDates()).toEqual(expectedDates(0, 20));
    expect(screen.getAllByRole('button', { name: /^Editar el repostaje/ })).toHaveLength(20);
  });

  it('next and previous pages show the following refuels in order', async () => {
    const { user } = setup({ 'GET /vehicles/v1/fuel-logs': { body: logs } });
    await screen.findByText('1–20 de 3000');

    await user.click(pageButton('Siguiente'));
    expect(screen.getByText('21–40 de 3000')).toBeInTheDocument();
    expect(listedDates()).toEqual(expectedDates(20, 20));

    await user.click(pageButton('Siguiente'));
    expect(screen.getByText('41–60 de 3000')).toBeInTheDocument();
    expect(listedDates()).toEqual(expectedDates(40, 20));

    await user.click(pageButton('Anterior'));
    expect(screen.getByText('21–40 de 3000')).toBeInTheDocument();
    expect(listedDates()).toEqual(expectedDates(20, 20));
    expect(rows()).toHaveLength(20);
  });

  it('changing page scrolls to the top of the refuels', async () => {
    const { user } = setup({ 'GET /vehicles/v1/fuel-logs': { body: logs } });
    await screen.findByText('1–20 de 3000');
    expect(scrollIntoView).not.toHaveBeenCalled();

    await user.click(pageButton('Siguiente'));

    expect(scrollIntoView).toHaveBeenCalledOnce();
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'start', behavior: 'smooth' });
    const target = scrollIntoView.mock.contexts[0] as HTMLElement;
    expect(within(target).getByRole('heading', { name: 'Repostajes' })).toBeInTheDocument();
  });

  it('last page shows the oldest refuels', async () => {
    const { user } = setup({ 'GET /vehicles/v1/fuel-logs': { body: logs } });
    await screen.findByText('1–20 de 3000');

    await user.click(pageButton('Última'));

    expect(screen.getByText('2981–3000 de 3000')).toBeInTheDocument();
    expect(listedDates()).toEqual(expectedDates(2980, 20));
    expect(listedDates().at(-1)).toBe(date('2017-01-01'));
    expect(pageButton('Siguiente')).toBeDisabled();
  });

  it('falls back to the previous page when its last refuel is deleted', async () => {
    let current = history(41);
    const oldest = current[0] as FuelLog;
    const { user, queryClient } = setup({
      'GET /vehicles/v1/fuel-logs': () => ({ body: current }),
      [`DELETE /vehicles/v1/fuel-logs/${oldest.id}`]: () => {
        current = current.slice(1);
        return { status: 204 };
      },
    });
    queryClient.setQueryData(queryKeys.vehicles.detail('v1'), { id: 'v1' });
    await screen.findByText('1–20 de 41');
    await user.click(pageButton('Última'));
    expect(screen.getByText('41–41 de 41')).toBeInTheDocument();
    expect(rows()).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: `Eliminar el repostaje del ${date(oldest.date)}` }));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Eliminar' }));

    expect(await screen.findByText('21–40 de 40')).toBeInTheDocument();
    expect(rows()).toHaveLength(20);
    expect(listedDates().at(-1)).toBe(date(addDays('2017-01-01', 1)));
    expect(pageButton('Siguiente')).toBeDisabled();
    expect(pageButton('Anterior')).toBeEnabled();
    // From the page shown, "previous" goes to the first one.
    await user.click(pageButton('Anterior'));
    expect(screen.getByText('1–20 de 40')).toBeInTheDocument();
  });

  it('paints the newest 20 refuels of the local database', async () => {
    const db = await openLocalDatabase(createMemorySqlite());
    const local = createLocalDataSource(db, { files: createMemoryFileStore(), images: fakeImages() });
    setDataSource(local);
    // Nothing goes to the network in local mode.
    mockApi({});
    const vehicle = await local.vehicles.create({ make: 'Seat', model: 'Ibiza', fuelType: 'gasoline' });
    const rowsToInsert = logs.map(({ id: _id, createdAt: _createdAt, updatedAt: _updatedAt, ...log }) => ({
      ...log,
      vehicleId: vehicle.id,
    }));
    // In batches: one statement per refuel would take seconds.
    for (let index = 0; index < rowsToInsert.length; index += 500) {
      await db.insert(fuelLogs).values(rowsToInsert.slice(index, index + 500));
    }

    renderWithProviders(
      <Suspense fallback={null}>
        <FuelLogsSection vehicle={vehicle} />
      </Suspense>,
    );

    expect(await screen.findByText('1–20 de 3000')).toBeInTheDocument();
    expect(rows()).toHaveLength(20);
    expect(listedDates()).toEqual(expectedDates(0, 20));
  });
});
