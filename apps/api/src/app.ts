import { join } from 'node:path';
import helmet from '@fastify/helmet';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import { and, eq, notExists } from 'drizzle-orm';
import Fastify from 'fastify';
import { serializerCompiler, validatorCompiler, type ZodTypeProvider } from 'fastify-type-provider-zod';
import { createAuth } from './auth';
import type { Config } from './config';
import type { Db } from './db/client';
import { account, user } from './db/schema';
import type { BackupSettings } from './lib/backup';
import { isLocalBaseUrl } from './lib/base-url';
import { isApiRequest, isApiRoute } from './lib/http';
import { type LogStream, loggerOptions } from './lib/logging';
import { createMailer } from './lib/mailer';
import { swaggerOptions } from './lib/openapi';
import { createFileStorage } from './lib/storage';
import { APP_VERSION } from './lib/version';
import { adminRoutes } from './modules/admin/routes';
import { createAdminUsersRepository } from './modules/admin-users/repository';
import { adminUsersRoutes } from './modules/admin-users/routes';
import { createAdminUsersService } from './modules/admin-users/service';
import { createApiTokensRepository } from './modules/api-tokens/repository';
import { apiTokensRoutes } from './modules/api-tokens/routes';
import { createApiTokensService } from './modules/api-tokens/service';
import { createAttachmentsRepository } from './modules/attachments/repository';
import { attachmentsRoutes } from './modules/attachments/routes';
import { createAttachmentsService } from './modules/attachments/service';
import { authConfigRoutes } from './modules/auth-config/routes';
import { createCalendarRepository } from './modules/calendar/repository';
import { calendarFeedRoutes, calendarFeedSettingsRoutes } from './modules/calendar/routes';
import { createCalendarService } from './modules/calendar/service';
import { clientConfigRoutes } from './modules/client-config/routes';
import { createCsvImportRepository } from './modules/csv-import/repository';
import { csvImportRoutes } from './modules/csv-import/routes';
import { createCsvImportService } from './modules/csv-import/service';
import { createDataExportRepository } from './modules/data-export/repository';
import { dataExportRoutes } from './modules/data-export/routes';
import { createDataExportService } from './modules/data-export/service';
import { createDataImportRepository } from './modules/data-import/repository';
import { dataImportRoutes } from './modules/data-import/routes';
import { createDataImportService } from './modules/data-import/service';
import { createDocumentsRepository } from './modules/documents/repository';
import { documentsRoutes } from './modules/documents/routes';
import { createDocumentsService } from './modules/documents/service';
import { createExpensesRepository } from './modules/expenses/repository';
import { expensesRoutes } from './modules/expenses/routes';
import { createExpensesService } from './modules/expenses/service';
import { createFuelLogsRepository } from './modules/fuel-logs/repository';
import { fuelLogsRoutes } from './modules/fuel-logs/routes';
import { createFuelLogsService } from './modules/fuel-logs/service';
import { healthRoutes } from './modules/health/routes';
import { createMaintenanceRepository } from './modules/maintenance/repository';
import { maintenanceRoutes } from './modules/maintenance/routes';
import { createMaintenanceService } from './modules/maintenance/service';
import { meRoutes } from './modules/me/routes';
import { createNotificationDispatcher } from './modules/notification-channels/dispatcher';
import { createNotificationChannelsRepository } from './modules/notification-channels/repository';
import { notificationChannelsRoutes } from './modules/notification-channels/routes';
import { createNotificationChannelsService } from './modules/notification-channels/service';
import { createNotificationsRepository } from './modules/notifications/repository';
import { notificationsRoutes } from './modules/notifications/routes';
import { createNotificationsService } from './modules/notifications/service';
import { openapiRoutes } from './modules/openapi/routes';
import { createReportSharesRepository } from './modules/report-shares/repository';
import { publicReportRoutes, reportSharesRoutes } from './modules/report-shares/routes';
import { createReportSharesService } from './modules/report-shares/service';
import { reportsRoutes } from './modules/reports/routes';
import { createReportsService } from './modules/reports/service';
import { createSchedulesRepository } from './modules/schedules/repository';
import { schedulesRoutes } from './modules/schedules/routes';
import { createSchedulesService } from './modules/schedules/service';
import { createSettingsRepository } from './modules/settings/repository';
import { settingsRoutes } from './modules/settings/routes';
import { createSettingsService } from './modules/settings/service';
import { statsRoutes } from './modules/stats/routes';
import { createStatsService } from './modules/stats/service';
import { createVehiclesRepository } from './modules/vehicles/repository';
import { vehiclesRoutes } from './modules/vehicles/routes';
import { createVehiclesService } from './modules/vehicles/service';
import { createOidcDiscovery, describeFailure } from './oidc/discovery';
import { OIDC_PATHS } from './oidc/plugin';
import { createTurn } from './oidc/turn';
import { createPasswordReset } from './password-reset/service';
import authPlugin from './plugins/auth';
import corsPlugin from './plugins/cors';
import errorsPlugin, { problem } from './plugins/errors';
import staticSpa from './plugins/static-spa';

