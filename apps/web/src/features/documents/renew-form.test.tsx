import { DEFAULT_USER_SETTINGS } from '@ikrive/shared';
import { screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { Toaster, toast } from 'sonner';
import { afterEach, beforeEach, describe, expect, it, type Mock } from 'vitest';
import i18n from '@/i18n';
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

/** Owns the `open` state like the section does, so closing the dialog is observable. */
function Harness() {
  const [open, setOpen] = useState(true);
  return (
    <>
      <Toaster />
      <RenewDocumentDialog
        vehicleId="v1"
        document={{ id: 'd1', title: 'Póliza', expiryDate: '2026-12-31' }}
        open={open}
        onOpenChange={setOpen}
      />
    </>
  );
}

function setup(routes: MockRoutes = {}) {
  const fetchMock = mockApi({
    'GET /settings': { body: DEFAULT_USER_SETTINGS },
    'GET /config': { body: { maxUploadMb: 1 } },
    ...routes,
  });
  return { fetchMock, ...renderWithProviders(<Harness />) };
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
});
