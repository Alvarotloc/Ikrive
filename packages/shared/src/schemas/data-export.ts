import { z } from 'zod';
import { attachmentExportPath, photoExportPath } from '../domain/data-export';
import { attachmentFileNameSchema } from '../domain/files';
import { fuelEnergyIssue } from '../domain/fuel';
import {
  ATTACHMENT_MIME_TYPES,
  FUEL_ENERGIES,
  type NotificationChannelType,
  ODOMETER_SOURCES,
} from '../enums';
import { createVehicleDocumentSchema } from './documents';
import { expenseFieldsSchema, recurrenceMonthsSchema } from './expenses';
import { fuelLogFieldsSchema } from './fuel-logs';
import { createMaintenanceRecordSchema } from './maintenance';
import {
  appriseConfigSchema,
  emailConfigSchema,
  gotifyConfigSchema,
  ntfyConfigSchema,
  webhookConfigSchema,
} from './notification-channels';
import { hasScheduleInterval, SCHEDULE_INTERVAL_REQUIRED, scheduleFieldsSchema } from './schedules';
import { userSettingsSchema } from './settings';
import { createOdometerReadingSchema, isoDateSchema, vehicleFieldsSchema } from './vehicles';

/** Version of the `data.json` format inside the export zip. Bump it on breaking changes. */
export const DATA_EXPORT_FORMAT_VERSION = 1;

/**
 * Opaque reference local to the document (the database UUID). Restricted to a safe charset because
 * it is also part of the file paths inside the zip.
 */
const exportIdSchema = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
const timestampSchema = z.iso.datetime();

// Each entity is its create fields (`.required()`: every key present, same limits, formats and
// normalisation) plus the fields only the export has. No limits of its own: they live in the create
// schemas, so the import cannot accept what the forms reject.

const odometerReadingExportSchema = createOdometerReadingSchema.extend({
  id: exportIdSchema,
  source: z.enum(ODOMETER_SOURCES),
  createdAt: timestampSchema,
});

const maintenanceScheduleExportSchema = scheduleFieldsSchema
  .required()
  .extend({ id: exportIdSchema, createdAt: timestampSchema, updatedAt: timestampSchema })
  .refine(hasScheduleInterval, { path: ['intervalMonths'], message: SCHEDULE_INTERVAL_REQUIRED });

const attachmentExportSchema = z.object({
  id: exportIdSchema,
  originalName: attachmentFileNameSchema,
  mimeType: z.enum(ATTACHMENT_MIME_TYPES),
  /** Bytes. The import caps each file to `MAX_UPLOAD_MB`, like a normal upload. */
  size: z.number().int().min(0),
  /** Hex SHA-256 of the contents. */
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  /** Path of the file inside the zip: `attachmentExportPath(id, mimeType)`. */
  path: z.string(),
  createdAt: timestampSchema,
});

const maintenanceRecordExportSchema = createMaintenanceRecordSchema.required().extend({
  id: exportIdSchema,
  /** `id` of a reading of the same vehicle. */
  odometerReadingId: exportIdSchema.nullable(),
  /** `id` of a schedule of the same vehicle. */
  scheduleId: exportIdSchema.nullable(),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
  attachments: z.array(attachmentExportSchema),
});

/**
 * Both prices are stored, so both are required (the create schema computes the missing one). The energy
 * goes after `.required()` (it would make it mandatory): a log of an export made before it existed is
 * read as `null`, the default energy of its vehicle. The export always writes the stored one.
 */
const fuelLogExportSchema = fuelLogFieldsSchema.required().extend({
  id: exportIdSchema,
  energy: z.enum(FUEL_ENERGIES).nullable().default(null),
  /** `id` of a reading of the same vehicle. */
  odometerReadingId: exportIdSchema.nullable(),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
});

/**
 * The recurrence fields go after `.required()` (it would drop their defaults): an expense of an
 * export made before recurring expenses is read as not recurring. `recurrenceLastDate` is the
 * watermark, restored as is so the job does not create again what the series already generated.
 */
