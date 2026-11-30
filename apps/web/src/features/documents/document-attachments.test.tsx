import type { Attachment } from '@ikrive/shared';
import { screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { Toaster, toast } from 'sonner';
import { afterEach, beforeEach, describe, expect, it, type Mock } from 'vitest';
import { queryKeys } from '@/lib/query-keys';
import {
  type MockResponse,
  type MockRoutes,
  mockApi,
  mockMediaQuery,
  renderWithProviders,
} from '@/test/render';
import { DocumentAttachmentsDialog } from './document-attachments';

const BASE = '/vehicles/v1/documents/d1/attachments';

const attachment = (overrides: Partial<Attachment>): Attachment => ({
  id: 'a1',
  originalName: 'poliza.jpg',
  mimeType: 'image/jpeg',
  size: 1000,
  sha256: 'a'.repeat(64),
  url: `/api${BASE}/a1`,
  thumbnailUrl: `/api${BASE}/a1/thumbnail`,
  createdAt: '2026-01-01T00:00:00.000Z',
  ...overrides,
});
const BASE_D2 = '/vehicles/v1/documents/d2/attachments';

// Spelled out rather than taken from `queryKeys`: these tests pin the keys themselves.
const DOCUMENTS_KEY = ['vehicles', 'detail', 'v1', 'documents'];
const D1_KEY = [...DOCUMENTS_KEY, 'd1', 'attachments'];
const D2_KEY = [...DOCUMENTS_KEY, 'd2', 'attachments'];

const image = attachment({});
const pdf = attachment({
  id: 'a2',
  originalName: 'poliza.pdf',
  mimeType: 'application/pdf',
  url: `/api${BASE}/a2`,
  thumbnailUrl: null,
});

const problem = (status: number): MockResponse => ({
  status,
  body: { type: 'about:blank', title: 'Error', status },
});

/** Owns the `open` state like the section does. */
function Harness() {
  const [open, setOpen] = useState(true);
  return (
    <>
      <Toaster />
      <DocumentAttachmentsDialog
        vehicleId="v1"
        document={{ id: 'd1', title: 'Póliza' }}
        open={open}
        onOpenChange={setOpen}
      />
    </>
  );
}

function setup(routes: MockRoutes) {
  const fetchMock = mockApi({ 'GET /config': { body: { maxUploadMb: 1 } }, ...routes });
  return { fetchMock, ...renderWithProviders(<Harness />) };
}

const calls = (fetchMock: Mock<typeof fetch>, method: string, path: string) =>
  fetchMock.mock.calls.filter(
    ([url, init]) => String(url) === `/api${path}` && (init?.method ?? 'GET') === method,
  );

/** Names of the uploaded files, in order (multipart bodies, one `file` each). */
const uploadedNames = (fetchMock: Mock<typeof fetch>) =>
  calls(fetchMock, 'POST', BASE).map(([, init]) => {
    const body = init?.body;
    if (!(body instanceof FormData)) throw new Error('Expected a multipart body');
    return (body.get('file') as File).name;
  });

const pdfFile = (name: string, size = 10) =>
  new File([new Uint8Array(size)], name, { type: 'application/pdf' });
const fileInput = () => screen.getByLabelText('Elegir archivos');
const helpText = 'PDF, JPG, PNG o WebP · máx. 1 MB';
const emptyText = 'Este documento todavía no tiene archivos.';

describe('DocumentAttachmentsDialog', () => {
  // A desktop by default (`useCanCapture`).
  beforeEach(() => {
    mockMediaQuery(false);
  });

  // Sonner keeps toasts in a module-level store and replays the active ones to every new Toaster.
  afterEach(() => {
    toast.dismiss();
  });

  it('shows the loading, empty and error states', async () => {
    let release: (response: MockResponse) => void = () => {};
    const held: MockRoutes = { [`GET ${BASE}`]: () => new Promise((resolve) => (release = resolve)) };
    const { unmount } = setup(held);

    expect(screen.getByRole('dialog', { name: 'Archivos' })).toHaveAccessibleDescription('Póliza');
    expect(await screen.findByText('Cargando…')).toBeInTheDocument();
    release({ body: [] });
    expect(await screen.findByText(emptyText)).toBeInTheDocument();
    expect(screen.queryByText('Cargando…')).not.toBeInTheDocument();
    unmount();

    setup({ [`GET ${BASE}`]: problem(500) });
    expect(await screen.findByRole('alert')).toHaveTextContent('Algo ha ido mal');
    expect(screen.queryByText(emptyText)).not.toBeInTheDocument();
  });

  it('lists, opens and downloads the files', async () => {
    const { user } = setup({ [`GET ${BASE}`]: { body: [image, pdf] } });

    expect(await screen.findByRole('img', { name: 'poliza.jpg' })).toHaveAttribute(
      'src',
      `/api${BASE}/a1/thumbnail`,
    );
    expect(screen.getByRole('link', { name: 'Abrir «poliza.pdf» en una pestaña nueva' })).toHaveAttribute(
      'href',
      `/api${BASE}/a2?inline=1`,
    );
    for (const { originalName, url } of [image, pdf]) {
      const download = screen.getByRole('link', { name: `Descargar «${originalName}»` });
      expect(download).toHaveAttribute('href', url);
      expect(download).toHaveAttribute('download');
    }

    await user.click(screen.getByRole('button', { name: 'Ver «poliza.jpg»' }));
    const viewer = await screen.findByRole('dialog', { name: 'poliza.jpg' });
    expect(within(viewer).getByRole('img', { name: 'poliza.jpg' })).toHaveAttribute(
      'src',
      `/api${BASE}/a1?inline=1`,
    );
  });

  it('uploads several files one by one and refreshes the list', async () => {
    let list: Attachment[] = [];
    let inFlight = 0;
    let most = 0;
    const { user, fetchMock, queryClient } = setup({
      [`GET ${BASE}`]: () => ({ body: list }),
      [`POST ${BASE}`]: async () => {
        inFlight += 1;
        most = Math.max(most, inFlight);
        await Promise.resolve();
        inFlight -= 1;
        const added = attachment({
          id: `n${list.length}`,
          originalName: `subido-${list.length}.pdf`,
          thumbnailUrl: null,
        });
        list = [...list, added];
        return { status: 201, body: added };
      },
    });
    // Only the files of the document are refreshed, not the documents themselves.
    queryClient.setQueryData(queryKeys.vehicles.documents('v1'), []);

    await screen.findByText(helpText);
    await user.upload(fileInput(), [pdfFile('a.pdf'), pdfFile('b.pdf')]);

    expect(await screen.findByText('2 archivos subidos')).toBeInTheDocument();
    expect(uploadedNames(fetchMock)).toEqual(['a.pdf', 'b.pdf']);
    expect(most).toBe(1);
    expect(await screen.findByText('subido-1.pdf')).toBeInTheDocument();
    expect(screen.getByText('subido-0.pdf')).toBeInTheDocument();
    expect(queryClient.getQueryState(queryKeys.vehicles.documents('v1'))?.isInvalidated).toBe(false);
  });

  it('uploads a camera photo', async () => {
    mockMediaQuery(true);
    const { user, fetchMock } = setup({
      [`GET ${BASE}`]: { body: [] },
      [`POST ${BASE}`]: { status: 201, body: image },
    });

    await screen.findByText(helpText);
    expect(screen.getByRole('button', { name: 'Hacer foto' })).toBeEnabled();
    await user.upload(
      screen.getByLabelText('Hacer una foto con la cámara'),
      new File([new Uint8Array(10)], 'JPEG_20261130.jpg', { type: 'image/jpeg' }),
    );

    expect(await screen.findByText('1 archivo subido')).toBeInTheDocument();
    expect(uploadedNames(fetchMock)).toEqual(['JPEG_20261130.jpg']);
  });

  it('reports files over the limit or of another type', async () => {
    const responses = [problem(413), problem(415)];
    const { user, fetchMock } = setup({
      [`GET ${BASE}`]: { body: [] },
      [`POST ${BASE}`]: () => responses.shift() ?? problem(500),
    });

    await screen.findByText(helpText);
    await user.upload(fileInput(), [
      pdfFile('grande.pdf', 1024 * 1024 + 1),
      pdfFile('a.pdf'),
      pdfFile('b.pdf'),
    ]);

    expect(await screen.findByText('«grande.pdf» supera el tamaño máximo de 1 MB.')).toBeInTheDocument();
    expect(await screen.findByText('«a.pdf» supera el tamaño máximo de 1 MB.')).toBeInTheDocument();
    expect(
      await screen.findByText('«b.pdf» no es un tipo admitido: solo PDF, JPG, PNG o WebP.'),
    ).toBeInTheDocument();
    // The file over the limit is never sent.
    expect(uploadedNames(fetchMock)).toEqual(['a.pdf', 'b.pdf']);
    expect(screen.queryByText(/archivos? subido/)).not.toBeInTheDocument();
  });

  it('deletes a file only after confirming and refreshes the list', async () => {
    let list = [image, pdf];
    const { user, fetchMock } = setup({
      [`GET ${BASE}`]: () => ({ body: list }),
      [`DELETE ${BASE}/a2`]: () => {
        list = [image];
        return { status: 204 };
      },
    });

    await user.click(await screen.findByRole('button', { name: 'Eliminar «poliza.pdf»' }));
    const confirm = screen.getByRole('alertdialog', { name: '¿Eliminar «poliza.pdf»?' });
    await user.click(within(confirm).getByRole('button', { name: 'Cancelar' }));
    expect(calls(fetchMock, 'DELETE', `${BASE}/a2`)).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: 'Eliminar «poliza.pdf»' }));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Eliminar' }));

    expect(await screen.findByText('Archivo eliminado')).toBeInTheDocument();
    expect(calls(fetchMock, 'DELETE', `${BASE}/a2`)).toHaveLength(1);
    await waitFor(() => expect(screen.queryByText('poliza.pdf')).not.toBeInTheDocument());
    expect(screen.getByText('poliza.jpg')).toBeInTheDocument();
    expect(calls(fetchMock, 'GET', BASE)).toHaveLength(2);
  });

  describe('cache keys', () => {
    const ofD2 = attachment({
      id: 'b1',
      originalName: 'itv.pdf',
      url: `/api${BASE_D2}/b1`,
      thumbnailUrl: null,
    });

    /** Files of both documents of the vehicle, one dialog at a time like in the section. */
    function TwoDocuments() {
      const [openId, setOpenId] = useState<string | null>(null);
      return (
        <>
          <Toaster />
          {['d1', 'd2'].map((id) => (
            <div key={id}>
              <button type="button" onClick={() => setOpenId(id)}>
                {`Open ${id}`}
              </button>
              <DocumentAttachmentsDialog
                vehicleId="v1"
                document={{ id, title: id }}
                open={openId === id}
                onOpenChange={(open) => setOpenId(open ? id : null)}
              />
            </div>
          ))}
        </>
      );
    }

    /** Loads the files of `d2`, opens those of `d1` and records every key invalidated from then on. */
    async function openD1AfterD2(routes: MockRoutes) {
      const fetchMock = mockApi({
        'GET /config': { body: { maxUploadMb: 1 } },
        [`GET ${BASE_D2}`]: { body: [ofD2] },
        ...routes,
      });
      const { user, queryClient } = renderWithProviders(<TwoDocuments />);
      await user.click(screen.getByRole('button', { name: 'Open d2' }));
      expect(await screen.findByText('itv.pdf')).toBeInTheDocument();
      await screen.findByText(helpText);
      await user.keyboard('{Escape}');
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

      const invalidated: unknown[] = [];
      queryClient.getQueryCache().subscribe((event) => {
        if (event.type === 'updated' && event.action.type === 'invalidate') {
          invalidated.push(event.query.queryKey);
        }
      });
      await user.click(screen.getByRole('button', { name: 'Open d1' }));
      expect(await screen.findByRole('dialog', { name: 'Archivos' })).toHaveAccessibleDescription('d1');
      return { user, fetchMock, queryClient, invalidated };
    }

    it('invalidates only the files of its document after uploading', async () => {
      let list: Attachment[] = [];
      const { user, fetchMock, queryClient, invalidated } = await openD1AfterD2({
        [`GET ${BASE}`]: () => ({ body: list }),
        [`POST ${BASE}`]: () => {
          list = [pdf];
          return { status: 201, body: pdf };
        },
      });
      await screen.findByText(emptyText);

      await user.upload(fileInput(), pdfFile('poliza.pdf'));

      expect(await screen.findByText('poliza.pdf')).toBeInTheDocument();
      expect(invalidated).toEqual([D1_KEY]);
      expect(queryClient.getQueryData(D1_KEY)).toEqual([pdf]);
      expect(queryClient.getQueryData(D2_KEY)).toEqual([ofD2]);
      expect(queryClient.getQueryState(D2_KEY)?.isInvalidated).toBe(false);
      expect(calls(fetchMock, 'GET', BASE_D2)).toHaveLength(1);
      expect(queryKeys.vehicles.documentAttachments('v1', 'd1')).toEqual(D1_KEY);
    });

    it('invalidates only the files of its document after deleting', async () => {
      let list = [image, pdf];
      const { user, fetchMock, queryClient, invalidated } = await openD1AfterD2({
        [`GET ${BASE}`]: () => ({ body: list }),
        [`DELETE ${BASE}/a2`]: () => {
          list = [image];
          return { status: 204 };
        },
      });

      await user.click(await screen.findByRole('button', { name: 'Eliminar «poliza.pdf»' }));
      await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Eliminar' }));

      await waitFor(() => expect(screen.queryByText('poliza.pdf')).not.toBeInTheDocument());
      expect(invalidated).toEqual([D1_KEY]);
      expect(queryClient.getQueryData(D1_KEY)).toEqual([image]);
      expect(queryClient.getQueryData(D2_KEY)).toEqual([ofD2]);
      expect(queryClient.getQueryState(D2_KEY)?.isInvalidated).toBe(false);
      expect(calls(fetchMock, 'GET', BASE_D2)).toHaveLength(1);
    });

    it('never shows the files of another document, not even while loading', async () => {
      let release: (response: MockResponse) => void = () => {};
      await openD1AfterD2({ [`GET ${BASE}`]: () => new Promise((resolve) => (release = resolve)) });

      expect(screen.getByText('Cargando…')).toBeInTheDocument();
      expect(screen.queryByText('itv.pdf')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Eliminar «itv.pdf»' })).not.toBeInTheDocument();

      release({ body: [image] });
      expect(await screen.findByText('poliza.jpg')).toBeInTheDocument();
      expect(screen.queryByText('itv.pdf')).not.toBeInTheDocument();
    });

    it('keeps the files under the documents of the vehicle', async () => {
      const { fetchMock, queryClient, invalidated } = await openD1AfterD2({
        [`GET ${BASE}`]: { body: [image] },
      });
      await screen.findByText('poliza.jpg');
      expect(queryKeys.vehicles.documents('v1')).toEqual(DOCUMENTS_KEY);

      await queryClient.invalidateQueries({ queryKey: queryKeys.vehicles.documents('v1') });

      // Both lists, and the open one is requested again.
      expect(invalidated).toHaveLength(2);
      expect(invalidated).toEqual(expect.arrayContaining([D1_KEY, D2_KEY]));
      expect(calls(fetchMock, 'GET', BASE)).toHaveLength(2);
    });
  });
});
