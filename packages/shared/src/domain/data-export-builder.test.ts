import { describe, expect, it } from 'vitest';
import { dataExportSchema } from '../schemas/data-export';
import {
  appriseConfigSchema,
  gotifyConfigSchema,
  ntfyConfigSchema,
  webhookConfigSchema,
} from '../schemas/notification-channels';
import { DEFAULT_USER_SETTINGS } from '../schemas/settings';
import { type BuildDataExportInput, buildDataExport, type DataExportInputRows } from './data-export-builder';

const at = (minute: number) => new Date(Date.UTC(2026, 0, 1, 10, minute));
const SHA = 'a'.repeat(64);

const vehicle = (id: string, photo: string | null) => ({
  id,
  ownerId: 'owner-1',
  name: null,
  make: 'Seat',
  model: id,
  version: null,
  year: 2020,
  plate: null,
  vin: null,
  type: 'car' as const,
  fuelType: 'gasoline' as const,
  purchaseDate: null,
  purchasePrice: null,
  purchaseOdometer: null,
  notes: null,
  photo,
  soldAt: null,
  archivedAt: null,
  createdAt: at(0),
  updatedAt: at(1),
});

const reading = (id: string, vehicleId: string, value: number) => ({
  id,
  vehicleId,
  date: '2026-01-01',
  value,
  source: 'manual' as const,
  createdAt: at(2),
});

const record = (id: string, vehicleId: string, odometerReadingId: string | null = null) => ({
  id,
  vehicleId,
  date: '2026-01-02',
  odometer: null,
  odometerReadingId,
  category: 'oil_change' as const,
  title: id,
  description: null,
  workshop: null,
  cost: 50,
  includeInReport: true,
  scheduleId: null,
  createdAt: at(3),
  updatedAt: at(3),
});

const attachment = (
  id: string,
  entityId: string,
  entityType: 'maintenance' | 'document' = 'maintenance',
) => ({
  id,
  ownerId: 'owner-1',
  entityType,
  entityId,
  originalName: `${id}.pdf`,
  mimeType: 'application/pdf' as const,
  size: 10,
  sha256: SHA,
  storageKey: `attachments/key-${id}.pdf`,
  createdAt: at(4),
});

const expense = (id: string, vehicleId: string) => ({
  id,
  vehicleId,
  date: '2026-01-04',
  category: 'tolls' as const,
  title: null,
  description: `peaje ${id}`,
  cost: 12.4,
  recurrenceMonths: null,
  recurrenceEndDate: null,
  recurrenceLastDate: null,
  createdAt: at(9),
  updatedAt: at(10),
});

const vehicleDocument = (id: string, vehicleId: string) => ({
  id,
  vehicleId,
  type: 'insurance' as const,
  title: `Póliza ${id}`,
  expiryDate: '2026-06-30',
  warnDays: 30,
  notes: null,
  createdAt: at(11),
  updatedAt: at(12),
});

