import { DEFAULT_USER_SETTINGS } from '@ikrive/shared';
import { useQuery } from '@tanstack/react-query';
import { screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { Toaster, toast } from 'sonner';
import { afterEach, beforeEach, describe, expect, it, type Mock } from 'vitest';
import { expensesQuery } from '@/features/expenses/queries';
import i18n from '@/i18n';
import { todayIso } from '@/lib/format';
import {
  type MockResponse,
  type MockRoutes,
  mockApi,
  mockMediaQuery,
  renderWithProviders,
} from '@/test/render';
import { RenewDocumentDialog } from './renew-form';

const DOCUMENT = '/vehicles/v1/documents/d1';
const FILES = `${DOCUMENT}/attachments`;
const renewed: MockResponse = { body: { id: 'd1', title: 'Póliza', expiryDate: '2027-12-31' } };

const problem = (status: number): MockResponse => ({
  status,
  body: { type: 'about:blank', title: 'Error', status },
});

// Same formatter as `useFormat` in Spanish.
const date = (iso: string) =>
  new Intl.DateTimeFormat('es', { dateStyle: 'medium', timeZone: 'UTC' }).format(
    new Date(`${iso}T00:00:00Z`),
  );

/** The expenses of the vehicle page, observed next to the dialog so their refetch can be counted. */
function ExpensesObserver() {
  useQuery(expensesQuery('v1'));
  return null;
}

/** Owns the `open` state like the section does, so closing the dialog is observable. */
function Harness({ withExpenses = false }: { withExpenses?: boolean }) {
  const [open, setOpen] = useState(true);
  return (
    <>
      <Toaster />
      {withExpenses && <ExpensesObserver />}
      <RenewDocumentDialog
        vehicleId="v1"
        document={{ id: 'd1', title: 'Póliza', type: 'registration', expiryDate: '2026-12-31' }}
        open={open}
        onOpenChange={setOpen}
      />
    </>
  );
}

function setup(routes: MockRoutes = {}, { withExpenses = false } = {}) {
  const fetchMock = mockApi({
    'GET /settings': { body: DEFAULT_USER_SETTINGS },
    'GET /config': { body: { maxUploadMb: 1 } },
    ...routes,
  });
  return { fetchMock, ...renderWithProviders(<Harness withExpenses={withExpenses} />) };
}

/** Every write sent, in order, with its JSON body (or the name of its file). */
const writes = (fetchMock: Mock<typeof fetch>) =>
  fetchMock.mock.calls
    .filter(([, init]) => init?.method !== undefined && init.method !== 'GET')
    .map(([url, init]) => [
      `${init?.method} ${String(url)}`,
      init?.body instanceof FormData
        ? (init.body.get('file') as File).name
        : init?.body && JSON.parse(String(init.body)),
    ]);

const uploaded: MockResponse = {
  status: 201,
  body: {
    id: 'a1',
    originalName: 'a.pdf',
    mimeType: 'application/pdf',
    size: 10,
    sha256: 'a'.repeat(64),
    url: `/api${FILES}/a1`,
    thumbnailUrl: null,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
};

const pdfFile = (name: string) => new File([new Uint8Array(10)], name, { type: 'application/pdf' });
const dateInput = () => screen.getByLabelText('Nueva fecha de vencimiento');
const fileInput = () => screen.getByLabelText('Elegir archivos');
const save = () => screen.getByRole('button', { name: 'Guardar' });
const renewal = [`PATCH /api${DOCUMENT}`, { expiryDate: '2027-12-31' }];

const EXPENSES = '/vehicles/v1/expenses';
const costInput = () => screen.getByLabelText('Coste de la renovación (EUR)');
const created: MockResponse = {
  status: 201,
  body: {
    id: 'e1',
    vehicleId: 'v1',
    date: '2026-01-01',
    category: 'tax',
    title: 'Póliza',
    description: null,
    cost: 98.5,
    recurrenceMonths: null,
    recurrenceEndDate: null,
    nextRecurrenceDate: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
};

describe('RenewDocumentDialog', () => {
  // A desktop by default (`useCanCapture`): no camera button next to the files.
  beforeEach(() => {
    mockMediaQuery(false);
  });

  // Sonner keeps toasts in a module-level store and replays the active ones to every new Toaster.
  afterEach(() => {
    toast.dismiss();
  });

  it('shows the current expiry date and an empty new one', () => {
    setup();

    expect(screen.getByRole('heading', { name: 'Renovar documento' })).toBeInTheDocument();
    expect(screen.getByText('Póliza')).toBeInTheDocument();
    expect(screen.getByText(`Vencimiento actual: ${date('2026-12-31')}`)).toBeInTheDocument();
    expect(dateInput()).toHaveValue('');
    expect(screen.getByRole('button', { name: 'Añadir archivos' })).toBeEnabled();
  });

  it('rejects a blank, equal or earlier date without calling the API', async () => {
    const { user, fetchMock } = setup({ [`PATCH ${DOCUMENT}`]: renewed });

    await user.click(save());
    expect(await screen.findByRole('alert')).toHaveTextContent('Este campo es obligatorio.');
    expect(dateInput()).toHaveAttribute('aria-invalid', 'true');

    for (const value of ['2026-12-31', '2026-12-30']) {
      await user.clear(dateInput());
      await user.type(dateInput(), value);
      await user.click(save());
      await waitFor(() =>
        expect(screen.getByRole('alert')).toHaveTextContent(
          'La nueva fecha debe ser posterior al vencimiento actual.',
        ),
      );
      expect(dateInput()).toHaveAttribute('aria-invalid', 'true');
    }
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(writes(fetchMock)).toEqual([]);
  });

  it('sends only the new expiry date and keeps the previous files', async () => {
    const { user, fetchMock } = setup({ [`PATCH ${DOCUMENT}`]: renewed });

    await user.type(dateInput(), '2027-12-31');
    await user.click(save());

    expect(await screen.findByText('Documento renovado')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    // Nothing else is written: no `DELETE` of the previous files.
    expect(writes(fetchMock)).toEqual([renewal]);
  });

  it('uploads the new files after renewing', async () => {
    const { user, fetchMock } = setup({ [`PATCH ${DOCUMENT}`]: renewed, [`POST ${FILES}`]: uploaded });

    await user.type(dateInput(), '2027-12-31');
    await user.upload(fileInput(), [pdfFile('a.pdf'), pdfFile('b.pdf')]);
    await user.click(save());

    expect(await screen.findByText('Documento renovado')).toBeInTheDocument();
    expect(await screen.findByText('2 archivos subidos')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(writes(fetchMock)).toEqual([
      renewal,
      [`POST /api${FILES}`, 'a.pdf'],
      [`POST /api${FILES}`, 'b.pdf'],
    ]);
  });

  it('offers the camera', async () => {
    mockMediaQuery(true);
    const { user, fetchMock } = setup({ [`PATCH ${DOCUMENT}`]: renewed, [`POST ${FILES}`]: uploaded });

    expect(screen.getByRole('button', { name: 'Hacer foto' })).toBeEnabled();
    const photo = new File([new Uint8Array(10)], 'JPEG_20261130.jpg', { type: 'image/jpeg' });
    await user.upload(screen.getByLabelText('Hacer una foto con la cámara'), photo);
    expect(screen.getByText('JPEG_20261130.jpg')).toBeInTheDocument();
    await user.type(dateInput(), '2027-12-31');
    await user.click(save());

    expect(await screen.findByText('1 archivo subido')).toBeInTheDocument();
    expect(writes(fetchMock)).toEqual([renewal, [`POST /api${FILES}`, 'JPEG_20261130.jpg']]);
  });

  it('shows the generic error and uploads nothing when renewing fails', async () => {
    const { user, fetchMock } = setup({ [`PATCH ${DOCUMENT}`]: problem(500), [`POST ${FILES}`]: uploaded });

    await user.type(dateInput(), '2027-12-31');
    await user.upload(fileInput(), [pdfFile('a.pdf')]);
    await user.click(save());

    expect(await screen.findByRole('alert')).toHaveTextContent(i18n.t('common.error'));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('a.pdf')).toBeInTheDocument();
    expect(writes(fetchMock)).toEqual([renewal]);
  });

  it('keeps the renewal and points to the files when an upload fails', async () => {
    const responses = [problem(415), uploaded];
    const { user, fetchMock } = setup({
      [`PATCH ${DOCUMENT}`]: renewed,
      [`POST ${FILES}`]: () => responses.shift() ?? uploaded,
    });

    await user.type(dateInput(), '2027-12-31');
    await user.upload(fileInput(), [pdfFile('a.pdf'), pdfFile('b.pdf')]);
    await user.click(save());

    expect(
      await screen.findByText('«a.pdf» no es un tipo admitido: solo PDF, JPG, PNG o WebP.'),
    ).toBeInTheDocument();
    expect(await screen.findByText(i18n.t('documents.attachments.retryHint'))).toBeInTheDocument();
    expect(screen.getByText('Documento renovado')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(writes(fetchMock)).toEqual([
      renewal,
      [`POST /api${FILES}`, 'a.pdf'],
      [`POST /api${FILES}`, 'b.pdf'],
    ]);
  });

  it('disables save and ignores closing while uploading', async () => {
    let releaseRenewal: (response: MockResponse) => void = () => {};
    let releaseUpload: (response: MockResponse) => void = () => {};
    const { user } = setup({
      [`PATCH ${DOCUMENT}`]: () => new Promise((resolve) => (releaseRenewal = resolve)),
      [`POST ${FILES}`]: () => new Promise((resolve) => (releaseUpload = resolve)),
    });

    await user.type(dateInput(), '2027-12-31');
    await user.upload(fileInput(), [pdfFile('a.pdf')]);
    await user.click(save());

    // While saving…
    await waitFor(() => expect(save()).toBeDisabled());
    await user.keyboard('{Escape}');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    releaseRenewal(renewed);

    // …and while uploading.
    expect(await screen.findByRole('button', { name: 'Subiendo archivos…' })).toBeDisabled();
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    releaseUpload(uploaded);

    expect(await screen.findByText('1 archivo subido')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('shows an empty optional cost', async () => {
    setup();

    expect(costInput()).toHaveValue('');
    expect(costInput()).toHaveAttribute('inputmode', 'decimal');
    expect(screen.queryByLabelText('Categoría')).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: 'Gasto recurrente' })).not.toBeInTheDocument();
  });

  it('shows the expense fields with the proposed category and title only with a cost', async () => {
    const { user } = setup();

    await user.type(costInput(), '98,50');

    // A registration proposes taxes.
    expect(screen.getByLabelText('Categoría')).toHaveValue('tax');
    expect(screen.getByLabelText('Título')).toHaveValue('Póliza');
    expect(screen.getByRole('checkbox', { name: 'Gasto recurrente' })).not.toBeChecked();
    expect(screen.queryByLabelText('Repetir cada (meses)')).not.toBeInTheDocument();
    expect(screen.getByText(i18n.t('documents.renewal.expenseHint'))).toBeInTheDocument();

    await user.click(screen.getByRole('checkbox', { name: 'Gasto recurrente' }));
    expect(screen.getByLabelText('Repetir cada (meses)')).toHaveValue('12');
    // Without an end date in the renewal.
    expect(screen.queryByLabelText('Hasta (opcional)')).not.toBeInTheDocument();

    await user.clear(costInput());
    expect(screen.queryByLabelText('Categoría')).not.toBeInTheDocument();
    expect(screen.queryByText(i18n.t('documents.renewal.expenseHint'))).not.toBeInTheDocument();
  });

  it("renews and then creates the expense with today's date", async () => {
    const { user, fetchMock } = setup({ [`PATCH ${DOCUMENT}`]: renewed, [`POST ${EXPENSES}`]: created });

    await user.type(dateInput(), '2027-12-31');
    await user.type(costInput(), '98,50');
    await user.selectOptions(screen.getByLabelText('Categoría'), 'insurance');
    await user.clear(screen.getByLabelText('Título'));
    await user.type(screen.getByLabelText('Título'), 'Seguro 2027');
    await user.click(save());

    expect(await screen.findByText('Documento renovado y gasto añadido')).toBeInTheDocument();
    expect(screen.queryByText('Documento renovado')).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(writes(fetchMock)).toEqual([
      renewal,
      [`POST /api${EXPENSES}`, { date: todayIso(), category: 'insurance', title: 'Seguro 2027', cost: 98.5 }],
    ]);
  });

  it('creates a recurring expense when ticked', async () => {
    const { user, fetchMock } = setup({ [`PATCH ${DOCUMENT}`]: renewed, [`POST ${EXPENSES}`]: created });

    await user.type(dateInput(), '2027-12-31');
    await user.type(costInput(), '98,50');
    await user.clear(screen.getByLabelText('Título'));
    await user.click(screen.getByRole('checkbox', { name: 'Gasto recurrente' }));
    await user.click(save());

    expect(await screen.findByText('Documento renovado y gasto añadido')).toBeInTheDocument();
    expect(writes(fetchMock)).toEqual([
      renewal,
      [
        `POST /api${EXPENSES}`,
        { date: todayIso(), category: 'tax', title: null, cost: 98.5, recurrenceMonths: 12 },
      ],
    ]);
  });

  it('rejects an invalid cost without calling the API', async () => {
    const { user, fetchMock } = setup({ [`PATCH ${DOCUMENT}`]: renewed, [`POST ${EXPENSES}`]: created });

    await user.type(dateInput(), '2027-12-31');
    await user.type(costInput(), '0');
    await user.clear(screen.getByLabelText('Título'));
    await user.type(screen.getByLabelText('Título'), 'x'.repeat(121));
    await user.click(screen.getByRole('checkbox', { name: 'Gasto recurrente' }));
    await user.clear(screen.getByLabelText('Repetir cada (meses)'));
    await user.type(screen.getByLabelText('Repetir cada (meses)'), '121');
    await user.click(save());

    expect((await screen.findAllByRole('alert')).map((alert) => alert.textContent)).toEqual([
      i18n.t('validation.invalid'),
      'No puede superar los 120 caracteres.',
      i18n.t('validation.max', { max: 120 }),
    ]);
    expect(costInput()).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Título')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Repetir cada (meses)')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(writes(fetchMock)).toEqual([]);
  });

  it('creates no expense when renewing fails', async () => {
    const { user, fetchMock } = setup({
      [`PATCH ${DOCUMENT}`]: problem(500),
      [`POST ${EXPENSES}`]: created,
      [`POST ${FILES}`]: uploaded,
    });

    await user.type(dateInput(), '2027-12-31');
    await user.type(costInput(), '98,50');
    await user.upload(fileInput(), [pdfFile('a.pdf')]);
    await user.click(save());

    expect(await screen.findByRole('alert')).toHaveTextContent(i18n.t('common.error'));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(writes(fetchMock)).toEqual([renewal]);
  });

  it('keeps the renewal and points to Expenses when the expense fails', async () => {
    const { user, fetchMock } = setup({
      [`PATCH ${DOCUMENT}`]: renewed,
      [`POST ${EXPENSES}`]: problem(500),
      [`POST ${FILES}`]: uploaded,
    });

    await user.type(dateInput(), '2027-12-31');
    await user.type(costInput(), '98,50');
    await user.upload(fileInput(), [pdfFile('a.pdf')]);
    await user.click(save());

    expect(
      await screen.findByText(
        'Documento renovado, pero no se pudo añadir el gasto. Añádelo desde Otros gastos.',
      ),
    ).toBeInTheDocument();
    expect(await screen.findByText('1 archivo subido')).toBeInTheDocument();
    expect(screen.queryByText('Documento renovado y gasto añadido')).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(writes(fetchMock)).toEqual([
      renewal,
      [`POST /api${EXPENSES}`, { date: todayIso(), category: 'tax', title: 'Póliza', cost: 98.5 }],
      [`POST /api${FILES}`, 'a.pdf'],
    ]);
  });

  it('refreshes the vehicle after creating the expense', async () => {
    const { user, fetchMock } = setup(
      { [`PATCH ${DOCUMENT}`]: renewed, [`POST ${EXPENSES}`]: created, [`GET ${EXPENSES}`]: { body: [] } },
      { withExpenses: true },
    );
    const listed = () =>
      fetchMock.mock.calls.filter(
        ([url, init]) => String(url) === `/api${EXPENSES}` && (init?.method ?? 'GET') === 'GET',
      );
    await waitFor(() => expect(listed()).toHaveLength(1));

    await user.type(dateInput(), '2027-12-31');
    await user.type(costInput(), '98,50');
    await user.click(save());

    expect(await screen.findByText('Documento renovado y gasto añadido')).toBeInTheDocument();
    await waitFor(() => expect(listed()).toHaveLength(2));
  });
});
