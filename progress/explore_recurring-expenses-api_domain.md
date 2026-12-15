# Explore: expenses domain and API (recurring-expenses-api)

## 1. Expenses domain
- **Table**: `packages/db/src/schema/expenses.ts:11-35`. Columns:
  - `id` (uuid), `vehicleId` (FK, cascade), `date` (YYYY-MM-DD)
  - `category` (enum), `title?`, `description?`, `cost` (real)
  - `createdAt`, `updatedAt`
  - Index `expenses_vehicle_id_date_idx` (vehicleId, date).
- **Categories**: `packages/shared/src/enums.ts:49` `EXPENSE_CATEGORIES = ['insurance','tax','tolls','parking','fines','other']`.
- **Migrations**: `packages/db/migrations/NNNN_snake_name.sql` + `meta/`. The last one is `0017_api_tokens`, so the next is `0018_<name>`.
  - `pnpm db:generate` runs drizzle-kit (with `--name`).
  - Config: `packages/db/drizzle.config.ts` (snake_case).
  - Applied by `runMigrations` (apps/api/src/db/client), `MIGRATIONS_FOLDER` in `packages/db/src/index.ts:13`.
- **Zod**: `packages/shared/src/schemas/expenses.ts`:
  - `expenseFieldsSchema` (l.6-13)
  - `createExpenseSchema` (l.15)
  - `updateExpenseSchema` = partial (l.19)
  - `expenseSchema` DTO (l.23-33)
  - `expenseParamsSchema` (l.36)
  - Tests: `expenses.test.ts`.
- **API**: `apps/api/src/modules/expenses/`
  - routes.ts:20-76: GET/POST `/vehicles/:id/expenses`, GET/PATCH/DELETE `/vehicles/:id/expenses/:expenseId`.
  - service.ts:
    - `toDto` l.13, `requireVehicle` l.21 (404 when not the owner).
    - **`validateDate` l.33-37 rejects future dates** (400) using `todayIn(settings.timezone)`.
  - repository.ts: `listByVehicle` (date desc, createdAt desc), find/create/update/delete.
  - Wiring: `apps/api/src/app.ts` l.168, 189, 206, 213, 302.
  - Other users of expenses:
    - data-export/repository.ts
    - data-import/service.ts and repository.ts
    - csv-import
    - stats/service.ts
    - `packages/shared/src/domain/data-export-builder.ts`
    - `schemas/data-export.ts`, `schemas/data-import.ts`
- **Attachments**: none for expenses (`ATTACHMENT_ENTITY_TYPES = ['maintenance','document']`, enums.ts:89).

## 2. Dates
- `packages/shared/src/domain/schedules.ts`:
  - `addDays` l.14.
  - `addMonths` l.22 (UTC, clamps to the end of the month). **Chaining it drifts** (31 Jan → 28 Feb → 28 Mar), so compute anchor + n·interval.
- `packages/shared/src/domain/dates.ts`: `todayIn(tz, now)` l.2, `hourIn` l.11.
- API timezone: `settings.get(userId).timezone`.
- Web: `todayIso()` in `apps/web/src/lib/format.ts:8`.

## 3. Tests
- `apps/api/test/expenses.test.ts`: CRUD l.44, invalid l.113, future dates l.148, ownership l.164, cascade l.210.
- Job templates:
  - `apps/api/test/reminders.test.ts`
  - `odometer-nudge.test.ts`
  - `admin-jobs.test.ts`
  - `job-cli.test.ts`
- `apps/api/test/helpers.ts`:
  - `createTestApp` (in-memory DB + migrations).
  - `signUp`.
  - `createTestDispatcher(db)`.

## 4. Web
- `apps/web/src/features/expenses/form.ts`:
  - `expenseFormSchema` l.10-16 (reuses `createExpenseSchema.shape`).
  - `defaultsFrom` l.24.
  - `formErrorFor` l.40-46 (400 → `expenses.errors.future`).
- `expense-form.tsx:34` `ExpenseFormDialog` (RHF + zodResolver l.69-70, submit l.89).
- `expenses-section.tsx:43` `ExpensesSection`:
  - "add" only when `vehicle.status === 'active'` (l.70).
  - Filter l.82, rows l.140-155.
  - Mounted in `apps/web/src/routes/_app/vehicles/$vehicleId/index.tsx:186`.
- Local DataSource:
  - `apps/web/src/lib/data-source/local/expenses.ts`
  - Interface: `types.ts:107-111`
  - HTTP: `http.ts`
- i18n: `"expenses"` block in `es.json:441-474` / `en.json:441`. Parity is checked by `locales.test.ts`.

## 5. Inactive vehicles and jobs
- `soldAt`, `archivedAt` in `packages/db/src/schema/vehicles.ts:33-34`.
- `activeVehicleFilter` in `apps/api/src/modules/vehicles/repository.ts:22` (shared with jobs), plus `activeUserFilter`.
- Examples:
  - `documents.listForActiveVehicles` (documents/repository.ts:55-70)
  - `schedules.listForActiveVehicles`
  - `vehicles.listActiveForOdometerNudge` (l.129-147)
- Jobs:
  - `JOB_NAMES` in `packages/shared/src/schemas/admin.ts:5` (summary l.38).
  - Registry: `apps/api/src/jobs/registry.ts:18-34` (admin + CLI).
  - Hourly croner (`REMINDERS_CRON` reminders.job.ts:22).
  - `atReminderTime`/`todayIn` l.28-39.
  - Started in `server.ts:32-39` behind `REMINDERS_ENABLED` (config.ts:59-60).