function rows(): DataExportInputRows {
  return {
    vehicles: [vehicle('v1', 'photos/key-v1.webp'), vehicle('v2', null)],
    odometerReadings: [reading('r2', 'v1', 200), reading('r1', 'v1', 100), reading('r3', 'v2', 50)],
    maintenanceSchedules: [
      {
        id: 's1',
        vehicleId: 'v1',
        title: 'Oil',
        category: 'oil_change',
        intervalMonths: 12,
        intervalDistance: null,
        warnDays: 30,
        warnDistance: 1000,
        lastDoneDate: '2025-06-01',
        lastDoneOdometer: null,
        createdAt: at(5),
        updatedAt: at(5),
      },
    ],
    maintenanceRecords: [record('m2', 'v1', 'r2'), record('m1', 'v1'), record('m3', 'v2')],
    fuelLogs: [
      {
        id: 'f1',
        vehicleId: 'v2',
        date: '2026-01-03',
        odometer: 50,
        odometerReadingId: 'r3',
        energy: 'fuel',
        quantity: 40,
        totalPrice: 60,
        pricePerUnit: 1.5,
        fullTank: true,
        missedPrevious: false,
        createdAt: at(6),
        updatedAt: at(6),
      },
    ],
    expenses: [expense('e2', 'v1'), expense('e3', 'v2'), expense('e1', 'v1')],
    documents: [vehicleDocument('d2', 'v1'), vehicleDocument('d1', 'v2')],
    attachments: [
      attachment('a2', 'm1'),
      attachment('a1', 'm1'),
      attachment('a3', 'm3'),
      attachment('a4', 'd2', 'document'),
      // A document attachment whose entity id is a record's: grouped by type and id, so it is not the record's.
      attachment('a5', 'm1', 'document'),
    ],
    notificationChannels: [
      {
        type: 'ntfy',
        enabled: true,
        config: { serverUrl: 'https://ntfy.sh', topic: 'cars', token: 'secret-token' },
        createdAt: at(7),
        updatedAt: at(7),
      },
      {
        type: 'webhook',
        enabled: false,
        config: { url: 'https://example.com/hook' },
        createdAt: at(8),
        updatedAt: at(8),
      },
    ],
  };
}

function input(overrides: Partial<BuildDataExportInput> = {}): BuildDataExportInput {
  return {
    rows: rows(),
    settings: DEFAULT_USER_SETTINGS,
    appVersion: '1.2.3',
    exportedAt: at(30),
    present: {
      attachmentIds: new Set(['a1', 'a2', 'a3', 'a4', 'a5']),
      photoVehicleIds: new Set(['v1']),
    },
    ...overrides,
  };
}

