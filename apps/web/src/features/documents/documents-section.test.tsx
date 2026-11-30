import { DEFAULT_USER_SETTINGS, type Vehicle, type VehicleDocument } from '@ikrive/shared';
import { screen, waitFor, within } from '@testing-library/react';
import { Suspense } from 'react';
import { Toaster, toast } from 'sonner';
import { afterEach, beforeEach, describe, expect, it, type Mock } from 'vitest';
import { type MockRoutes, mockApi, mockMediaQuery, renderWithProviders } from '@/test/render';
import { DocumentsSection } from './documents-section';

type SectionVehicle = Pick<Vehicle, 'id' | 'status' | 'name' | 'make' | 'model'>;

const car: SectionVehicle = { id: 'v1', status: 'active', name: null, make: 'Seat', model: 'León' };

const document = (overrides: Partial<VehicleDocument>): VehicleDocument => ({
  id: 'd1',
  vehicleId: 'v1',
  type: 'insurance',
  title: 'Póliza',
  expiryDate: '2099-03-01',
  warnDays: 30,
  notes: null,
  status: 'valid',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...overrides,
});

const policy = document({});
const undated = document({ id: 'd2', type: 'registration', title: 'Permiso', expiryDate: null });

const DOCUMENTS = '/vehicles/v1/documents';

// Same formatter as `useFormat` in Spanish.
const date = (iso: string) =>
  new Intl.DateTimeFormat('es', { dateStyle: 'medium', timeZone: 'UTC' }).format(
    new Date(`${iso}T00:00:00Z`),
  );

function setup(routes: MockRoutes, vehicle: Partial<SectionVehicle> = {}) {
  const fetchMock = mockApi({
    'GET /settings': { body: DEFAULT_USER_SETTINGS },
    'GET /config': { body: { maxUploadMb: 1 } },
    ...routes,
  });
  const rendered = renderWithProviders(
    <>
      <Toaster />
      <Suspense fallback={null}>
        <DocumentsSection vehicle={{ ...car, ...vehicle }} />
      </Suspense>
    </>,
  );
  return { fetchMock, ...rendered };
}

const listing = (...documents: VehicleDocument[]): MockRoutes => ({
  [`GET ${DOCUMENTS}`]: { body: documents },
});

const calls = (fetchMock: Mock<typeof fetch>, method: string, path: string) =>
  fetchMock.mock.calls.filter(
    ([url, init]) => String(url) === `/api${path}` && (init?.method ?? 'GET') === method,
  );

/** Listed rows, in display order (toasts are list items too: skip them). */
const rows = () => screen.getAllByRole('listitem').filter((item) => !item.hasAttribute('data-sonner-toast'));
const titles = () => rows().map((row) => row.querySelector('strong')?.textContent);
const heading = () => screen.findByRole('heading', { name: 'Documentos' });
const actionNames = (row: HTMLElement) =>
  within(row)
    .getAllByRole('button')
    .map((button) => button.getAttribute('aria-label'));

