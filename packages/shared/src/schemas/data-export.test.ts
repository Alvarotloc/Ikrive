import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MAX_FILE_NAME_LENGTH, sanitizeFileName } from '../domain/files';
import { DATA_EXPORT_FORMAT_VERSION, type DataExport, dataExportSchema } from './data-export';
import { createVehicleDocumentSchema } from './documents';
import { createExpenseSchema } from './expenses';
import { createFuelLogSchema } from './fuel-logs';
import { createMaintenanceRecordSchema } from './maintenance';
import { createNotificationChannelSchema } from './notification-channels';
import { createMaintenanceScheduleSchema } from './schedules';
import { userSettingsSchema } from './settings';
import { createOdometerReadingSchema, createVehicleSchema } from './vehicles';

const V1 = '11111111-1111-4111-8111-111111111111';
const V2 = '22222222-2222-4222-8222-222222222222';
const READING = 'r-1';
const FUEL_READING = 'r-2';
const SCHEDULE = 's-1';
const RECORD = 'm-1';
const ATTACHMENT = 'a-1';
const AT = '2026-11-02T10:00:00.000Z';

type Vehicle = DataExport['vehicles'][number];
type MaintenanceRecord = Vehicle['maintenanceRecords'][number];
type Attachment = MaintenanceRecord['attachments'][number];

const settings: DataExport['settings'] = {
  currency: 'EUR',
  distanceUnit: 'km',
  volumeUnit: 'l',
  locale: 'es',
  timezone: 'Europe/Madrid',
  odometerReminderWeekday: 0,
  reminderHour: 8,
};

const reading = (id = READING, value = 1000): Vehicle['odometerReadings'][number] => ({
  id,
  date: '2024-01-01',
  value,
  source: 'maintenance',
  createdAt: AT,
});

const schedule = (): Vehicle['maintenanceSchedules'][number] => ({
  id: SCHEDULE,
  title: 'Aceite',
  category: 'oil_change',
  intervalMonths: 12,
  intervalDistance: 15000,
  warnDays: 30,
  warnDistance: 1000,
  lastDoneDate: '2024-01-01',
  lastDoneOdometer: 1000,
  createdAt: AT,
  updatedAt: AT,
});

const attachment = (overrides: Partial<Attachment> = {}): Attachment => ({
  id: ATTACHMENT,
  originalName: 'factura.pdf',
  mimeType: 'application/pdf',
  size: 1234,
  sha256: 'a'.repeat(64),
  path: `attachments/${ATTACHMENT}.pdf`,
  createdAt: AT,
  ...overrides,
});

const record = (overrides: Partial<MaintenanceRecord> = {}): MaintenanceRecord => ({
  id: RECORD,
  date: '2024-01-01',
  odometer: 1000,
  odometerReadingId: READING,
  category: 'oil_change',
  title: 'Cambio de aceite',
  description: null,
  workshop: null,
  cost: 89.9,
  includeInReport: true,
  scheduleId: SCHEDULE,
  createdAt: AT,
  updatedAt: AT,
  attachments: [attachment()],
  ...overrides,
});

const fuelLog = (overrides: Partial<Vehicle['fuelLogs'][number]> = {}): Vehicle['fuelLogs'][number] => ({
  id: 'f-1',
  date: '2024-02-01',
  odometer: 1500,
  odometerReadingId: FUEL_READING,
  energy: 'fuel',
  quantity: 40.5,
  totalPrice: 60.75,
  pricePerUnit: 1.5,
  fullTank: true,
  missedPrevious: false,
  createdAt: AT,
  updatedAt: AT,
  ...overrides,
});

const expense = (overrides: Partial<Vehicle['expenses'][number]> = {}): Vehicle['expenses'][number] => ({
  id: 'e-1',
  date: '2024-03-01',
  category: 'insurance',
  title: 'Seguro anual',
  description: null,
  cost: 420.5,
  recurrenceMonths: null,
  recurrenceEndDate: null,
  recurrenceLastDate: null,
  createdAt: AT,
  updatedAt: AT,
  ...overrides,
});

const DOCUMENT_ATTACHMENT = 'a-d1';

const vehicleDocument = (
  overrides: Partial<Vehicle['documents'][number]> = {},
): Vehicle['documents'][number] => ({
  id: 'd-1',
  type: 'insurance',
  title: 'Póliza',
  expiryDate: '2025-03-01',
  warnDays: 30,
  notes: null,
  createdAt: AT,
  updatedAt: AT,
  attachments: [attachment({ id: DOCUMENT_ATTACHMENT, path: `attachments/${DOCUMENT_ATTACHMENT}.pdf` })],
  ...overrides,
});

