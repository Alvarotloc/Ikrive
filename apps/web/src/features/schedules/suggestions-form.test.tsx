import {
  type CreateMaintenanceScheduleInput,
  DEFAULT_USER_SETTINGS,
  type MaintenanceSchedule,
  type Me,
  type UserSettings,
  type Vehicle,
  type VehicleStats,
} from '@ikrive/shared';
import { screen, waitFor, within } from '@testing-library/react';
import { toast } from 'sonner';
import { afterEach, describe, expect, it } from 'vitest';
import { todayIso } from '@/lib/format';
import { type MockResponse, mockApi, mockMediaQuery } from '@/test/render';
import { renderApp } from '@/test/render-app';

const me: Me = { id: 'u1', name: 'Ana', email: 'ana@example.com', role: 'user' };

const car: Vehicle = {
  id: 'v1',
  name: null,
  make: 'Seat',
  model: 'Ibiza',
  version: null,
  year: 2018,
  plate: null,
  vin: null,
  type: 'car',
  fuelType: 'gasoline',
  purchaseDate: '2020-01-01',
  purchasePrice: null,
  purchaseOdometer: 3_000,
  notes: null,
  status: 'active',
  soldAt: null,
  archivedAt: null,
  photoUrl: null,
  odometer: { value: 84_000, date: '2026-01-01' },
  createdAt: '2025-01-01T10:00:00.000Z',
  updatedAt: '2025-01-01T10:00:00.000Z',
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

/** The schedule stored for a `POST` body. */
const saved = (id: string, body: CreateMaintenanceScheduleInput): MaintenanceSchedule => ({
  id,
  vehicleId: 'v1',
  title: body.title,
  category: body.category,
  intervalMonths: body.intervalMonths ?? null,
  intervalDistance: body.intervalDistance ?? null,
  warnDays: body.warnDays ?? 30,
  warnDistance: body.warnDistance ?? 1000,
  lastDoneDate: body.lastDoneDate ?? '2026-01-01',
  lastDoneOdometer: body.lastDoneOdometer ?? null,
  nextDueDate: '2030-01-01',
  nextDueDateEstimated: false,
  nextDueOdometer: null,
  status: 'ok',
  dueSoonByEstimate: false,
  createdAt: '2026-01-01T10:00:00.000Z',
  updatedAt: '2026-01-01T10:00:00.000Z',
});

const serverError: MockResponse = {
  status: 500,
  body: { type: 'about:blank', title: 'Internal Server Error', status: 500 },
};

interface SetupOptions {
  vehicle?: Partial<Vehicle>;
  settings?: Partial<UserSettings>;
  schedules?: MaintenanceSchedule[];
  /** Whether the nth `POST` of a schedule (from 1) fails. */
  fails?: (attempt: number) => boolean;
  path?: string;
}

/** The app at the suggestions of `v1`, over an API that stores the schedules; `posts` has every body sent. */
async function setup({
  vehicle = {},
  settings = {},
  schedules = [],
  fails = () => false,
  path = '/vehicles/v1/suggested-schedules',
}: SetupOptions = {}) {
  mockMediaQuery(true);
  const body = { ...car, ...vehicle };
  const stored = [...schedules];
  const posts: CreateMaintenanceScheduleInput[] = [];
  mockApi({
    'GET /me': { body: me },
    'GET /settings': { body: { ...DEFAULT_USER_SETTINGS, ...settings } },
    'GET /config': { body: { maxUploadMb: 10 } },
    'GET /notifications': { body: { items: [], total: 0, unreadCount: 0 } },
    'POST /vehicles': { status: 201, body },
    'GET /vehicles/v1': { body },
    'GET /vehicles/v1/odometer': { body: [] },
    'GET /vehicles/v1/maintenance': { body: [] },
    'GET /vehicles/v1/maintenance/spending': { body: { total: 0 } },
    'GET /vehicles/v1/schedules': () => ({ body: [...stored] }),
    'GET /vehicles/v1/documents': { body: [] },
    'GET /vehicles/v1/fuel-logs': { body: [] },
    'GET /vehicles/v1/expenses': { body: [] },
    'GET /vehicles/v1/stats': { body: stats },
    'POST /vehicles/v1/schedules': async (request) => {
      const input = (await request.json()) as CreateMaintenanceScheduleInput;
      posts.push(input);
      if (fails(posts.length)) return serverError;
      const schedule = saved(`new-${posts.length}`, input);
      stored.push(schedule);
      return { status: 201, body: schedule };
    },
  });
  return { posts, ...(await renderApp(path)) };
}

const box = (name: string) => screen.getByRole('checkbox', { name });
const rowOf = (name: string) => box(name).closest('li') as HTMLElement;
/** The fields of a selected suggestion. */
const fields = (name: string) => within(screen.getByRole('group', { name }));
const submit = () => screen.getByRole('button', { name: 'Añadir seleccionados' });
const listed = () => screen.getAllByRole('checkbox').map((item) => item.closest('label')?.textContent);

describe('suggested schedules page', () => {
  afterEach(() => {
    toast.dismiss();
  });

  it('lists the suggestions of the vehicle with none selected', async () => {
    const gasoline = await setup();

    expect(screen.getByRole('heading', { level: 1, name: 'Mantenimientos sugeridos' })).toBeInTheDocument();
    expect(screen.getByText('Seat Ibiza')).toBeInTheDocument();
    expect(listed()).toEqual([
      'Aceite y filtro de aceite',
      'Filtro de aire',
      'Filtro del habitáculo',
      'Bujías',
      'Correa de distribución',
      'Líquido refrigerante',
      'Revisión de frenos',
      'Líquido de frenos',
      'Revisión de neumáticos',
      'Revisión de la batería de 12 V',
      'ITV',
    ]);
    for (const checkbox of screen.getAllByRole('checkbox')) expect(checkbox).not.toBeChecked();
    expect(submit()).toBeDisabled();
    expect(
      screen.getByText('Los intervalos son orientativos. Manda siempre el manual del fabricante.'),
    ).toBeInTheDocument();
    expect(rowOf('Aceite y filtro de aceite')).toHaveTextContent('Cada 12 meses o 15.000 km');
    expect(rowOf('Líquido refrigerante')).toHaveTextContent('Cada 48 meses');
    expect(rowOf('Correa de distribución')).toHaveTextContent(
      'Solo si tu motor lleva correa: muchos llevan cadena.',
    );
    expect(rowOf('ITV')).toHaveTextContent('La frecuencia depende del país');
    gasoline.unmount();

    await setup({ vehicle: { fuelType: 'electric' } });

    expect(listed()).toEqual([
      'Filtro del habitáculo',
      'Revisión de frenos',
      'Líquido de frenos',
      'Revisión de neumáticos',
      'Revisión de la batería de 12 V',
      'ITV',
    ]);
  });

  it('shows the intervals in miles', async () => {
    const { user } = await setup({ settings: { distanceUnit: 'mi' } });

    expect(rowOf('Aceite y filtro de aceite')).toHaveTextContent('Cada 12 meses o 9000 mi');
    await user.click(box('Aceite y filtro de aceite'));
    expect(fields('Aceite y filtro de aceite').getByLabelText('Cada (mi)')).toHaveValue('9000');
    expect(fields('Aceite y filtro de aceite').getByLabelText('Última vez (mi)')).toHaveValue('');
  });

  it('shows editable fields when a suggestion is selected', async () => {
    const { user } = await setup();
    const name = 'Aceite y filtro de aceite';
    expect(screen.queryByRole('group', { name })).not.toBeInTheDocument();

    await user.click(box(name));

    expect(fields(name).getByLabelText('Cada (meses)')).toHaveValue('12');
    expect(fields(name).getByLabelText('Cada (km)')).toHaveValue('15000');
    expect(fields(name).getByLabelText('Última vez (fecha)')).toHaveValue('');
    expect(fields(name).getByLabelText('Última vez (km)')).toHaveValue('');
    expect(screen.queryByRole('group', { name: 'Filtro de aire' })).not.toBeInTheDocument();
    expect(submit()).toBeEnabled();

    await user.clear(fields(name).getByLabelText('Cada (km)'));
    await user.type(fields(name).getByLabelText('Cada (km)'), '10.000');
    await user.type(fields(name).getByLabelText('Última vez (km)'), '80.000');
    await user.click(box(name));
    expect(screen.queryByRole('group', { name })).not.toBeInTheDocument();
    expect(submit()).toBeDisabled();

    await user.click(box(name));
    expect(fields(name).getByLabelText('Cada (km)')).toHaveValue('10.000');
    expect(fields(name).getByLabelText('Última vez (km)')).toHaveValue('80.000');
  });

  it('explains how a blank last done counts', async () => {
    const help =
      'Si dejas vacía la última vez, se cuenta desde hoy. Si no sabes cuándo se hizo, puede que ya toque: compruébalo.';
    const noOdometer =
      'Este vehículo no tiene kilometraje. Si no indicas la última vez en km, solo se contará por fecha.';
    const withReadings = await setup();
    expect(screen.getByText(help)).toBeInTheDocument();
    expect(screen.queryByText(noOdometer)).not.toBeInTheDocument();
    await withReadings.user.click(box('Filtro de aire'));
    expect(fields('Filtro de aire').getByLabelText('Última vez (fecha)')).toHaveAccessibleDescription(help);
    withReadings.unmount();

    await setup({ vehicle: { odometer: null } });
    expect(screen.getByText(help)).toBeInTheDocument();
    expect(screen.getByText(noOdometer)).toBeInTheDocument();
  });

  it('shows the plans the vehicle already has in the category', async () => {
    const { user } = await setup({
      schedules: [
        saved('a', { title: 'Pastillas', category: 'brakes', intervalMonths: 24 }),
        saved('b', { title: 'Discos', category: 'brakes', intervalMonths: 48 }),
      ],
    });

    expect(rowOf('Revisión de frenos')).toHaveTextContent('Ya tienes en Frenos: Pastillas, Discos');
    expect(rowOf('Líquido de frenos')).toHaveTextContent('Ya tienes en Frenos: Pastillas, Discos');
    expect(rowOf('Filtro de aire')).not.toHaveTextContent('Ya tienes');
    await user.click(box('Revisión de frenos'));
    expect(box('Revisión de frenos')).toBeChecked();
    expect(submit()).toBeEnabled();
  });

  it('skips without creating any plan', async () => {
    const { user, posts, router } = await setup();

    await user.click(box('Aceite y filtro de aceite'));
    await user.click(screen.getByRole('button', { name: 'Ahora no' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Seat Ibiza' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/vehicles/v1');
    expect(posts).toEqual([]);
  });

  it('creates only the selected plans and opens the vehicle', async () => {
    const { user, posts, router } = await setup();
    const today = todayIso();

    // Selected out of order: they are created in the order of the list.
    await user.click(box('ITV'));
    await user.type(fields('ITV').getByLabelText('Última vez (fecha)'), '2026-02-01');
    await user.click(box('Aceite y filtro de aceite'));
    await user.click(box('Filtro de aire'));
    const airFilter = fields('Filtro de aire');
    await user.clear(airFilter.getByLabelText('Cada (meses)'));
    await user.clear(airFilter.getByLabelText('Cada (km)'));
    await user.type(airFilter.getByLabelText('Cada (km)'), '8.000');
    await user.type(airFilter.getByLabelText('Última vez (km)'), '80.500');
    // Selected and unselected again: not created.
    await user.click(box('Bujías'));
    await user.click(box('Bujías'));
    await user.click(submit());

    expect(await screen.findByRole('heading', { level: 1, name: 'Seat Ibiza' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/vehicles/v1');
    expect(await screen.findByText('3 reglas añadidas')).toBeInTheDocument();
    expect(posts).toEqual([
      {
        title: 'Aceite y filtro de aceite',
        category: 'oil_change',
        intervalMonths: 12,
        intervalDistance: 15_000,
        warnDays: 30,
        warnDistance: 1_000,
        lastDoneDate: today,
        lastDoneOdometer: 84_000,
      },
      {
        title: 'Filtro de aire',
        category: 'filters',
        intervalMonths: null,
        intervalDistance: 8_000,
        warnDays: 30,
        warnDistance: 800,
        lastDoneDate: today,
        lastDoneOdometer: 80_500,
      },
      {
        title: 'ITV',
        category: 'inspection',
        intervalMonths: 12,
        intervalDistance: null,
        warnDays: 30,
        warnDistance: 1_000,
        lastDoneDate: '2026-02-01',
        lastDoneOdometer: 84_000,
      },
    ]);
    for (const title of ['Aceite y filtro de aceite', 'Filtro de aire', 'ITV']) {
      expect(screen.getByText(title, { selector: 'strong' })).toBeInTheDocument();
    }
  });

  it('saves the title in the language of the user', async () => {
    const { user, posts } = await setup({ settings: { locale: 'en' } });

    await user.click(await screen.findByRole('checkbox', { name: '12 V battery check' }));
    await user.click(screen.getByRole('button', { name: 'Add selected' }));

    expect(await screen.findByText('1 schedule added')).toBeInTheDocument();
    expect(posts.map(({ title }) => title)).toEqual(['12 V battery check']);
  });

  it('shows the errors on their fields without creating any plan', async () => {
    const { user, posts, router } = await setup();
    await user.click(box('Aceite y filtro de aceite'));
    const oil = fields('Aceite y filtro de aceite');
    await user.clear(oil.getByLabelText('Cada (meses)'));
    await user.clear(oil.getByLabelText('Cada (km)'));
    await user.click(box('Filtro de aire'));
    const airFilter = fields('Filtro de aire');
    await user.clear(airFilter.getByLabelText('Cada (km)'));
    await user.type(airFilter.getByLabelText('Cada (km)'), 'abc');
    await user.click(box('Revisión de frenos'));
    await user.click(box('ITV'));
    await user.click(submit());

    const months = oil.getByLabelText('Cada (meses)');
    await waitFor(() => expect(months).toHaveAttribute('aria-invalid', 'true'));
    expect(months).toHaveAccessibleDescription('Indica un intervalo en meses o en km');
    expect(months).toHaveFocus();
    const distance = airFilter.getByLabelText('Cada (km)');
    expect(distance).toHaveAttribute('aria-invalid', 'true');
    expect(distance).toHaveAccessibleDescription(/\S/);
    const lastInspection = fields('ITV').getByLabelText('Última vez (fecha)');
    expect(lastInspection).toBeRequired();
    expect(lastInspection).toHaveAttribute('aria-invalid', 'true');
    expect(lastInspection).toHaveAccessibleDescription(
      'Indica la fecha de la última inspección. Si aún no ha pasado ninguna, añade su vencimiento en Documentos.',
    );
    expect(screen.getAllByRole('alert')).toHaveLength(3);
    expect(posts).toEqual([]);
    expect(router.state.location.pathname).toBe('/vehicles/v1/suggested-schedules');
  });

  it('keeps the plans created before a failure and retries only the rest', async () => {
    const { user, posts } = await setup({ fails: (attempt) => attempt === 2 });
    await user.click(box('Aceite y filtro de aceite'));
    await user.click(box('Revisión de frenos'));
    await user.clear(fields('Revisión de frenos').getByLabelText('Cada (meses)'));
    await user.type(fields('Revisión de frenos').getByLabelText('Cada (meses)'), '6');
    await user.click(box('Revisión de neumáticos'));
    await user.click(submit());

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Se han añadido 1 de 3. Vuelve a intentarlo para añadir el resto.',
    );
    // It stopped at the second one.
    expect(posts.map(({ title }) => title)).toEqual(['Aceite y filtro de aceite', 'Revisión de frenos']);
    expect(box('Aceite y filtro de aceite')).not.toBeChecked();
    await waitFor(() =>
      expect(rowOf('Aceite y filtro de aceite')).toHaveTextContent(
        'Ya tienes en Aceite: Aceite y filtro de aceite',
      ),
    );
    expect(box('Revisión de frenos')).toBeChecked();
    expect(fields('Revisión de frenos').getByLabelText('Cada (meses)')).toHaveValue('6');
    expect(box('Revisión de neumáticos')).toBeChecked();

    await user.click(submit());
    expect(await screen.findByRole('heading', { level: 1, name: 'Seat Ibiza' })).toBeInTheDocument();
    expect(await screen.findByText('2 reglas añadidas')).toBeInTheDocument();
    expect(posts.slice(2)).toEqual([
      expect.objectContaining({ title: 'Revisión de frenos', intervalMonths: 6, warnDays: 18 }),
      expect.objectContaining({ title: 'Revisión de neumáticos', intervalMonths: 12 }),
    ]);
  });

  it('shows the generic error when none is created', async () => {
    const { user, posts, router } = await setup({ fails: () => true });
    await user.click(box('Aceite y filtro de aceite'));
    await user.click(box('Revisión de frenos'));
    await user.click(submit());

    expect(await screen.findByRole('alert')).toHaveTextContent('Algo ha ido mal');
    expect(posts).toHaveLength(1);
    expect(box('Aceite y filtro de aceite')).toBeChecked();
    expect(box('Revisión de frenos')).toBeChecked();
    expect(submit()).toBeEnabled();
    expect(router.state.location.pathname).toBe('/vehicles/v1/suggested-schedules');
  });

  it('opens the suggestions after creating a vehicle', async () => {
    const { user, posts, router } = await setup({ path: '/vehicles/new' });
    await user.type(screen.getByLabelText('Marca'), 'Seat');
    await user.type(screen.getByLabelText('Modelo'), 'Ibiza');
    await user.click(screen.getByRole('button', { name: 'Añadir vehículo' }));

    expect(await screen.findByRole('heading', { name: 'Mantenimientos sugeridos' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/vehicles/v1/suggested-schedules');
    expect(await screen.findByText('Vehículo añadido')).toBeInTheDocument();
    expect(posts).toEqual([]);
  });
});
