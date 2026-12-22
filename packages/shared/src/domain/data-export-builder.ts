import type { AttachmentEntityType, NotificationChannelType } from '../enums';
import {
  channelExportConfigSchemas,
  DATA_EXPORT_FORMAT_VERSION,
  type DataExport,
  type DataExportAttachment,
  type DataExportDocument,
  type DataExportMaintenanceRecord,
  type DataExportNotificationChannel,
  type DataExportVehicle,
} from '../schemas/data-export';
import type { UserSettings } from '../schemas/settings';
import { attachmentExportPath, photoExportPath } from './data-export';

// Structural row types: this package cannot import `@ikrive/db` (it depends on us). They are the
// document's fields with `Date` timestamps plus the keys the document drops (parent ids, storage
// keys). Rows with more columns (`ownerId`, `lastError`…) are assignable as well.

type Reading = DataExportVehicle['odometerReadings'][number];
type Schedule = DataExportVehicle['maintenanceSchedules'][number];
type FuelLog = DataExportVehicle['fuelLogs'][number];
type Expense = DataExportVehicle['expenses'][number];

interface ChildOfVehicle {
  vehicleId: string;
}

export type DataExportVehicleRow = Omit<
  DataExportVehicle,
  | 'photoPath'
  | 'odometerReadings'
  | 'maintenanceSchedules'
  | 'maintenanceRecords'
  | 'fuelLogs'
  | 'expenses'
  | 'documents'
  | 'archivedAt'
  | 'createdAt'
  | 'updatedAt'
> & {
  /** Storage key of the photo, or `null` without one. */
  photo: string | null;
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};
export type DataExportReadingRow = Omit<Reading, 'createdAt'> & ChildOfVehicle & { createdAt: Date };
export type DataExportScheduleRow = Omit<Schedule, 'createdAt' | 'updatedAt'> &
  ChildOfVehicle & { createdAt: Date; updatedAt: Date };
export type DataExportRecordRow = Omit<
  DataExportMaintenanceRecord,
  'attachments' | 'createdAt' | 'updatedAt'
> &
  ChildOfVehicle & { createdAt: Date; updatedAt: Date };
export type DataExportFuelLogRow = Omit<FuelLog, 'createdAt' | 'updatedAt'> &
  ChildOfVehicle & { createdAt: Date; updatedAt: Date };
export type DataExportExpenseRow = Omit<Expense, 'createdAt' | 'updatedAt'> &
  ChildOfVehicle & { createdAt: Date; updatedAt: Date };
export type DataExportDocumentRow = Omit<DataExportDocument, 'attachments' | 'createdAt' | 'updatedAt'> &
  ChildOfVehicle & { createdAt: Date; updatedAt: Date };
