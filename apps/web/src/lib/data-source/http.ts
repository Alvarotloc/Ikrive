import type {
  AdminUser,
  ApiToken,
  ApiTokenSecret,
  Attachment,
  AuthConfig,
  CalendarFeed,
  CalendarFeedSecret,
  ClientConfig,
  CsvImportSummary,
  DataImportSummary,
  Expense,
  FuelLog,
  MaintenanceRecord,
  MaintenanceSchedule,
  MaintenanceSpending,
  Me,
  Notification,
  NotificationChannel,
  NotificationChannelTestResult,
  NotificationList,
  OdometerReading,
  ReportShare,
  ReportShareSecret,
  UserSettings,
  Vehicle,
  VehicleDocument,
  VehicleStats,
} from '@ikrive/shared';
import { authConfigSchema } from '@ikrive/shared';
import { saleReportPath } from '@/features/reports/sale-report';
import { ApiError, api } from '../api-client';
import { apiFetch } from '../server';
import type { DataSource } from './types';

/** The multipart body of an upload: the API takes a single `file` part, with the file's name. */
const fileBody = (file: File) => {
  const body = new FormData();
  body.append('file', file);
  return body;
};

/** The multipart body of a CSV import: `options` (JSON) before `file`, so the API reads it first. */
const csvImportBody = (file: File, options: object) => {
  const body = new FormData();
  body.append('options', JSON.stringify(options));
  body.append('file', file);
  return body;
};

const attachmentsPath = (vehicleId: string, recordId: string) =>
  `/vehicles/${vehicleId}/maintenance/${recordId}/attachments`;

const documentAttachmentsPath = (vehicleId: string, documentId: string) =>
  `/vehicles/${vehicleId}/documents/${documentId}/attachments`;

/** The login of a server that offers neither OIDC nor resetting the password. */
const NO_AUTH_CONFIG: AuthConfig = { oidc: null, passwordReset: false };

const CALENDAR_FEED_PATH = '/settings/calendar-feed';

const API_TOKENS_PATH = '/me/api-tokens';

/**
 * A request to a Better Auth endpoint (`/api/auth/…`), which answers errors with `{ code?, message }` and not
 * with problem+json: the `ApiError` is built from the response status, so callers can tell a 503 apart.
 */
async function authRequest<T>(method: 'GET' | 'POST', path: string): Promise<T> {
  const response = await apiFetch(`/api/auth${path}`, { method });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { message?: unknown } | null;
    const title = typeof body?.message === 'string' ? body.message : response.statusText;
    throw new ApiError({ type: 'about:blank', title, status: response.status });
  }
  return (await response.json()) as T;
}

