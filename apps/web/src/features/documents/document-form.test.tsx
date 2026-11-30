import type { VehicleDocument } from '@ikrive/shared';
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
import { DocumentFormDialog } from './document-form';

const document: VehicleDocument = {
  id: 'd1',
  vehicleId: 'v1',
  type: 'inspection',
  title: 'ITV',
  expiryDate: '2026-12-31',
  warnDays: 15,
  notes: 'Estación de Getafe',
  status: 'valid',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const DOCUMENTS = '/vehicles/v1/documents';
const FILES = `${DOCUMENTS}/d9/attachments`;
const created: VehicleDocument = { ...document, id: 'd9' };

const problem = (status: number): MockResponse => ({
  status,
  body: { type: 'about:blank', title: 'Error', status },
});

/** Owns the `open` state like the section does, so closing the dialog is observable. */
function Harness({ document }: { document?: VehicleDocument }) {
  const [open, setOpen] = useState(true);
  return (
    <>
      <Toaster />
      <DocumentFormDialog vehicleId="v1" document={document} open={open} onOpenChange={setOpen} />
    </>
  );
}

function setup(routes: MockRoutes = {}, options: { document?: VehicleDocument } = {}) {
  const fetchMock = mockApi({ 'GET /config': { body: { maxUploadMb: 1 } }, ...routes });
  return { fetchMock, ...renderWithProviders(<Harness document={options.document} />) };
}

const callsTo = (fetchMock: Mock<typeof fetch>, method: string, path: string) =>
  fetchMock.mock.calls.filter(([url, init]) => String(url) === `/api${path}` && init?.method === method);

/** Requests sent with `method` to `path` (relative to `/api`), with their parsed JSON body. */
const requests = (fetchMock: Mock<typeof fetch>, method: string, path: string) =>
  callsTo(fetchMock, method, path).map(([, init]) =>
    init?.body ? JSON.parse(String(init.body)) : undefined,
  );

/** Names of the files sent to the new document, in order (multipart bodies, one `file` each). */
const uploadedNames = (fetchMock: Mock<typeof fetch>) =>
  callsTo(fetchMock, 'POST', FILES).map(([, init]) => {
    const body = init?.body;
    if (!(body instanceof FormData)) throw new Error('Expected a multipart body');
    return (body.get('file') as File).name;
  });

/** Every write sent, in order. */
const writes = (fetchMock: Mock<typeof fetch>) =>
  fetchMock.mock.calls
    .filter(([, init]) => init?.method !== undefined && init.method !== 'GET')
    .map(([url, init]) => `${init?.method} ${String(url)}`);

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

const pdfFile = (name: string, size = 10) =>
  new File([new Uint8Array(size)], name, { type: 'application/pdf' });

const field = {
  type: () => screen.getByLabelText('Tipo'),
  title: () => screen.getByLabelText('Título'),
  expiryDate: () => screen.getByLabelText('Fecha de vencimiento'),
  warnDays: () => screen.getByLabelText('Avisar con (días de antelación)'),
  notes: () => screen.getByLabelText('Notas'),
};
const fileInput = () => screen.getByLabelText('Elegir archivos');
const save = () => screen.getByRole('button', { name: 'Guardar' });
const helpText = 'PDF, JPG, PNG o WebP · máx. 1 MB';

describe('DocumentFormDialog', () => {
  // A desktop by default (`useCanCapture`): no camera button next to the files.
  beforeEach(() => {
    mockMediaQuery(false);
  });

  // Sonner keeps toasts in a module-level store and replays the active ones to every new Toaster.
  afterEach(() => {
    toast.dismiss();
  });

  it('opens with insurance, 30 days and empty fields', () => {
    setup();

    expect(screen.getByRole('heading', { name: 'Añadir documento' })).toBeInTheDocument();
    expect(field.type()).toHaveValue('insurance');
    expect(field.title()).toHaveValue('');
    expect(field.expiryDate()).toHaveValue('');
    expect(field.expiryDate()).not.toHaveAttribute('max');
    expect(field.warnDays()).toHaveValue('30');
    expect(field.notes()).toHaveValue('');
    expect(screen.queryByRole('button', { name: /^Quitar/ })).not.toBeInTheDocument();
  });

  it('creates a document without expiry date', async () => {
    const { user, fetchMock } = setup({ [`POST ${DOCUMENTS}`]: { status: 201, body: created } });

    await user.selectOptions(field.type(), 'registration');
    await user.type(field.title(), '  Permiso ');
    await user.click(save());

    expect(await screen.findByText('Documento añadido')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(requests(fetchMock, 'POST', DOCUMENTS)).toEqual([
      { type: 'registration', title: 'Permiso', expiryDate: null, warnDays: 30, notes: null },
    ]);
    expect(callsTo(fetchMock, 'POST', FILES)).toHaveLength(0);
  });

  it('shows field errors without calling the API', async () => {
    const { user, fetchMock } = setup({ [`POST ${DOCUMENTS}`]: { status: 201, body: created } });

    await user.clear(field.warnDays());
    await user.type(field.warnDays(), '1,5');
    await user.click(field.notes());
    await user.paste('x'.repeat(2001));
    await user.click(save());

    expect((await screen.findAllByRole('alert')).map((alert) => alert.textContent)).toEqual([
      'Este campo es obligatorio.',
      'Introduce un número válido.',
      i18n.t('validation.maxLength', { count: 2000 }),
    ]);
    expect(field.title()).toHaveAttribute('aria-invalid', 'true');
    expect(field.warnDays()).toHaveAttribute('aria-invalid', 'true');
    expect(field.notes()).toHaveAttribute('aria-invalid', 'true');
    expect(field.expiryDate()).toHaveAttribute('aria-invalid', 'false');
    expect(field.title()).toHaveAccessibleDescription('Este campo es obligatorio.');

    await user.click(field.title());
    await user.paste('x'.repeat(121));
    await user.clear(field.warnDays());
    await user.type(field.warnDays(), '366');
    await user.click(save());

    expect(await screen.findByText('No puede superar los 120 caracteres.')).toHaveAttribute('role', 'alert');
    expect(field.title()).toHaveAttribute('aria-invalid', 'true');
    expect(field.warnDays()).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(writes(fetchMock)).toEqual([]);
  });

  it('prefills the form and sends every field with PATCH when editing', async () => {
    const { user, fetchMock } = setup({ [`PATCH ${DOCUMENTS}/d1`]: { body: document } }, { document });

    expect(screen.getByRole('heading', { name: 'Editar documento' })).toBeInTheDocument();
    expect(field.type()).toHaveValue('inspection');
    expect(field.title()).toHaveValue('ITV');
    expect(field.expiryDate()).toHaveValue('2026-12-31');
    expect(field.warnDays()).toHaveValue('15');
    expect(field.notes()).toHaveValue('Estación de Getafe');
    // Files are managed from the row.
    expect(screen.queryByLabelText('Elegir archivos')).not.toBeInTheDocument();

    await user.clear(field.expiryDate());
    await user.clear(field.notes());
    await user.click(save());

    expect(await screen.findByText('Documento actualizado')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(requests(fetchMock, 'PATCH', `${DOCUMENTS}/d1`)).toEqual([
      { type: 'inspection', title: 'ITV', expiryDate: null, warnDays: 15, notes: null },
    ]);
  });

  it('shows the generic error and uploads nothing when saving fails', async () => {
    const { user, fetchMock, unmount } = setup({
      [`POST ${DOCUMENTS}`]: problem(500),
      [`POST ${FILES}`]: uploaded,
    });

    await user.type(field.title(), 'ITV');
    await user.upload(fileInput(), [pdfFile('a.pdf')]);
    await user.click(save());

    expect(await screen.findByRole('alert')).toHaveTextContent(i18n.t('common.error'));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('a.pdf')).toBeInTheDocument();
    expect(writes(fetchMock)).toEqual([`POST /api${DOCUMENTS}`]);
    unmount();

    const editing = setup({ [`PATCH ${DOCUMENTS}/d1`]: problem(500) }, { document });
    await editing.user.click(save());
    expect(await screen.findByRole('alert')).toHaveTextContent(i18n.t('common.error'));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.queryByText('Documento actualizado')).not.toBeInTheDocument();
  });

  describe('files when creating', () => {
    it('lets the user choose and remove files before saving', async () => {
      const { user, fetchMock } = setup({
        [`POST ${DOCUMENTS}`]: { status: 201, body: created },
        [`POST ${FILES}`]: uploaded,
      });

      expect(fileInput()).toHaveAttribute('multiple');
      expect(screen.getByRole('button', { name: 'Añadir archivos' })).toBeEnabled();
      await user.type(field.title(), 'ITV');
      await user.upload(fileInput(), [pdfFile('a.pdf'), pdfFile('b.pdf')]);
      expect(screen.getByText('a.pdf')).toBeInTheDocument();
      expect(screen.getByText('b.pdf')).toBeInTheDocument();
      expect(writes(fetchMock)).toEqual([]);

      await user.click(screen.getByRole('button', { name: 'Quitar «a.pdf»' }));
      expect(screen.queryByText('a.pdf')).not.toBeInTheDocument();
      await user.click(save());

      expect(await screen.findByText('1 archivo subido')).toBeInTheDocument();
      expect(uploadedNames(fetchMock)).toEqual(['b.pdf']);
    });

    it('uploads the chosen files after creating the document', async () => {
      const { user, fetchMock } = setup({
        [`POST ${DOCUMENTS}`]: { status: 201, body: created },
        [`POST ${FILES}`]: uploaded,
      });

      await user.type(field.title(), 'ITV');
      await user.upload(fileInput(), [pdfFile('a.pdf'), pdfFile('b.pdf')]);
      await user.click(save());

      expect(await screen.findByText('Documento añadido')).toBeInTheDocument();
      expect(await screen.findByText('2 archivos subidos')).toBeInTheDocument();
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(writes(fetchMock)).toEqual([`POST /api${DOCUMENTS}`, `POST /api${FILES}`, `POST /api${FILES}`]);
      expect(uploadedNames(fetchMock)).toEqual(['a.pdf', 'b.pdf']);
    });

    it('adds a camera photo as a pending file', async () => {
      mockMediaQuery(true);
      const { user, fetchMock } = setup({
        [`POST ${DOCUMENTS}`]: { status: 201, body: created },
        [`POST ${FILES}`]: uploaded,
      });

      expect(screen.getByRole('button', { name: 'Hacer foto' })).toBeEnabled();
      await user.type(field.title(), 'ITV');
      const photo = new File([new Uint8Array(10)], 'JPEG_20261130.jpg', { type: 'image/jpeg' });
      await user.upload(screen.getByLabelText('Hacer una foto con la cámara'), photo);
      expect(screen.getByRole('button', { name: 'Quitar «JPEG_20261130.jpg»' })).toBeInTheDocument();
      expect(writes(fetchMock)).toEqual([]);
      await user.click(save());

      expect(await screen.findByText('1 archivo subido')).toBeInTheDocument();
      expect(uploadedNames(fetchMock)).toEqual(['JPEG_20261130.jpg']);
    });

    it('desktop: hides take photo', () => {
      setup();
      expect(screen.queryByRole('button', { name: 'Hacer foto' })).not.toBeInTheDocument();
    });

    it('rejects files over the limit when choosing them', async () => {
      const { user, fetchMock } = setup({ [`POST ${DOCUMENTS}`]: { status: 201, body: created } });

      await screen.findByText(helpText);
      await user.type(field.title(), 'ITV');
      await user.upload(fileInput(), [pdfFile('grande.pdf', 1024 * 1024 + 1)]);

      expect(await screen.findByText('«grande.pdf» supera el tamaño máximo de 1 MB.')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Quitar «grande.pdf»' })).not.toBeInTheDocument();
      await user.click(save());

      expect(await screen.findByText('Documento añadido')).toBeInTheDocument();
      expect(writes(fetchMock)).toEqual([`POST /api${DOCUMENTS}`]);
    });

    it('keeps the document and points to its files when an upload fails', async () => {
      const responses = [problem(415), problem(413), uploaded];
      const { user, fetchMock } = setup({
        [`POST ${DOCUMENTS}`]: { status: 201, body: created },
        [`POST ${FILES}`]: () => responses.shift() ?? uploaded,
      });

      await user.type(field.title(), 'ITV');
      await user.upload(fileInput(), [pdfFile('a.pdf'), pdfFile('b.pdf'), pdfFile('c.pdf')]);
      await user.click(save());

      expect(
        await screen.findByText('«a.pdf» no es un tipo admitido: solo PDF, JPG, PNG o WebP.'),
      ).toBeInTheDocument();
      expect(screen.getByText('«b.pdf» supera el tamaño máximo de 1 MB.')).toBeInTheDocument();
      expect(await screen.findByText(i18n.t('documents.attachments.retryHint'))).toBeInTheDocument();
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(uploadedNames(fetchMock)).toEqual(['a.pdf', 'b.pdf', 'c.pdf']);
      expect(writes(fetchMock).filter((write) => write.startsWith('DELETE'))).toEqual([]);
    });

    it('disables save and ignores closing while uploading', async () => {
      let releaseCreate: (response: MockResponse) => void = () => {};
      let releaseUpload: (response: MockResponse) => void = () => {};
      const { user } = setup({
        [`POST ${DOCUMENTS}`]: () => new Promise((resolve) => (releaseCreate = resolve)),
        [`POST ${FILES}`]: () => new Promise((resolve) => (releaseUpload = resolve)),
      });

      await user.type(field.title(), 'ITV');
      await user.upload(fileInput(), [pdfFile('a.pdf')]);
      await user.click(save());

      // While saving…
      await waitFor(() => expect(save()).toBeDisabled());
      await user.keyboard('{Escape}');
      expect(screen.getByRole('dialog')).toBeInTheDocument();
      releaseCreate({ status: 201, body: created });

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
});