/** A valid vehicle with every kind of child. */
const vehicle = (overrides: Partial<Vehicle> = {}): Vehicle => ({
  id: V1,
  name: null,
  make: 'Seat',
  model: 'Ibiza',
  version: null,
  year: 2018,
  plate: '1234ABC',
  vin: null,
  type: 'car',
  fuelType: 'gasoline',
  purchaseDate: '2018-03-01',
  purchasePrice: 12000,
  purchaseOdometer: 0,
  notes: null,
  soldAt: null,
  archivedAt: null,
  createdAt: AT,
  updatedAt: AT,
  photoPath: `photos/${V1}.webp`,
  odometerReadings: [reading(), reading(FUEL_READING, 1500)],
  maintenanceSchedules: [schedule()],
  maintenanceRecords: [record()],
  fuelLogs: [fuelLog()],
  expenses: [expense()],
  documents: [vehicleDocument()],
  ...overrides,
});

/** A second, valid vehicle without children. */
const emptyVehicle = (id = V2): Vehicle =>
  vehicle({
    id,
    photoPath: null,
    odometerReadings: [],
    maintenanceSchedules: [],
    maintenanceRecords: [],
    fuelLogs: [],
    expenses: [],
    documents: [],
  });

/** A valid document: one vehicle with every kind of child, one channel. */
const fixture = (vehicles: Vehicle[] = [vehicle()]): DataExport => ({
  formatVersion: DATA_EXPORT_FORMAT_VERSION,
  appVersion: '0.1.0',
  exportedAt: AT,
  settings,
  notificationChannels: [
    {
      type: 'ntfy',
      enabled: true,
      hasToken: true,
      config: { serverUrl: 'https://ntfy.sh', topic: 'ikrive' },
      createdAt: AT,
      updatedAt: AT,
    },
  ],
  vehicles,
});

/** The fixture with its only attachment replaced. */
const withAttachment = (overrides: Partial<Attachment>) =>
  fixture([vehicle({ maintenanceRecords: [record({ attachments: [attachment(overrides)] })] })]);

const rejects = (document: unknown) => expect(dataExportSchema.safeParse(document).success).toBe(false);