/** `DataSource` over the Ikrive API (same origin or a remote server, see `lib/server.ts`). */
export const httpDataSource: DataSource = {
  async me() {
    try {
      return await api.get<Me>('/me');
    } catch (error) {
      // No session: not an error for the app, which then shows the login.
      if (error instanceof ApiError && error.problem.status === 401) return null;
      throw error;
    }
  },
  config: () => api.get<ClientConfig>('/config'),
  settings: {
    get: () => api.get<UserSettings>('/settings'),
    update: (changes) => api.patch<UserSettings>('/settings', changes),
  },
  vehicles: {
    list: (status) => api.get<Vehicle[]>(`/vehicles?status=${status}`),
    get: (id) => api.get<Vehicle>(`/vehicles/${id}`),
    create: (input) => api.post<Vehicle>('/vehicles', input),
    update: (id, changes) => api.patch<Vehicle>(`/vehicles/${id}`, changes),
    remove: (id) => api.delete<void>(`/vehicles/${id}`),
    setPhoto: (id, file) => api.put<Vehicle>(`/vehicles/${id}/photo`, fileBody(file)),
    removePhoto: (id) => api.delete<Vehicle>(`/vehicles/${id}/photo`),
  },
  odometer: {
    list: (vehicleId) => api.get<OdometerReading[]>(`/vehicles/${vehicleId}/odometer`),
    add: (vehicleId, reading) => api.post<OdometerReading>(`/vehicles/${vehicleId}/odometer`, reading),
    remove: (vehicleId, readingId) => api.delete<void>(`/vehicles/${vehicleId}/odometer/${readingId}`),
  },
  fuelLogs: {
    list: (vehicleId) => api.get<FuelLog[]>(`/vehicles/${vehicleId}/fuel-logs`),
    create: (vehicleId, log) => api.post<FuelLog>(`/vehicles/${vehicleId}/fuel-logs`, log),
    update: (vehicleId, logId, changes) =>
      api.patch<FuelLog>(`/vehicles/${vehicleId}/fuel-logs/${logId}`, changes),
    remove: (vehicleId, logId) => api.delete<void>(`/vehicles/${vehicleId}/fuel-logs/${logId}`),
  },
  expenses: {
    list: (vehicleId) => api.get<Expense[]>(`/vehicles/${vehicleId}/expenses`),
    create: (vehicleId, expense) => api.post<Expense>(`/vehicles/${vehicleId}/expenses`, expense),
    update: (vehicleId, expenseId, changes) =>
      api.patch<Expense>(`/vehicles/${vehicleId}/expenses/${expenseId}`, changes),
    remove: (vehicleId, expenseId) => api.delete<void>(`/vehicles/${vehicleId}/expenses/${expenseId}`),
  },
  documents: {
    list: (vehicleId) => api.get<VehicleDocument[]>(`/vehicles/${vehicleId}/documents`),
    create: (vehicleId, document) => api.post<VehicleDocument>(`/vehicles/${vehicleId}/documents`, document),
    update: (vehicleId, documentId, changes) =>
      api.patch<VehicleDocument>(`/vehicles/${vehicleId}/documents/${documentId}`, changes),
    remove: (vehicleId, documentId) => api.delete<void>(`/vehicles/${vehicleId}/documents/${documentId}`),
  },
  maintenance: {
    list: (vehicleId) => api.get<MaintenanceRecord[]>(`/vehicles/${vehicleId}/maintenance`),
    spending: (vehicleId) => api.get<MaintenanceSpending>(`/vehicles/${vehicleId}/maintenance/spending`),
    create: (vehicleId, record) => api.post<MaintenanceRecord>(`/vehicles/${vehicleId}/maintenance`, record),
    update: (vehicleId, recordId, changes) =>
      api.patch<MaintenanceRecord>(`/vehicles/${vehicleId}/maintenance/${recordId}`, changes),
    remove: (vehicleId, recordId) => api.delete<void>(`/vehicles/${vehicleId}/maintenance/${recordId}`),
  },
  attachments: {
    list: (vehicleId, recordId) => api.get<Attachment[]>(attachmentsPath(vehicleId, recordId)),
    upload: (vehicleId, recordId, file) =>
      api.post<Attachment>(attachmentsPath(vehicleId, recordId), fileBody(file)),
    remove: (vehicleId, recordId, attachmentId) =>
      api.delete<void>(`${attachmentsPath(vehicleId, recordId)}/${attachmentId}`),
  },
  documentAttachments: {
    list: (vehicleId, documentId) => api.get<Attachment[]>(documentAttachmentsPath(vehicleId, documentId)),
    upload: (vehicleId, documentId, file) =>
      api.post<Attachment>(documentAttachmentsPath(vehicleId, documentId), fileBody(file)),
    remove: (vehicleId, documentId, attachmentId) =>
      api.delete<void>(`${documentAttachmentsPath(vehicleId, documentId)}/${attachmentId}`),
  },
  schedules: {
    list: (vehicleId) => api.get<MaintenanceSchedule[]>(`/vehicles/${vehicleId}/schedules`),
    create: (vehicleId, schedule) =>
      api.post<MaintenanceSchedule>(`/vehicles/${vehicleId}/schedules`, schedule),
    update: (vehicleId, scheduleId, changes) =>
      api.patch<MaintenanceSchedule>(`/vehicles/${vehicleId}/schedules/${scheduleId}`, changes),
    remove: (vehicleId, scheduleId) => api.delete<void>(`/vehicles/${vehicleId}/schedules/${scheduleId}`),
  },
  stats: {
    get: (vehicleId) => api.get<VehicleStats>(`/vehicles/${vehicleId}/stats`),
  },
  saleReport: {
    download: (vehicleId, options) => api.download(saleReportPath(vehicleId, options)),
  },
  reportShares: {
    list: (vehicleId) => api.get<ReportShare[]>(`/vehicles/${vehicleId}/report-shares`),
    create: (vehicleId, body) => api.post<ReportShareSecret>(`/vehicles/${vehicleId}/report-shares`, body),
    revoke: (vehicleId, shareId) => api.delete<void>(`/vehicles/${vehicleId}/report-shares/${shareId}`),
  },
  notifications: {
    list: () => api.get<NotificationList>('/notifications'),
    markRead: (id) => api.patch<Notification>(`/notifications/${id}/read`),
    markAllRead: () => api.post<void>('/notifications/read-all'),
  },
  notificationChannels: {
    list: () => api.get<NotificationChannel[]>('/notification-channels'),
    create: (channel) => api.post<NotificationChannel>('/notification-channels', channel),
    update: (id, changes) => api.patch<NotificationChannel>(`/notification-channels/${id}`, changes),
    remove: (id) => api.delete<void>(`/notification-channels/${id}`),
    test: (id) => api.post<NotificationChannelTestResult>(`/notification-channels/${id}/test`),
  },
  oidc: {
    async config() {
      try {
        const parsed = authConfigSchema.safeParse(await api.get<unknown>('/public/auth-config'));
        return parsed.success ? parsed.data : NO_AUTH_CONFIG;
      } catch (error) {
        // A server older than OIDC has no such endpoint: nothing to offer.
        if (error instanceof ApiError && error.problem.status === 404) return NO_AUTH_CONFIG;
        throw error;
      }
    },
    linked: async () =>
      (await authRequest<{ providerId: string }[]>('GET', '/list-accounts')).some(
        (account) => account.providerId === 'oidc',
      ),
    // No body nor `content-type`: the server fixes where the provider sends the user back.
    startLink: () => authRequest<{ url: string }>('POST', '/oidc/link'),
  },
  account: {
    hasPassword: async () =>
      (await authRequest<{ providerId: string }[]>('GET', '/list-accounts')).some(
        (account) => account.providerId === 'credential',
      ),
  },
  calendarFeed: {
    get: () => api.get<CalendarFeed>(CALENDAR_FEED_PATH),
    enable: () => api.post<CalendarFeedSecret>(CALENDAR_FEED_PATH),
    disable: () => api.delete<void>(CALENDAR_FEED_PATH),
  },
  apiTokens: {
    list: () => api.get<ApiToken[]>(API_TOKENS_PATH),
    create: (body) => api.post<ApiTokenSecret>(API_TOKENS_PATH, body),
    revoke: (id) => api.delete<void>(`${API_TOKENS_PATH}/${id}`),
  },
  csvImport: {
    import: (vehicleId, file, options = {}) =>
      api.post<CsvImportSummary>(`/vehicles/${vehicleId}/csv-import`, csvImportBody(file, options)),
  },
  dataPortability: {
    import: (file) => api.post<DataImportSummary>('/me/import', fileBody(file)),
    export: () => api.download('/me/export'),
  },
  adminUsers: {
    list: () => api.get<AdminUser[]>('/admin/users'),
    setRole: (id, role) => api.put<AdminUser>(`/admin/users/${id}/role`, { role }),
    disable: (id) => api.post<AdminUser>(`/admin/users/${id}/disable`),
    enable: (id) => api.post<AdminUser>(`/admin/users/${id}/enable`),
    remove: (id) => api.delete<void>(`/admin/users/${id}`),
  },
  files: {
    get: (url) => api.downloadUrl(url),
  },
};