export type DataExportAttachmentRow = Omit<DataExportAttachment, 'path' | 'createdAt'> & {
  /** Kind of entity it belongs to. */
  entityType: AttachmentEntityType;
  /** Id of the maintenance record or document it belongs to. */
  entityId: string;
  storageKey: string;
  createdAt: Date;
};
export interface DataExportChannelRow {
  type: NotificationChannelType;
  enabled: boolean;
  /** Config as stored: it may include the token in clear. */
  config: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

/** Everything a user exports, one list per table, in export order. */
export interface DataExportInputRows {
  vehicles: DataExportVehicleRow[];
  odometerReadings: DataExportReadingRow[];
  maintenanceSchedules: DataExportScheduleRow[];
  maintenanceRecords: DataExportRecordRow[];
  fuelLogs: DataExportFuelLogRow[];
  expenses: DataExportExpenseRow[];
  documents: DataExportDocumentRow[];
  /** Of the maintenance records and the documents. */
  attachments: DataExportAttachmentRow[];
  notificationChannels: DataExportChannelRow[];
}

/** A file to copy into the zip: its storage key and its path inside the zip. */
export interface DataExportFile {
  key: string;
  path: string;
}

export interface BuildDataExportInput {
  rows: DataExportInputRows;
  settings: UserSettings;
  appVersion: string;
  exportedAt: Date;
  /** Attachments and vehicle photos whose file is available; the rest are left out. */
  present: { attachmentIds: ReadonlySet<string>; photoVehicleIds: ReadonlySet<string> };
}

const iso = (date: Date) => date.toISOString();

/** Groups rows by a key, keeping their order. */
function groupBy<T>(rows: T[], keyOf: (row: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const key = keyOf(row);
    const group = groups.get(key);
    if (group) group.push(row);
    else groups.set(key, [row]);
  }
  return groups;
}

/**
 * The channel config with only the keys of its type (never the token, nor stray keys); `hasToken`
 * keeps whether there was a token. The keys come from the export config schema of the type (its
 * create schema without `token`), so a new config key is exported without touching this function.
 */
function channelOf(row: DataExportChannelRow): DataExportNotificationChannel {
  const config: Record<string, unknown> = {};
  for (const key of Object.keys(channelExportConfigSchemas[row.type].shape)) {
    if (key in row.config) config[key] = row.config[key];
  }
  // The stored config is untyped (it was validated when it was written); the import revalidates it.
  return {
    type: row.type,
    enabled: row.enabled,
    hasToken: Boolean(row.config.token),
    config,
    createdAt: iso(row.createdAt),
    updatedAt: iso(row.updatedAt),
  } as DataExportNotificationChannel;
}

/**
 * Maps the rows to the `data.json` document, dropping every owner id and storage key. Returns, next
 * to it, the files to copy into the zip. Used by `GET /api/me/export` and by the local mode export.
 */
export function buildDataExport({ rows, settings, appVersion, exportedAt, present }: BuildDataExportInput): {
  document: DataExport;
  files: DataExportFile[];
} {
  const files: DataExportFile[] = [];

  const readingsOf = groupBy(rows.odometerReadings, (row) => row.vehicleId);
  const schedulesOf = groupBy(rows.maintenanceSchedules, (row) => row.vehicleId);
  const recordsOf = groupBy(rows.maintenanceRecords, (row) => row.vehicleId);
  const fuelLogsOf = groupBy(rows.fuelLogs, (row) => row.vehicleId);
  const expensesOf = groupBy(rows.expenses, (row) => row.vehicleId);
  const documentsOf = groupBy(rows.documents, (row) => row.vehicleId);
  const attachmentsOf = groupBy(
    rows.attachments.filter((row) => present.attachmentIds.has(row.id)),
    (row) => `${row.entityType}:${row.entityId}`,
  );

  const attachmentOf = (row: DataExportAttachmentRow) => {
    const path = attachmentExportPath(row.id, row.mimeType);
    files.push({ key: row.storageKey, path });
    return {
      id: row.id,
      originalName: row.originalName,
      mimeType: row.mimeType,
      size: row.size,
      sha256: row.sha256,
      path,
      createdAt: iso(row.createdAt),
    };
  };

  const vehicleOf = (row: DataExportVehicleRow) => {
    let photoPath: string | null = null;
    if (row.photo !== null && present.photoVehicleIds.has(row.id)) {
      photoPath = photoExportPath(row.id);
      files.push({ key: row.photo, path: photoPath });
    }
    return {
      id: row.id,
      name: row.name,
      make: row.make,
      model: row.model,
      version: row.version,
      year: row.year,
      plate: row.plate,
      vin: row.vin,
      type: row.type,
      fuelType: row.fuelType,
      purchaseDate: row.purchaseDate,
      purchasePrice: row.purchasePrice,
      purchaseOdometer: row.purchaseOdometer,
      notes: row.notes,
      soldAt: row.soldAt,
      archivedAt: row.archivedAt ? iso(row.archivedAt) : null,
      createdAt: iso(row.createdAt),
      updatedAt: iso(row.updatedAt),
      photoPath,
      odometerReadings: (readingsOf.get(row.id) ?? []).map((reading) => ({
        id: reading.id,
        date: reading.date,
        value: reading.value,
        source: reading.source,
        createdAt: iso(reading.createdAt),
      })),
      maintenanceSchedules: (schedulesOf.get(row.id) ?? []).map((schedule) => ({
        id: schedule.id,
        title: schedule.title,
        category: schedule.category,
        intervalMonths: schedule.intervalMonths,
        intervalDistance: schedule.intervalDistance,
        warnDays: schedule.warnDays,
        warnDistance: schedule.warnDistance,
        lastDoneDate: schedule.lastDoneDate,
        lastDoneOdometer: schedule.lastDoneOdometer,
        createdAt: iso(schedule.createdAt),
        updatedAt: iso(schedule.updatedAt),
      })),
      maintenanceRecords: (recordsOf.get(row.id) ?? []).map((record) => ({
        id: record.id,
        date: record.date,
        odometer: record.odometer,
        odometerReadingId: record.odometerReadingId,
        category: record.category,
        title: record.title,
        description: record.description,
        workshop: record.workshop,
        cost: record.cost,
        includeInReport: record.includeInReport,
        scheduleId: record.scheduleId,
        createdAt: iso(record.createdAt),
        updatedAt: iso(record.updatedAt),
        attachments: (attachmentsOf.get(`maintenance:${record.id}`) ?? []).map(attachmentOf),
      })),
      fuelLogs: (fuelLogsOf.get(row.id) ?? []).map((fuelLog) => ({
        id: fuelLog.id,
        date: fuelLog.date,
        odometer: fuelLog.odometer,
        odometerReadingId: fuelLog.odometerReadingId,
        energy: fuelLog.energy,
        quantity: fuelLog.quantity,
        totalPrice: fuelLog.totalPrice,
        pricePerUnit: fuelLog.pricePerUnit,
        fullTank: fuelLog.fullTank,
        missedPrevious: fuelLog.missedPrevious,
        createdAt: iso(fuelLog.createdAt),
        updatedAt: iso(fuelLog.updatedAt),
      })),
      expenses: (expensesOf.get(row.id) ?? []).map((expense) => ({
        id: expense.id,
        date: expense.date,
        category: expense.category,
        title: expense.title,
        description: expense.description,
        cost: expense.cost,
        recurrenceMonths: expense.recurrenceMonths,
        recurrenceEndDate: expense.recurrenceEndDate,
        recurrenceLastDate: expense.recurrenceLastDate,
        createdAt: iso(expense.createdAt),
        updatedAt: iso(expense.updatedAt),
      })),
      documents: (documentsOf.get(row.id) ?? []).map((document) => ({
        id: document.id,
        type: document.type,
        title: document.title,
        expiryDate: document.expiryDate,
        warnDays: document.warnDays,
        notes: document.notes,
        createdAt: iso(document.createdAt),
        updatedAt: iso(document.updatedAt),
        attachments: (attachmentsOf.get(`document:${document.id}`) ?? []).map(attachmentOf),
      })),
    };
  };

  // Not validated against `dataExportSchema`: the export never fails, even for rows past the create
  // limits (a computed fuel price, data edited by hand). The import rejects them with the field path.
  const document: DataExport = {
    formatVersion: DATA_EXPORT_FORMAT_VERSION,
    appVersion,
    exportedAt: iso(exportedAt),
    settings: {
      currency: settings.currency,
      distanceUnit: settings.distanceUnit,
      volumeUnit: settings.volumeUnit,
      locale: settings.locale,
      timezone: settings.timezone,
      odometerReminderWeekday: settings.odometerReminderWeekday,
      reminderHour: settings.reminderHour,
    },
    notificationChannels: rows.notificationChannels.map(channelOf),
    vehicles: rows.vehicles.map(vehicleOf),
  };
  return { document, files };
}