describe('DocumentsSection', () => {
  beforeEach(() => {
    mockMediaQuery(false);
  });

  // Sonner keeps toasts in a module-level store and replays the active ones to every new Toaster.
  afterEach(() => {
    toast.dismiss();
  });

  it('lists the documents in the order received', async () => {
    setup(
      listing(
        document({ id: 'z', title: 'Zeta', expiryDate: '2099-03-01' }),
        undated,
        document({ id: 'a', title: 'Alfa', expiryDate: '2030-01-01' }),
      ),
    );

    await heading();
    expect(titles()).toEqual(['Zeta', 'Permiso', 'Alfa']);
  });

  it('shows the status that comes with each document', async () => {
    // None of them matches its date: the status is never recomputed.
    setup(
      listing(
        document({ id: 'd1', status: 'valid', expiryDate: '2000-01-01' }),
        document({ id: 'd2', status: 'expiring', expiryDate: '2099-01-01' }),
        document({ id: 'd3', status: 'expired', expiryDate: '2099-01-01' }),
      ),
    );

    await heading();
    const [valid, expiring, expired] = rows() as [HTMLElement, HTMLElement, HTMLElement];
    expect(within(valid).getByText('Vigente')).toHaveClass('text-success');
    expect(valid).toHaveTextContent(`Vence el ${date('2000-01-01')}`);
    expect(within(expiring).getByText('Próximo a caducar')).toHaveClass('text-warning');
    expect(expiring).toHaveTextContent(`Vence el ${date('2099-01-01')}`);
    expect(within(expired).getByText('Caducado')).toHaveClass('text-destructive');
    expect(expired).toHaveTextContent(`Venció el ${date('2099-01-01')}`);
  });

  it('shows type, title and expiry line', async () => {
    setup(
      listing(
        policy,
        document({
          id: 'd2',
          type: 'inspection',
          title: 'Revisión',
          status: 'expired',
          expiryDate: '2026-01-31',
        }),
        document({ id: 'd3', type: 'other', title: 'Pegatina', expiryDate: null }),
      ),
    );

    await heading();
    const [first, second, third] = rows() as [HTMLElement, HTMLElement, HTMLElement];
    expect(within(first).getByText('Seguro')).toHaveClass('border-dashed');
    expect(within(first).getByText('Póliza', { selector: 'strong' })).toBeInTheDocument();
    expect(within(first).getByText(`Vence el ${date('2099-03-01')}`)).toBeInTheDocument();
    expect(within(second).getByText('ITV')).toHaveClass('border-dashed');
    expect(within(second).getByText(`Venció el ${date('2026-01-31')}`)).toBeInTheDocument();
    expect(within(third).getByText('Otro')).toHaveClass('border-dashed');
    expect(within(third).getByText('Sin fecha de vencimiento')).toBeInTheDocument();
  });

  it('shows an undated document as valid without calendar nor renewal', async () => {
    setup(listing(undated));

    await heading();
    const [row] = rows() as [HTMLElement];
    expect(within(row).getByText('Vigente')).toBeInTheDocument();
    expect(within(row).getByText('Sin fecha de vencimiento')).toBeInTheDocument();
    expect(actionNames(row)).toEqual(['Archivos de «Permiso»', 'Editar «Permiso»', 'Eliminar «Permiso»']);
  });

  it('shows the empty message', async () => {
    setup(listing());

    expect(await screen.findByText('Todavía no hay documentos.')).toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });

  it('hides only the add button for archived and sold vehicles', async () => {
    const { user, unmount } = setup(listing(policy));
    await user.click(await screen.findByRole('button', { name: 'Añadir documento' }));
    expect(screen.getByRole('dialog', { name: 'Añadir documento' })).toBeInTheDocument();
    unmount();

    for (const status of ['sold', 'archived'] as const) {
      const rendered = setup(listing(policy), { status });
      await heading();
      expect(screen.queryByRole('button', { name: 'Añadir documento' })).not.toBeInTheDocument();
      const [row] = rows() as [HTMLElement];
      expect(actionNames(row)).toHaveLength(5);
      for (const button of within(row).getAllByRole('button')) expect(button).toBeEnabled();
      rendered.unmount();
    }
  });

  it('names every action after its document', async () => {
    setup(listing(policy, document({ id: 'd2', title: 'ITV', type: 'inspection' })));

    await heading();
    expect(rows().map(actionNames)).toEqual(
      ['Póliza', 'ITV'].map((title) => [
        `Renovar «${title}»`,
        `Añadir «${title}» al calendario`,
        `Archivos de «${title}»`,
        `Editar «${title}»`,
        `Eliminar «${title}»`,
      ]),
    );
  });

  it('deletes a document and warns about its files only after confirming', async () => {
    let documents = [policy, undated];
    const { user, fetchMock } = setup({
      [`GET ${DOCUMENTS}`]: () => ({ body: documents }),
      [`DELETE ${DOCUMENTS}/d1`]: () => {
        documents = [undated];
        return { status: 204 };
      },
    });

    await user.click(await screen.findByRole('button', { name: 'Eliminar «Póliza»' }));
    const confirm = screen.getByRole('alertdialog', { name: '¿Eliminar «Póliza»?' });
    expect(confirm).toHaveAccessibleDescription(
      'Se borrarán el documento y todos sus archivos. No se puede deshacer.',
    );
    await user.click(within(confirm).getByRole('button', { name: 'Cancelar' }));
    expect(calls(fetchMock, 'DELETE', `${DOCUMENTS}/d1`)).toHaveLength(0);
    expect(titles()).toEqual(['Póliza', 'Permiso']);

    await user.click(screen.getByRole('button', { name: 'Eliminar «Póliza»' }));
    expect(calls(fetchMock, 'DELETE', `${DOCUMENTS}/d1`)).toHaveLength(0);
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Eliminar' }));

    expect(await screen.findByText('Documento eliminado')).toBeInTheDocument();
    expect(calls(fetchMock, 'DELETE', `${DOCUMENTS}/d1`)).toHaveLength(1);
    expect(titles()).toEqual(['Permiso']);
  });

  it('shows the generic error and keeps the document when deleting fails', async () => {
    const { user } = setup({
      ...listing(policy),
      [`DELETE ${DOCUMENTS}/d1`]: {
        status: 500,
        body: { type: 'about:blank', title: 'Error', status: 500 },
      },
    });

    await user.click(await screen.findByRole('button', { name: 'Eliminar «Póliza»' }));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Eliminar' }));

    expect(await screen.findByText('Algo ha ido mal')).toBeInTheDocument();
    expect(titles()).toEqual(['Póliza']);
    expect(screen.queryByText('Documento eliminado')).not.toBeInTheDocument();
  });

  it('refreshes the list and the status after creating, editing, renewing and deleting', async () => {
    let documents: VehicleDocument[] = [];
    const put = (changes: Partial<VehicleDocument>) => {
      documents = [document({ title: 'ITV', type: 'inspection', ...changes })];
      return documents[0];
    };
    const patches = [
      () => put({ title: 'ITV 2026', status: 'expired', expiryDate: '2026-01-31' }),
      () => put({ title: 'ITV 2026', status: 'expiring', expiryDate: '2027-01-31' }),
    ];
    const { user, fetchMock } = setup({
      [`GET ${DOCUMENTS}`]: () => ({ body: documents }),
      [`POST ${DOCUMENTS}`]: () => ({ status: 201, body: put({ status: 'valid', expiryDate: null }) }),
      [`PATCH ${DOCUMENTS}/d1`]: () => ({ body: patches.shift()?.() }),
      [`DELETE ${DOCUMENTS}/d1`]: () => {
        documents = [];
        return { status: 204 };
      },
    });
    const lists = () => calls(fetchMock, 'GET', DOCUMENTS).length;
    const save = () => user.click(screen.getByRole('button', { name: 'Guardar' }));
    await heading();
    expect(lists()).toBe(1);

    await user.click(screen.getByRole('button', { name: 'Añadir documento' }));
    await user.type(screen.getByLabelText('Título'), 'ITV');
    await save();
    expect(await screen.findByText('Vigente')).toBeInTheDocument();
    expect(lists()).toBe(2);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: 'Editar «ITV»' }));
    expect(screen.getByRole('dialog', { name: 'Editar documento' })).toBeInTheDocument();
    expect(screen.getByLabelText('Título')).toHaveValue('ITV');
    await user.type(screen.getByLabelText('Título'), ' 2026');
    await user.type(screen.getByLabelText('Fecha de vencimiento'), '2026-01-31');
    await save();
    expect(await screen.findByText('Caducado')).toBeInTheDocument();
    expect(lists()).toBe(3);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: 'Renovar «ITV 2026»' }));
    expect(screen.getByRole('dialog', { name: 'Renovar documento' })).toHaveAccessibleDescription('ITV 2026');
    await user.type(screen.getByLabelText('Nueva fecha de vencimiento'), '2027-01-31');
    await save();
    expect(await screen.findByText('Próximo a caducar')).toBeInTheDocument();
    expect(lists()).toBe(4);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: 'Eliminar «ITV 2026»' }));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Eliminar' }));
    expect(await screen.findByText('Todavía no hay documentos.')).toBeInTheDocument();
    expect(lists()).toBe(5);
  });
});