const expenseExportSchema = expenseFieldsSchema
  .required()
  .extend({
    id: exportIdSchema,
    recurrenceMonths: recurrenceMonthsSchema.nullable().default(null),
    recurrenceEndDate: isoDateSchema.nullable().default(null),
    recurrenceLastDate: isoDateSchema.nullable().default(null),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .refine((expense) => expense.recurrenceEndDate === null || expense.recurrenceEndDate >= expense.date, {
    path: ['recurrenceEndDate'],
    message: 'The recurrence end date cannot be before the expense date',
  });

/** A vehicle document; its `status` is computed on read, so it is not exported. */
const documentExportSchema = createVehicleDocumentSchema.required().extend({
  id: exportIdSchema,
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
  attachments: z.array(attachmentExportSchema),
});

const vehicleExportSchema = vehicleFieldsSchema.required().extend({
  id: exportIdSchema,
  soldAt: isoDateSchema.nullable(),
  archivedAt: timestampSchema.nullable(),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
  /** Path of the photo inside the zip (`photoExportPath(id)`), or `null` without a photo. */
  photoPath: z.string().nullable(),
  odometerReadings: z.array(odometerReadingExportSchema),
  maintenanceSchedules: z.array(maintenanceScheduleExportSchema),
  maintenanceRecords: z.array(maintenanceRecordExportSchema),
  fuelLogs: z.array(fuelLogExportSchema),
  /** Added after the first v1 exports: a document without the key is read as having no expenses. */
  expenses: z.array(expenseExportSchema).default([]),
  /** Added after the first v1 exports: a document without the key is read as having no documents. */
  documents: z.array(documentExportSchema).default([]),
});

const channelFields = {
  enabled: z.boolean(),
  /** Whether the channel had a token; the token itself is never exported. */
  hasToken: z.boolean(),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
};

/**
 * Config of each channel type as created, without `token`: unknown keys (a stray `token`) are
 * stripped by `parse`. The builder exports exactly the keys of these shapes. A gotify channel
 * always needs a token, so the import skips it.
 */
export const channelExportConfigSchemas = {
  ntfy: ntfyConfigSchema.omit({ token: true }),
  gotify: gotifyConfigSchema.omit({ token: true }),
  apprise: appriseConfigSchema,
  webhook: webhookConfigSchema.omit({ token: true }),
  email: emailConfigSchema,
} as const satisfies Record<NotificationChannelType, z.ZodObject>;

const notificationChannelExportSchema = z.discriminatedUnion('type', [
  z.object({ ...channelFields, type: z.literal('ntfy'), config: channelExportConfigSchemas.ntfy }),
  z.object({ ...channelFields, type: z.literal('gotify'), config: channelExportConfigSchemas.gotify }),
  z.object({ ...channelFields, type: z.literal('apprise'), config: channelExportConfigSchemas.apprise }),
  z.object({ ...channelFields, type: z.literal('webhook'), config: channelExportConfigSchemas.webhook }),
  z.object({ ...channelFields, type: z.literal('email'), config: channelExportConfigSchemas.email }),
]);

type DataExportShape = z.infer<typeof dataExportObjectSchema>;
type AttachmentExportShape = z.infer<typeof attachmentExportSchema>;

const dataExportObjectSchema = z.object({
  formatVersion: z.literal(DATA_EXPORT_FORMAT_VERSION),
  /** Version of Ikrive that generated the export. */
  appVersion: z.string().min(1),
  exportedAt: timestampSchema,
  settings: userSettingsSchema,
  notificationChannels: z.array(notificationChannelExportSchema),
  vehicles: z.array(vehicleExportSchema),
});

/**
 * Integrity of the document: unique ids per collection, internal references resolvable inside the
 * same vehicle, every reading linked at most once, energies the vehicle admits, and file paths equal to the generated ones (so
 * `../`, absolute paths or foreign ids are rejected by construction).
 */
function checkIntegrity(document: DataExportShape, ctx: z.RefinementCtx) {
  const seen = {
    vehicles: new Set<string>(),
    odometerReadings: new Set<string>(),
    maintenanceSchedules: new Set<string>(),
    maintenanceRecords: new Set<string>(),
    fuelLogs: new Set<string>(),
    expenses: new Set<string>(),
    documents: new Set<string>(),
    attachments: new Set<string>(),
  };
  const linkedReadings = new Set<string>();
  const issue = (message: string, path: (string | number)[]) =>
    ctx.addIssue({ code: 'custom', message, path });
  const unique = (collection: keyof typeof seen, id: string, path: (string | number)[]) => {
    if (seen[collection].has(id)) issue(`Duplicate id in ${collection}`, [...path, 'id']);
    seen[collection].add(id);
  };
  /** Attachment ids are unique across records and documents, and their paths are the generated ones. */
  const checkAttachments = (attachments: readonly AttachmentExportShape[], path: (string | number)[]) => {
    attachments.forEach((attachment, a) => {
      const attachmentPath = [...path, 'attachments', a];
      unique('attachments', attachment.id, attachmentPath);
      if (attachment.path !== attachmentExportPath(attachment.id, attachment.mimeType)) {
        issue('Invalid attachment path', [...attachmentPath, 'path']);
      }
    });
  };
  const linkReading = (readings: Set<string>, readingId: string | null, path: (string | number)[]) => {
    if (readingId === null) return;
    if (!readings.has(readingId)) issue('Unknown odometer reading', [...path, 'odometerReadingId']);
    else if (linkedReadings.has(readingId))
      issue('Odometer reading linked twice', [...path, 'odometerReadingId']);
    linkedReadings.add(readingId);
  };

  document.vehicles.forEach((vehicle, v) => {
    const base = ['vehicles', v];
    unique('vehicles', vehicle.id, base);
    if (vehicle.photoPath !== null && vehicle.photoPath !== photoExportPath(vehicle.id)) {
      issue('Invalid photo path', [...base, 'photoPath']);
    }

    const readings = new Set<string>();
    vehicle.odometerReadings.forEach((reading, i) => {
      unique('odometerReadings', reading.id, [...base, 'odometerReadings', i]);
      readings.add(reading.id);
    });
    const schedules = new Set<string>();
    vehicle.maintenanceSchedules.forEach((schedule, i) => {
      unique('maintenanceSchedules', schedule.id, [...base, 'maintenanceSchedules', i]);
      schedules.add(schedule.id);
    });

    vehicle.maintenanceRecords.forEach((record, i) => {
      const path = [...base, 'maintenanceRecords', i];
      unique('maintenanceRecords', record.id, path);
      if (record.scheduleId !== null && !schedules.has(record.scheduleId)) {
        issue('Unknown maintenance schedule', [...path, 'scheduleId']);
      }
      linkReading(readings, record.odometerReadingId, path);
      checkAttachments(record.attachments, path);
    });

    vehicle.fuelLogs.forEach((fuelLog, i) => {
      const path = [...base, 'fuelLogs', i];
      unique('fuelLogs', fuelLog.id, path);
      linkReading(readings, fuelLog.odometerReadingId, path);
      const energyIssue = fuelEnergyIssue(vehicle.fuelType, fuelLog.energy ?? undefined);
      if (energyIssue) issue(energyIssue.message, [...path, energyIssue.path]);
    });

    vehicle.expenses.forEach((expense, i) => {
      unique('expenses', expense.id, [...base, 'expenses', i]);
    });

    vehicle.documents.forEach((document, i) => {
      const path = [...base, 'documents', i];
      unique('documents', document.id, path);
      checkAttachments(document.attachments, path);
    });
  });
}

/** `data.json` of the export zip (format v1). The import validates the uploaded file against it. */
export const dataExportSchema = dataExportObjectSchema.superRefine(checkIntegrity);
export type DataExport = z.infer<typeof dataExportSchema>;
export type DataExportVehicle = DataExport['vehicles'][number];
export type DataExportMaintenanceRecord = DataExportVehicle['maintenanceRecords'][number];
export type DataExportAttachment = DataExportMaintenanceRecord['attachments'][number];
export type DataExportDocument = DataExportVehicle['documents'][number];
export type DataExportNotificationChannel = DataExport['notificationChannels'][number];