describe('dataExportSchema', () => {
  it('accepts a complete document', () => {
    const document = fixture([vehicle(), emptyVehicle()]);
    expect(dataExportSchema.parse(document)).toEqual(document);
    expect(withAttachment({ id: 'a-2', mimeType: 'image/png', path: 'attachments/a-2.png' })).toSatisfy(
      (value) => dataExportSchema.safeParse(value).success,
    );
  });

  it('rejects an unsupported formatVersion', () => {
    rejects({ ...fixture(), formatVersion: 2 });
    const { formatVersion: _formatVersion, ...withoutVersion } = fixture();
    rejects(withoutVersion);
  });

  it('rejects duplicate ids', () => {
    rejects(fixture([vehicle(), emptyVehicle(V1)]));
    rejects(fixture([vehicle({ odometerReadings: [reading(), reading(FUEL_READING), reading()] })]));
    // Ids are unique in the whole document, not only inside one vehicle.
    rejects(fixture([vehicle(), vehicle({ ...emptyVehicle(), maintenanceSchedules: [schedule()] })]));
    rejects(
      fixture([vehicle({ maintenanceRecords: [record({ attachments: [attachment(), attachment()] })] })]),
    );
    rejects(fixture([vehicle({ fuelLogs: [fuelLog(), fuelLog({ odometerReadingId: null })] })]));
  });

  it('rejects duplicate expense ids', () => {
    rejects(fixture([vehicle({ expenses: [expense(), expense({ category: 'tax' })] })]));
    // Unique in the whole document, not only inside one vehicle.
    rejects(fixture([vehicle(), vehicle({ ...emptyVehicle(), expenses: [expense()] })]));
    expect(
      dataExportSchema.safeParse(fixture([vehicle({ expenses: [expense(), expense({ id: 'e-2' })] })]))
        .success,
    ).toBe(true);
  });

  it('defaults expenses to an empty array in a v1 document', () => {
    // A document written before expenses existed: its vehicles have no `expenses` key.
    const { expenses: _expenses, ...old } = vehicle();
    const document = { ...fixture(), vehicles: [old] };
    const parsed = dataExportSchema.parse(document);
    expect(parsed.vehicles[0]?.expenses).toEqual([]);
    expect(parsed).toEqual({ ...document, vehicles: [{ ...old, expenses: [] }] });
  });

  it('defaults the expense recurrence to null in a v1 document', () => {
    // An expense written before recurring expenses existed: no recurrence keys.
    const {
      recurrenceMonths: _months,
      recurrenceEndDate: _end,
      recurrenceLastDate: _last,
      ...old
    } = expense();
    const document = fixture([vehicle({ expenses: [old as Vehicle['expenses'][number]] })]);
    const parsed = dataExportSchema.parse(document);
    expect(parsed.vehicles[0]?.expenses).toEqual([expense()]);
    const series = expense({
      recurrenceMonths: 12,
      recurrenceEndDate: '2030-03-01',
      recurrenceLastDate: '2025-03-01',
    });
    expect(dataExportSchema.parse(fixture([vehicle({ expenses: [series] })])).vehicles[0]?.expenses).toEqual([
      series,
    ]);
  });

  it('reads a v1 fuel log without energy as null', () => {
    // A fuel log written before the energy existed.
    const { energy: _energy, ...old } = fuelLog();
    const parsed = dataExportSchema.parse(
      fixture([vehicle({ fuelLogs: [old as Vehicle['fuelLogs'][number]] })]),
    );
    expect(parsed.vehicles[0]?.fuelLogs).toEqual([{ ...old, energy: null }]);
    // Whatever the vehicle: the import completes it.
    for (const fuelType of ['electric', 'plugin_hybrid'] as const) {
      const document = fixture([vehicle({ fuelType, fuelLogs: [fuelLog({ energy: null })] })]);
      expect(dataExportSchema.parse(document)).toEqual(document);
    }
  });

  it('rejects an energy the vehicle does not admit', () => {
    for (const [fuelType, energy, admitted] of [
      ['gasoline', 'fuel', true],
      ['gasoline', 'electricity', false],
      ['electric', 'fuel', false],
      ['electric', 'electricity', true],
      ['plugin_hybrid', 'fuel', true],
      ['plugin_hybrid', 'electricity', true],
    ] as const) {
      const result = dataExportSchema.safeParse(
        fixture([vehicle({ fuelType, fuelLogs: [fuelLog({ energy })] })]),
      );
      expect(
        (result.error?.issues ?? []).map((issue) => issue.path.join('.')),
        `${fuelType} ${energy}`,
      ).toEqual(admitted ? [] : ['vehicles.0.fuelLogs.0.energy']);
    }
    rejects(fixture([vehicle({ fuelLogs: [{ ...fuelLog(), energy: 'diesel' as 'fuel' }] })]));
  });

  it('rejects an expense recurrence out of range or ending before its date', () => {
    for (const recurrenceMonths of [0, 121, 1.5]) {
      rejects(fixture([vehicle({ expenses: [expense({ recurrenceMonths })] })]));
    }
    rejects(
      fixture([vehicle({ expenses: [expense({ recurrenceMonths: 1, recurrenceEndDate: '2024-02-29' })] })]),
    );
    rejects(fixture([vehicle({ expenses: [expense({ recurrenceLastDate: '01/03/2024' })] })]));
    const result = dataExportSchema.safeParse(
      fixture([vehicle({ expenses: [expense({ recurrenceMonths: 1, recurrenceEndDate: '2024-02-29' })] })]),
    );
    expect(result.error?.issues.map((issue) => issue.path.at(-1))).toEqual(['recurrenceEndDate']);
    expect(
      dataExportSchema.safeParse(
        fixture([vehicle({ expenses: [expense({ recurrenceMonths: 1, recurrenceEndDate: '2024-03-01' })] })]),
      ).success,
    ).toBe(true);
  });

  it('defaults documents to an empty array in a v1 document', () => {
    // A document written before vehicle documents existed: its vehicles have no `documents` key.
    const { documents: _documents, ...old } = vehicle();
    const document = { ...fixture(), vehicles: [old] };
    const parsed = dataExportSchema.parse(document);
    expect(parsed.vehicles[0]?.documents).toEqual([]);
    expect(parsed).toEqual({ ...document, vehicles: [{ ...old, documents: [] }] });
  });

  it('rejects duplicate document ids', () => {
    rejects(fixture([vehicle({ documents: [vehicleDocument(), vehicleDocument({ attachments: [] })] })]));
    // Unique in the whole document, not only inside one vehicle.
    rejects(
      fixture([vehicle(), vehicle({ ...emptyVehicle(), documents: [vehicleDocument({ attachments: [] })] })]),
    );
    // A document attachment cannot reuse the id of a maintenance attachment.
    rejects(fixture([vehicle({ documents: [vehicleDocument({ attachments: [attachment()] })] })]));
    expect(
      dataExportSchema.safeParse(
        fixture([
          vehicle({ documents: [vehicleDocument(), vehicleDocument({ id: 'd-2', attachments: [] })] }),
        ]),
      ).success,
    ).toBe(true);
  });

  it('rejects an invalid document attachment path', () => {
    const withDocumentAttachment = (overrides: Partial<Attachment>) =>
      fixture([
        vehicle({
          documents: [
            vehicleDocument({
              attachments: [
                attachment({
                  id: DOCUMENT_ATTACHMENT,
                  path: `attachments/${DOCUMENT_ATTACHMENT}.pdf`,
                  ...overrides,
                }),
              ],
            }),
          ],
        }),
      ]);
    expect(dataExportSchema.safeParse(withDocumentAttachment({})).success).toBe(true);
    rejects(withDocumentAttachment({ path: '../x.pdf' }));
    rejects(withDocumentAttachment({ path: `attachments/${ATTACHMENT}.pdf` }));
    rejects(withDocumentAttachment({ mimeType: 'image/png' }));
  });

  it('rejects dangling scheduleId and odometerReadingId', () => {
    rejects(fixture([vehicle({ maintenanceRecords: [record({ scheduleId: 'missing' })] })]));
    rejects(fixture([vehicle({ fuelLogs: [fuelLog({ odometerReadingId: 'missing' })] })]));
    // The schedule and the reading exist, but in another vehicle.
    rejects(
      fixture([
        vehicle({ maintenanceSchedules: [], odometerReadings: [reading(FUEL_READING, 1500)] }),
        vehicle({ ...emptyVehicle(), maintenanceSchedules: [schedule()], odometerReadings: [reading()] }),
      ]),
    );
    // The same reading linked from a maintenance record and a fuel log.
    rejects(fixture([vehicle({ fuelLogs: [fuelLog({ odometerReadingId: READING })] })]));
  });

  it('rejects unsafe or mismatched file paths', () => {
    rejects(withAttachment({ path: '../x.pdf' }));
    rejects(withAttachment({ path: '/etc/passwd' }));
    rejects(withAttachment({ path: `attachments/../${ATTACHMENT}.pdf` }));
    rejects(withAttachment({ path: 'attachments/a-2.pdf' }));
    rejects(withAttachment({ mimeType: 'image/png' }));
    rejects(withAttachment({ id: '../x', path: 'attachments/../x.pdf' }));
    rejects(fixture([vehicle({ photoPath: `photos/${V2}.webp` })]));
    rejects(fixture([vehicle({ photoPath: '../photo.webp' })]));
  });

  it('strips a channel token', () => {
    const parsed = dataExportSchema.parse({
      ...fixture(),
      notificationChannels: [
        {
          type: 'gotify',
          enabled: true,
          hasToken: true,
          config: { serverUrl: 'https://gotify.example.com', token: 'secret-token' },
          createdAt: AT,
          updatedAt: AT,
        },
      ],
    });
    expect(parsed.notificationChannels[0]?.config).toEqual({ serverUrl: 'https://gotify.example.com' });
    expect(JSON.stringify(parsed)).not.toContain('secret-token');
  });

  it('accepts every field at its create limit', () => {
    const text = (length: number, char = 'a') => char.repeat(length);
    const url = (length: number) => `https://example.com/${text(length - 'https://example.com/'.length)}`;
    // 255 code points, 506 UTF-16 units: the limit counts characters, not units.
    const longName = `${'🚗'.repeat(MAX_FILE_NAME_LENGTH - 4)}.pdf`;
    expect(Array.from(longName)).toHaveLength(MAX_FILE_NAME_LENGTH);
    const max = 9_999_999;
    const money = 1_000_000_000;
    const document = fixture([
      vehicle({
        name: text(60),
        make: text(60),
        model: text(60),
        version: text(80),
        year: 2100,
        plate: text(20, 'A'),
        vin: text(17, 'V'),
        purchasePrice: money,
        purchaseOdometer: max,
        notes: text(2000),
        odometerReadings: [reading(READING, max), reading(FUEL_READING, max)],
        maintenanceSchedules: [
          {
            ...schedule(),
            title: text(120),
            intervalMonths: 240,
            intervalDistance: 1_000_000,
            warnDays: 365,
            warnDistance: 100_000,
            lastDoneOdometer: max,
          },
        ],
        maintenanceRecords: [
          record({
            title: text(120),
            description: text(2000),
            workshop: text(120),
            cost: money,
            odometer: max,
            attachments: [attachment({ originalName: longName })],
          }),
        ],
        fuelLogs: [fuelLog({ quantity: 10_000, totalPrice: money, pricePerUnit: money, odometer: max })],
        expenses: [expense({ title: text(120), description: text(2000), cost: money })],
        documents: [vehicleDocument({ title: text(120), warnDays: 365, notes: text(2000) })],
      }),
    ]);
    const channel = { enabled: true, hasToken: false, createdAt: AT, updatedAt: AT };
    document.settings = { ...settings, odometerReminderWeekday: 6, reminderHour: 23 };
    document.notificationChannels = [
      { ...channel, type: 'ntfy', config: { serverUrl: url(2048), topic: text(64) } },
      { ...channel, type: 'gotify', config: { serverUrl: url(2048) } },
      { ...channel, type: 'apprise', config: { serverUrl: url(2048), key: text(64), tag: text(128) } },
      { ...channel, type: 'webhook', config: { url: url(2048) } },
    ];

    const result = dataExportSchema.safeParse(document);

    expect(result.error).toBeUndefined();
    expect(result.data).toEqual(document);
  });

  describe('rejects a value past its create limit in each entity', () => {
    const DATE = '2024-01-01';
    const tooLongName = `${'🚗'.repeat(MAX_FILE_NAME_LENGTH - 3)}.pdf`;
    const channel = { enabled: true, hasToken: false, createdAt: AT, updatedAt: AT };
    const withVehicle = (overrides: Partial<Vehicle>) => fixture([vehicle(overrides)]);
    const withChannel = (channelOverrides: DataExport['notificationChannels'][number]) => ({
      ...fixture(),
      notificationChannels: [channelOverrides],
    });
    const fuelInput = { date: DATE, odometer: 1500, quantity: 40, totalPrice: 60 };
    const cases: {
      name: string;
      document: unknown;
      path: string;
      /** The create schema (or the normal upload) on the same value: it must reject it too. */
      createAccepts: () => boolean;
    }[] = [
      {
        name: 'vehicle make of 61',
        document: withVehicle({ make: 'a'.repeat(61) }),
        path: 'vehicles.0.make',
        createAccepts: () => createVehicleSchema.safeParse({ make: 'a'.repeat(61), model: 'Ibiza' }).success,
      },
      {
        name: 'vehicle year 2101',
        document: withVehicle({ year: 2101 }),
        path: 'vehicles.0.year',
        createAccepts: () =>
          createVehicleSchema.safeParse({ make: 'Seat', model: 'Ibiza', year: 2101 }).success,
      },
      {
        name: 'reading value 10 000 000',
        document: withVehicle({
          odometerReadings: [reading(READING, 10_000_000), reading(FUEL_READING, 1500)],
        }),
        path: 'vehicles.0.odometerReadings.0.value',
        createAccepts: () => createOdometerReadingSchema.safeParse({ date: DATE, value: 10_000_000 }).success,
      },
      {
        name: 'schedule warnDays 366',
        document: withVehicle({ maintenanceSchedules: [{ ...schedule(), warnDays: 366 }] }),
        path: 'vehicles.0.maintenanceSchedules.0.warnDays',
        createAccepts: () =>
          createMaintenanceScheduleSchema.safeParse({
            title: 'Aceite',
            category: 'oil_change',
            intervalMonths: 12,
            warnDays: 366,
          }).success,
      },
      {
        name: 'schedule without intervals',
        document: withVehicle({
          maintenanceSchedules: [{ ...schedule(), intervalMonths: null, intervalDistance: null }],
        }),
        path: 'vehicles.0.maintenanceSchedules.0.intervalMonths',
        createAccepts: () =>
          createMaintenanceScheduleSchema.safeParse({ title: 'Aceite', category: 'oil_change' }).success,
      },
      {
        name: 'maintenance title of 121',
        document: withVehicle({ maintenanceRecords: [record({ title: 'a'.repeat(121) })] }),
        path: 'vehicles.0.maintenanceRecords.0.title',
        createAccepts: () =>
          createMaintenanceRecordSchema.safeParse({
            date: DATE,
            category: 'oil_change',
            title: 'a'.repeat(121),
          }).success,
      },
      {
        name: 'attachment originalName of 256 code points',
        document: withAttachment({ originalName: tooLongName }),
        path: 'vehicles.0.maintenanceRecords.0.attachments.0.originalName',
        // A normal upload never keeps such a name: it cuts it to 255 code points.
        createAccepts: () => sanitizeFileName(tooLongName, 'pdf') === tooLongName,
      },
      {
        name: 'fuel quantity 0',
        document: withVehicle({ fuelLogs: [fuelLog({ quantity: 0 })] }),
        path: 'vehicles.0.fuelLogs.0.quantity',
        createAccepts: () => createFuelLogSchema.safeParse({ ...fuelInput, quantity: 0 }).success,
      },
      {
        name: 'fuel quantity 10 001',
        document: withVehicle({ fuelLogs: [fuelLog({ quantity: 10_001 })] }),
        path: 'vehicles.0.fuelLogs.0.quantity',
        createAccepts: () => createFuelLogSchema.safeParse({ ...fuelInput, quantity: 10_001 }).success,
      },
      {
        name: 'fuel pricePerUnit 1e9 + 1',
        document: withVehicle({ fuelLogs: [fuelLog({ pricePerUnit: 1_000_000_001 })] }),
        path: 'vehicles.0.fuelLogs.0.pricePerUnit',
        createAccepts: () =>
          createFuelLogSchema.safeParse({ ...fuelInput, totalPrice: undefined, pricePerUnit: 1_000_000_001 })
            .success,
      },
      {
        name: 'expense cost 0',
        document: withVehicle({ expenses: [expense({ cost: 0 })] }),
        path: 'vehicles.0.expenses.0.cost',
        createAccepts: () =>
          createExpenseSchema.safeParse({ date: DATE, category: 'insurance', cost: 0 }).success,
      },
      {
        name: 'document notes of 2001',
        document: withVehicle({ documents: [vehicleDocument({ notes: 'a'.repeat(2001) })] }),
        path: 'vehicles.0.documents.0.notes',
        createAccepts: () =>
          createVehicleDocumentSchema.safeParse({
            type: 'insurance',
            title: 'Póliza',
            notes: 'a'.repeat(2001),
          }).success,
      },
      {
        name: 'settings reminderHour 24',
        document: { ...fixture(), settings: { ...settings, reminderHour: 24 } },
        path: 'settings.reminderHour',
        createAccepts: () => userSettingsSchema.safeParse({ ...settings, reminderHour: 24 }).success,
      },
      {
        name: 'ntfy serverUrl file:///x',
        document: withChannel({
          ...channel,
          type: 'ntfy',
          config: { serverUrl: 'file:///x', topic: 'ikrive' },
        }),
        path: 'notificationChannels.0.config.serverUrl',
        createAccepts: () =>
          createNotificationChannelSchema.safeParse({
            type: 'ntfy',
            config: { serverUrl: 'file:///x', topic: 'ikrive' },
          }).success,
      },
      {
        name: 'webhook url with credentials',
        document: withChannel({
          ...channel,
          type: 'webhook',
          config: { url: 'https://user:pw@hooks.example.com/ikrive' },
        }),
        path: 'notificationChannels.0.config.url',
        createAccepts: () =>
          createNotificationChannelSchema.safeParse({
            type: 'webhook',
            config: { url: 'https://user:pw@hooks.example.com/ikrive' },
          }).success,
      },
      {
        name: 'ntfy topic ../x',
        document: withChannel({
          ...channel,
          type: 'ntfy',
          config: { serverUrl: 'https://ntfy.sh', topic: '../x' },
        }),
        path: 'notificationChannels.0.config.topic',
        createAccepts: () =>
          createNotificationChannelSchema.safeParse({
            type: 'ntfy',
            config: { serverUrl: 'https://ntfy.sh', topic: '../x' },
          }).success,
      },
    ];

    it.each(cases)('$name', ({ document, path, createAccepts }) => {
      const result = dataExportSchema.safeParse(document);

      expect(result.success).toBe(false);
      expect(result.error?.issues.map((issue) => issue.path.join('.'))).toContain(path);
      expect(createAccepts()).toBe(false);
    });
  });

  it('declares no limits of its own', () => {
    const source = readFileSync(new URL('./data-export.ts', import.meta.url), 'utf8');

    expect(source).not.toContain('.max(');
    expect(source).not.toContain('.length(');
  });
});