export interface AppDeps {
  config: Config;
  db: Db;
  /** HTTP client for the notification channels and the OIDC provider; tests replace it so nothing reaches the network. */
  fetch?: typeof globalThis.fetch;
  /** Log destination; tests pass one to inspect the logs (otherwise logging is off under `test`). */
  logStream?: LogStream;
}

export async function buildApp({ config, db, fetch = globalThis.fetch, logStream }: AppDeps) {
  const app = Fastify({
    logger: config.NODE_ENV === 'test' && !logStream ? false : loggerOptions(config.LOG_LEVEL, logStream),
    trustProxy: true,
  }).withTypeProvider<ZodTypeProvider>();

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  await app.register(errorsPlugin);
  await app.register(helmet, {
    // The SPA is served from the same origin; keep CSP strict but allow inline styles used by UI libs.
    contentSecurityPolicy: {
      directives: { 'style-src': ["'self'", "'unsafe-inline'"], 'img-src': ["'self'", 'data:', 'blob:'] },
    },
  });
  // Before the rate limit, so a 429 for an allowed origin also carries CORS and the app can read it.
  await app.register(corsPlugin, { origins: config.TRUSTED_ORIGINS });
  // Only the API is rate limited: SPA static files and the client-route fallback are free,
  // otherwise a few full page loads would exhaust the budget and the app would get 429s. By the matched
  // route: the URL can be written in many ways (`/%61pi/`) that reach the same endpoint.
  await app.register(rateLimit, {
    max: 300,
    timeWindow: '1 minute',
    allowList: (request) => !isApiRoute(request),
  });
  await app.register(multipart, { limits: { fileSize: config.MAX_UPLOAD_MB * 1024 * 1024, files: 1 } });
  // Before every route (Better Auth bridge included): its `onRoute` hook collects them for the OpenAPI document.
  await app.register(swagger, swaggerOptions(APP_VERSION));

  /** Better Auth inserts the user and then its account: without the second, the user could never sign in. */
  function deleteUserWithoutAccount(userId: string) {
    const accounts = db.select({ id: account.id }).from(account).where(eq(account.userId, userId));
    try {
      db.delete(user)
        .where(and(eq(user.id, userId), notExists(accounts)))
        .run();
    } catch (error) {
      app.log.error({ reason: describeFailure(error) }, 'A user without an account could not be deleted');
    }
  }
  const turn = config.OIDC && createTurn(deleteUserWithoutAccount);
  const oidc = config.OIDC && {
    config: config.OIDC,
    discovery: createOidcDiscovery({ issuerUrl: config.OIDC.issuerUrl, fetch, log: app.log }),
    fetch,
    log: app.log,
    takeTurn: turn?.take,
    newUserId: turn?.newUserId,
  };
  // Not awaited: a provider that is down or hangs must not delay the start.
  void oidc?.discovery.refresh();
  // One for the password reset and the notification channels.
  const mailer = createMailer(config.SMTP);
  const passwordReset = createPasswordReset({ db, mailer, baseUrl: config.BASE_URL, log: app.log });
  const auth = createAuth(db, config, oidc, passwordReset);
  const apiTokensService = createApiTokensService(createApiTokensRepository(db));
  await app.register(authPlugin, {
    auth,
    apiTokens: apiTokensService,
    oidcPaths: oidc ? OIDC_PATHS : undefined,
    runTurn: turn?.run,
  });

  // Composition root: wire repositories -> services -> routes.
  const storage = createFileStorage(uploadsPath(config));
  const settingsService = createSettingsService(createSettingsRepository(db));
  const attachmentsRepo = createAttachmentsRepository(db);
  const vehiclesRepo = createVehiclesRepository(db);
  const maintenanceRepo = createMaintenanceRepository(db);
  const schedulesRepo = createSchedulesRepository(db);
  const fuelLogsRepo = createFuelLogsRepository(db);
  const expensesRepo = createExpensesRepository(db);
  const documentsRepo = createDocumentsRepository(db);
  const vehiclesService = createVehiclesService({
    repo: vehiclesRepo,
    storage,
    settings: settingsService,
    attachments: attachmentsRepo,
  });
  const maintenanceService = createMaintenanceService({
    repo: maintenanceRepo,
    vehicles: vehiclesRepo,
    settings: settingsService,
    attachments: attachmentsRepo,
    storage,
    schedules: schedulesRepo,
  });
  const fuelLogsService = createFuelLogsService({
    repo: fuelLogsRepo,
    vehicles: vehiclesRepo,
    settings: settingsService,
  });
  const expensesService = createExpensesService({
    repo: expensesRepo,
    vehicles: vehiclesRepo,
    settings: settingsService,
  });
  const documentsService = createDocumentsService({
    repo: documentsRepo,
    vehicles: vehiclesRepo,
    settings: settingsService,
    attachments: attachmentsRepo,
    storage,
  });
  const csvImportService = createCsvImportService({
    repo: createCsvImportRepository(db),
    vehicles: vehiclesRepo,
    fuelLogs: fuelLogsRepo,
    maintenance: maintenanceRepo,
    expenses: expensesRepo,
    settings: settingsService,
  });
  const statsService = createStatsService({
    vehicles: vehiclesRepo,
    fuelLogs: fuelLogsRepo,
    maintenance: maintenanceRepo,
    expenses: expensesRepo,
  });
  const reportsService = createReportsService({
    vehicles: vehiclesRepo,
    maintenance: maintenanceRepo,
    settings: settingsService,
    attachments: attachmentsRepo,
    storage,
    maxAnnexBytes: config.REPORT_MAX_ANNEX_MB * 1024 * 1024,
  });
  const reportSharesService = createReportSharesService({
    repo: createReportSharesRepository(db),
    vehicles: vehiclesRepo,
    reports: reportsService,
    baseUrl: config.BASE_URL,
  });
  const schedulesService = createSchedulesService({
    repo: schedulesRepo,
    vehicles: vehiclesRepo,
    settings: settingsService,
  });
  const calendarService = createCalendarService({
    repo: createCalendarRepository(db),
    schedules: schedulesRepo,
    vehicles: vehiclesRepo,
    settings: settingsService,
    baseUrl: config.BASE_URL,
  });
  const notificationsService = createNotificationsService(createNotificationsRepository(db));
  // Shared by the channels' test send and the admin job runs, so tests can replace `fetch` once.
  const dispatcher = createNotificationDispatcher({
    db,
    fetch,
    mailer,
    baseUrl: config.BASE_URL,
  });
  const notificationChannelsService = createNotificationChannelsService({
    repo: createNotificationChannelsRepository(db),
    dispatcher,
    emailEnabled: config.SMTP !== null,
  });
  const dataExportService = createDataExportService({
    repo: createDataExportRepository(db),
    settings: settingsService,
    storage,
    log: app.log,
  });
  const importMaxBytes = config.IMPORT_MAX_MB * MIB;
  const dataImportService = createDataImportService({
    repo: createDataImportRepository(db),
    settings: settingsService,
    storage,
    tmpDir: tmpPath(config),
    limits: {
      zipBytes: importMaxBytes,
      totalBytes: importMaxBytes,
      fileBytes: config.MAX_UPLOAD_MB * MIB,
      dataJsonBytes: 32 * MIB,
      entries: 50_000,
    },
    log: app.log,
  });
  const attachmentsService = createAttachmentsService({
    repo: attachmentsRepo,
    maintenance: maintenanceRepo,
    documents: documentsRepo,
    vehicles: vehiclesRepo,
    storage,
  });
  const adminUsersService = createAdminUsersService({
    repo: createAdminUsersRepository(db),
    storage,
    log: app.log,
  });

  await app.register(
    async (api) => {
      await api.register(healthRoutes);
      await api.register(authConfigRoutes, {
        oidc: oidc && { name: oidc.config.providerName, discovery: oidc.discovery },
        passwordReset: passwordReset !== null,
      });
      await api.register(clientConfigRoutes, {
        maxUploadMb: config.MAX_UPLOAD_MB,
        localBaseUrl: isLocalBaseUrl(config.BASE_URL),
        emailEnabled: config.SMTP !== null,
      });
      await api.register(meRoutes);
      await api.register(apiTokensRoutes, { service: apiTokensService });
      await api.register(dataExportRoutes, { service: dataExportService });
      await api.register(dataImportRoutes, { service: dataImportService });
      await api.register(settingsRoutes, { service: settingsService });
      await api.register(calendarFeedSettingsRoutes, { service: calendarService });
      await api.register(calendarFeedRoutes, { service: calendarService });
      await api.register(vehiclesRoutes, { service: vehiclesService });
      await api.register(maintenanceRoutes, { service: maintenanceService });
      await api.register(fuelLogsRoutes, { service: fuelLogsService });
      await api.register(expensesRoutes, { service: expensesService });
      await api.register(documentsRoutes, { service: documentsService });
      await api.register(csvImportRoutes, { service: csvImportService });
      await api.register(statsRoutes, { service: statsService });
      await api.register(reportsRoutes, { service: reportsService });
      await api.register(reportSharesRoutes, { service: reportSharesService });
      await api.register(publicReportRoutes, { service: reportSharesService });
      await api.register(schedulesRoutes, { service: schedulesService });
      await api.register(attachmentsRoutes, { service: attachmentsService, entityType: 'maintenance' });
      await api.register(attachmentsRoutes, { service: attachmentsService, entityType: 'document' });
      await api.register(notificationsRoutes, { service: notificationsService });
      await api.register(notificationChannelsRoutes, { service: notificationChannelsService });
      await api.register(adminRoutes, { db, dispatcher, backup: backupSettings(config) });
      await api.register(adminUsersRoutes, { service: adminUsersService });
      await api.register(openapiRoutes);
    },
    { prefix: '/api' },
  );

  const spaEnabled = Boolean(config.WEB_DIST_DIR);
  if (config.WEB_DIST_DIR) await app.register(staticSpa, { root: config.WEB_DIST_DIR });

  app.setNotFoundHandler((request, reply) => {
    if (spaEnabled && request.method === 'GET' && !isApiRequest(request.url)) {
      return reply.sendFile('index.html');
    }
    return reply
      .status(404)
      .type('application/problem+json')
      .send(problem(404, 'Not Found', { detail: `Route ${request.method} ${request.url} not found` }));
  });

  return app;
}

const MIB = 1024 * 1024;

export const databasePath = (config: Config) => join(config.DATA_DIR, 'ikrive.db');
export const uploadsPath = (config: Config) => join(config.DATA_DIR, 'uploads');
/** Backups of the instance (`DATA_DIR/backups`) and how many of them are kept. */
export const backupSettings = (config: Config): BackupSettings => ({
  dataDir: config.DATA_DIR,
  retention: config.BACKUP_RETENTION,
});
/** Temporary files of a request (an uploaded import zip), on the same volume as the uploads. */
export const tmpPath = (config: Config) => join(config.DATA_DIR, 'tmp');
