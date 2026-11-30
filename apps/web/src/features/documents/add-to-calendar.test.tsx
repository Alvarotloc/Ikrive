import { documentCalendarEvent, type VehicleDocument } from '@ikrive/shared';
import { screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setLocalMode } from '@/lib/app-mode';
import { mockApi, mockObjectUrls, renderWithProviders, setServerMode } from '@/test/render';
import { AddDocumentToCalendar } from './add-to-calendar';

/** The phone calendar: only `features/calendar/actions.ts` loads it, and only in the native app. */
const nativeCalendar = vi.hoisted(() => ({ createDeviceEvent: vi.fn() }));
vi.mock('@/lib/native-calendar', () => nativeCalendar);

const document: VehicleDocument = {
  id: 'd1',
  vehicleId: 'v1',
  type: 'insurance',
  title: 'Póliza',
  expiryDate: '2026-12-31',
  warnDays: 30,
  notes: null,
  status: 'valid',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const DESCRIPTION = 'Último día de vigencia del documento';

/** Renders the menu and opens it. */
async function openMenu() {
  mockApi({});
  const rendered = renderWithProviders(
    <AddDocumentToCalendar
      document={document}
      vehicle={{ id: 'v1', name: null, make: 'Renault', model: 'Clio' }}
    />,
  );
  await rendered.user.click(screen.getByRole('button', { name: 'Añadir «Póliza» al calendario' }));
  const items = await screen.findAllByRole('menuitem');
  return { ...rendered, items, names: items.map((item) => item.textContent) };
}

/** Decoded query parameters of a link of the menu. */
const paramsOf = (name: string) =>
  Object.fromEntries(new URL(screen.getByRole('menuitem', { name }).getAttribute('href') ?? '').searchParams);

describe('AddDocumentToCalendar', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    nativeCalendar.createDeviceEvent.mockReset();
  });

  it('web: offers Google, Outlook and .ics on the expiry date', async () => {
    const { names } = await openMenu();

    expect(names).toEqual(['Google Calendar', 'Outlook', 'Descargar .ics']);
    const description = `${DESCRIPTION}\nFicha del vehículo: ${window.location.origin}/vehicles/v1`;
    expect(paramsOf('Google Calendar')).toEqual({
      action: 'TEMPLATE',
      text: 'Póliza · Renault Clio',
      details: description,
      dates: '20261231/20270101',
    });
    expect(paramsOf('Outlook')).toMatchObject({
      subject: 'Póliza · Renault Clio',
      body: description,
      startdt: '2026-12-31',
      enddt: '2027-01-01',
      allday: 'true',
    });
  });

  it('downloads an .ics with the document uid', async () => {
    const { createObjectURL } = mockObjectUrls();
    const downloads: HTMLAnchorElement[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push(this);
    });
    const { user } = await openMenu();

    await user.click(screen.getByRole('menuitem', { name: 'Descargar .ics' }));

    await waitFor(() => expect(downloads).toHaveLength(1));
    expect(downloads[0]?.download).toBe('poliza-renault-clio.ics');
    const text = await createObjectURL.mock.calls[0]?.[0].text();
    expect(text).toContain('UID:document-d1@ikrive');
    expect(text).toContain('DTSTART;VALUE=DATE:20261231');
    expect(text).toContain('DTEND;VALUE=DATE:20270101');
  });

  it('native: adds the event to the phone calendar', async () => {
    vi.stubEnv('MODE', 'native');
    setServerMode('https://ikrive.example.com', 'secret-token');
    nativeCalendar.createDeviceEvent.mockResolvedValue(undefined);
    const { user, names } = await openMenu();
    expect(names).toEqual(['Google Calendar', 'Outlook', 'Calendario del teléfono']);

    await user.click(screen.getByRole('menuitem', { name: 'Calendario del teléfono' }));

    await waitFor(() => expect(nativeCalendar.createDeviceEvent).toHaveBeenCalledTimes(1));
    expect(nativeCalendar.createDeviceEvent).toHaveBeenCalledWith(
      documentCalendarEvent({
        document,
        vehicle: { id: 'v1', name: 'Renault Clio' },
        baseUrl: 'https://ikrive.example.com',
        locale: 'es',
      }),
    );
  });

  it('server mode: links the event to the server', async () => {
    setServerMode('https://ikrive.example.com', 'secret-token');
    await openMenu();

    const { details } = paramsOf('Google Calendar');
    expect(details).toBe(`${DESCRIPTION}\nFicha del vehículo: https://ikrive.example.com/vehicles/v1`);
  });

  it('local mode: the event has no vehicle page link', async () => {
    vi.stubEnv('MODE', 'native');
    setLocalMode(true);
    nativeCalendar.createDeviceEvent.mockResolvedValue(undefined);
    const { user } = await openMenu();

    expect(paramsOf('Google Calendar').details).toBe(DESCRIPTION);
    expect(paramsOf('Outlook').body).toBe(DESCRIPTION);
    await user.click(screen.getByRole('menuitem', { name: 'Calendario del teléfono' }));

    await waitFor(() => expect(nativeCalendar.createDeviceEvent).toHaveBeenCalledTimes(1));
    expect(nativeCalendar.createDeviceEvent.mock.calls[0]?.[0]).toEqual({
      uid: 'document-d1@ikrive',
      date: '2026-12-31',
      title: 'Póliza · Renault Clio',
      description: DESCRIPTION,
    });
  });
});