describe('buildDataExport', () => {
  it('builds a document that satisfies dataExportSchema', () => {
    const { document } = buildDataExport(input());
    expect(dataExportSchema.safeParse(document).success).toBe(true);
    expect(document).toMatchObject({
      formatVersion: 1,
      appVersion: '1.2.3',
      exportedAt: '2026-01-01T10:30:00.000Z',
      settings: DEFAULT_USER_SETTINGS,
    });
  });

  it('nests rows under their vehicle and record in input order', () => {
    const { document } = buildDataExport(input());
    const [v1, v2] = document.vehicles;
    expect(document.vehicles.map((v) => v.id)).toEqual(['v1', 'v2']);
    expect(v1?.odometerReadings.map((r) => r.id)).toEqual(['r2', 'r1']);
    expect(v2?.odometerReadings.map((r) => r.id)).toEqual(['r3']);
    expect(v1?.maintenanceSchedules.map((s) => s.id)).toEqual(['s1']);
    expect(v2?.maintenanceSchedules).toEqual([]);
    expect(v1?.maintenanceRecords.map((r) => r.id)).toEqual(['m2', 'm1']);
    expect(v1?.maintenanceRecords[1]?.attachments.map((a) => a.id)).toEqual(['a2', 'a1']);
    expect(v1?.maintenanceRecords[0]?.attachments).toEqual([]);
    expect(v2?.maintenanceRecords[0]?.attachments.map((a) => a.id)).toEqual(['a3']);
    expect(v1?.fuelLogs).toEqual([]);
    expect(v2?.fuelLogs.map((f) => f.id)).toEqual(['f1']);
    expect(v1?.createdAt).toBe('2026-01-01T10:00:00.000Z');
  });

  it('groups expenses by vehicle', () => {
    const { document } = buildDataExport(input());
    const [v1, v2] = document.vehicles;
    expect(v1?.expenses.map((e) => e.id)).toEqual(['e2', 'e1']);
    expect(v2?.expenses).toEqual([
      {
        id: 'e3',
        date: '2026-01-04',
        category: 'tolls',
        title: null,
        description: 'peaje e3',
        cost: 12.4,
        recurrenceMonths: null,
        recurrenceEndDate: null,
        recurrenceLastDate: null,
        createdAt: '2026-01-01T10:09:00.000Z',
        updatedAt: '2026-01-01T10:10:00.000Z',
      },
    ]);
    const empty = buildDataExport(input({ rows: { ...rows(), expenses: [] } })).document;
    expect(empty.vehicles.map((v) => v.expenses)).toEqual([[], []]);
  });

  it('exports the energy of each fuel log', () => {
    const [refuel] = rows().fuelLogs;
    if (!refuel) throw new Error('No fuel log');
    const fuelLogs = [
      refuel,
      { ...refuel, id: 'f2', odometerReadingId: null, energy: 'electricity' as const },
    ];
    const vehicles = rows().vehicles.map((row) => ({ ...row, fuelType: 'plugin_hybrid' as const }));
    const { document } = buildDataExport(input({ rows: { ...rows(), vehicles, fuelLogs } }));
    const energies = (exported: typeof document) =>
      exported.vehicles[1]?.fuelLogs.map(({ id, energy }) => [id, energy]);
    expect(document.formatVersion).toBe(1);
    expect(energies(document)).toEqual([
      ['f1', 'fuel'],
      ['f2', 'electricity'],
    ]);
    expect(energies(dataExportSchema.parse(document))).toEqual(energies(document));
  });

  it('exports the expense recurrence', () => {
    const series = {
      ...expense('e4', 'v1'),
      recurrenceMonths: 12,
      recurrenceEndDate: '2030-01-04',
      recurrenceLastDate: '2027-01-04',
    };
    const { document } = buildDataExport(input({ rows: { ...rows(), expenses: [series] } }));
    expect(document.vehicles[0]?.expenses).toEqual([
      expect.objectContaining({
        id: 'e4',
        recurrenceMonths: 12,
        recurrenceEndDate: '2030-01-04',
        recurrenceLastDate: '2027-01-04',
      }),
    ]);
    expect(dataExportSchema.parse(document).vehicles[0]?.expenses[0]).toMatchObject({
      recurrenceMonths: 12,
      recurrenceEndDate: '2030-01-04',
      recurrenceLastDate: '2027-01-04',
    });
  });

  it('groups documents and their files by vehicle', () => {
    const { document, files } = buildDataExport(input());
    const [v1, v2] = document.vehicles;
    expect(v1?.documents).toEqual([
      {
        id: 'd2',
        type: 'insurance',
        title: 'Póliza d2',
        expiryDate: '2026-06-30',
        warnDays: 30,
        notes: null,
        createdAt: '2026-01-01T10:11:00.000Z',
        updatedAt: '2026-01-01T10:12:00.000Z',
        attachments: [
          {
            id: 'a4',
            originalName: 'a4.pdf',
            mimeType: 'application/pdf',
            size: 10,
            sha256: SHA,
            path: 'attachments/a4.pdf',
            createdAt: '2026-01-01T10:04:00.000Z',
          },
        ],
      },
    ]);
    expect(v2?.documents.map((d) => [d.id, d.attachments])).toEqual([['d1', []]]);
    // A document attachment never goes under a maintenance record with the same id.
    expect(v1?.maintenanceRecords[1]?.attachments.map((a) => a.id)).toEqual(['a2', 'a1']);
    expect(files).toContainEqual({ key: 'attachments/key-a4.pdf', path: 'attachments/a4.pdf' });

    const missing = buildDataExport(
      input({ present: { attachmentIds: new Set(['a1', 'a2', 'a3']), photoVehicleIds: new Set(['v1']) } }),
    );
    expect(missing.document.vehicles[0]?.documents[0]?.attachments).toEqual([]);
    expect(missing.files.map((file) => file.path)).not.toContain('attachments/a4.pdf');
    const empty = buildDataExport(input({ rows: { ...rows(), documents: [] } })).document;
    expect(empty.vehicles.map((v) => v.documents)).toEqual([[], []]);
  });

  it('drops owner ids and storage keys', () => {
    const { document } = buildDataExport(input());
    const json = JSON.stringify(document);
    expect(json).not.toContain('owner-1');
    expect(json).not.toContain('ownerId');
    expect(json).not.toContain('storageKey');
    expect(json).not.toContain('key-');
    expect(json).not.toContain('vehicleId');
    expect(json).not.toContain('entityId');
  });

  it('skips attachments and photos whose file is missing', () => {
    const { document, files } = buildDataExport(
      input({ present: { attachmentIds: new Set(['a1']), photoVehicleIds: new Set() } }),
    );
    expect(document.vehicles[0]?.photoPath).toBeNull();
    expect(document.vehicles[0]?.maintenanceRecords[1]?.attachments.map((a) => a.id)).toEqual(['a1']);
    expect(document.vehicles[1]?.maintenanceRecords[0]?.attachments).toEqual([]);
    expect(files).toEqual([{ key: 'attachments/key-a1.pdf', path: 'attachments/a1.pdf' }]);
  });

  it('never includes a channel token', () => {
    const { document } = buildDataExport(input());
    expect(JSON.stringify(document)).not.toContain('secret-token');
    expect(document.notificationChannels).toEqual([
      {
        type: 'ntfy',
        enabled: true,
        hasToken: true,
        config: { serverUrl: 'https://ntfy.sh', topic: 'cars' },
        createdAt: '2026-01-01T10:07:00.000Z',
        updatedAt: '2026-01-01T10:07:00.000Z',
      },
      {
        type: 'webhook',
        enabled: false,
        hasToken: false,
        config: { url: 'https://example.com/hook' },
        createdAt: '2026-01-01T10:08:00.000Z',
        updatedAt: '2026-01-01T10:08:00.000Z',
      },
    ]);
  });

  it('lists the files to copy with their export paths', () => {
    const { document, files } = buildDataExport(input());
    expect(document.vehicles[0]?.photoPath).toBe('photos/v1.webp');
    expect(document.vehicles[1]?.photoPath).toBeNull();
    expect(document.vehicles[0]?.maintenanceRecords[1]?.attachments[0]?.path).toBe('attachments/a2.pdf');
    expect(files).toEqual([
      { key: 'photos/key-v1.webp', path: 'photos/v1.webp' },
      { key: 'attachments/key-a2.pdf', path: 'attachments/a2.pdf' },
      { key: 'attachments/key-a1.pdf', path: 'attachments/a1.pdf' },
      { key: 'attachments/key-a4.pdf', path: 'attachments/a4.pdf' },
      { key: 'attachments/key-a3.pdf', path: 'attachments/a3.pdf' },
    ]);
  });

  it('builds the document of rows past the create limits', () => {
    const base = rows();
    const [fuelRow] = base.fuelLogs;
    const [scheduleRow] = base.maintenanceSchedules;
    if (!fuelRow || !scheduleRow) throw new Error('rows without a fuel log or a schedule');
    const longTitle = 'a'.repeat(200);
    // A price computed from the other one (it has no cap) and a title edited by hand in the database.
    const past = {
      ...base,
      fuelLogs: [{ ...fuelRow, quantity: 10_000, pricePerUnit: 1_000_000_000, totalPrice: 1e13 }],
      maintenanceSchedules: [{ ...scheduleRow, title: longTitle }],
    };

    const { document } = buildDataExport(input({ rows: past }));

    expect(document.vehicles[1]?.fuelLogs[0]?.totalPrice).toBe(1e13);
    expect(document.vehicles[0]?.maintenanceSchedules[0]?.title).toBe(longTitle);
    const result = dataExportSchema.safeParse(document);
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path.join('.'))).toEqual(
      expect.arrayContaining(['vehicles.1.fuelLogs.0.totalPrice', 'vehicles.0.maintenanceSchedules.0.title']),
    );
  });

  it('drops unknown channel config keys', () => {
    const at7 = { createdAt: at(7), updatedAt: at(7) };
    const extra = { token: 'secret-token', extra: 'stray', ownerId: 'owner-1' };
    const { document } = buildDataExport(
      input({
        rows: {
          ...rows(),
          notificationChannels: [
            {
              type: 'ntfy',
              enabled: true,
              config: { serverUrl: 'https://ntfy.sh', topic: 'cars', ...extra },
              ...at7,
            },
            {
              type: 'gotify',
              enabled: true,
              config: { serverUrl: 'https://gotify.example.com', ...extra },
              ...at7,
            },
            {
              type: 'apprise',
              enabled: true,
              config: { serverUrl: 'https://apprise.example.com', key: 'ikrive', tag: 'car', ...extra },
              ...at7,
            },
            { type: 'webhook', enabled: true, config: { url: 'https://example.com/hook', ...extra }, ...at7 },
          ],
        },
      }),
    );

    expect(
      document.notificationChannels.map(({ type, hasToken, config }) => ({ type, hasToken, config })),
    ).toEqual([
      { type: 'ntfy', hasToken: true, config: { serverUrl: 'https://ntfy.sh', topic: 'cars' } },
      { type: 'gotify', hasToken: true, config: { serverUrl: 'https://gotify.example.com' } },
      {
        type: 'apprise',
        hasToken: true,
        config: { serverUrl: 'https://apprise.example.com', key: 'ikrive', tag: 'car' },
      },
      { type: 'webhook', hasToken: true, config: { url: 'https://example.com/hook' } },
    ]);
    expect(JSON.stringify(document)).not.toMatch(/secret-token|stray|owner-1/);
  });

  it('exports an email channel without an address', () => {
    const { document } = buildDataExport(
      input({
        rows: {
          ...rows(),
          notificationChannels: [
            {
              type: 'email',
              enabled: true,
              config: { to: 'ada@example.com' },
              createdAt: at(7),
              updatedAt: at(7),
            },
          ],
        },
      }),
    );

    expect(document.notificationChannels).toEqual([
      {
        type: 'email',
        enabled: true,
        hasToken: false,
        config: {},
        createdAt: '2026-01-01T10:07:00.000Z',
        updatedAt: '2026-01-01T10:07:00.000Z',
      },
    ]);
    expect(dataExportSchema.parse(document).notificationChannels).toEqual(document.notificationChannels);
  });

  it('exports the config keys of each create schema without the token', () => {
    const at7 = { createdAt: at(7), updatedAt: at(7) };
    // Every key the create schema accepts, token included.
    const full = {
      ntfy: { serverUrl: 'https://ntfy.sh', topic: 'cars', token: 'secret-token' },
      gotify: { serverUrl: 'https://gotify.example.com', token: 'secret-token' },
      apprise: { serverUrl: 'https://apprise.example.com', key: 'ikrive', tag: 'car' },
      webhook: { url: 'https://example.com/hook', token: 'secret-token' },
    };
    const createSchemas = {
      ntfy: ntfyConfigSchema,
      gotify: gotifyConfigSchema,
      apprise: appriseConfigSchema,
      webhook: webhookConfigSchema,
    };
    const types = ['ntfy', 'gotify', 'apprise', 'webhook'] as const;
    for (const type of types) {
      expect(Object.keys(full[type]).sort()).toEqual(Object.keys(createSchemas[type].shape).sort());
    }

    const { document } = buildDataExport(
      input({
        rows: {
          ...rows(),
          notificationChannels: types.map((type) => ({ type, enabled: true, config: full[type], ...at7 })),
        },
      }),
    );

    expect(document.notificationChannels.map((channel) => Object.keys(channel.config).sort())).toEqual(
      types.map((type) =>
        Object.keys(createSchemas[type].shape)
          .filter((key) => key !== 'token')
          .sort(),
      ),
    );
    expect(dataExportSchema.safeParse(document).success).toBe(true);
  });

  it('drops unknown settings keys', () => {
    const settings = { ...DEFAULT_USER_SETTINGS, ownerId: 'owner-1', extra: 'stray' };

    const { document } = buildDataExport(input({ settings }));

    expect(document.settings).toEqual(DEFAULT_USER_SETTINGS);
    expect(JSON.stringify(document)).not.toMatch(/stray|owner-1/);
  });
});
