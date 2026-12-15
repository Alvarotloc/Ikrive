# Explore: export/import and local DataSource (recurring-expenses-api)

**Main risk:** every exported entity is `createXSchema.required().extend(...)`. `.required()` drops `optional` and `default` (zod 4.6.7, `specs/data-import-strict-schemas/design.md:45`). If the recurrence fields go into `createExpenseSchema`, an old zip without them **would fail**. They must be added after `.required()`, in `.extend({...})`, with `.nullable().default(null)` or `.optional()`.

No previous feature has added a column to an entity that is already exported (the past cases were new arrays; `0011_user_disabled_at` is on `user`, which is not exported). This is the first case.

## 1. Export/import zip
- `packages/shared/src/schemas/data-export.ts`:
  - `:20` `DATA_EXPORT_FORMAT_VERSION = 1`.
  - `:137-145` `dataExportObjectSchema` (`data.json` is the manifest).
  - `:79-81` `expenseExportSchema = createExpenseSchema.required().extend({ id, createdAt, updatedAt })`.
  - `:101-104` precedent: `expenses: z.array(...).default([])`.
  - `:153-232` `checkIntegrity`: unique ids and in-vehicle references (style of `scheduleId` `:210-212`). A source→copy link would need a check here.
- `packages/shared/src/schemas/expenses.ts:6-13` `expenseFieldsSchema`; `expenseSchema` `:23-33`.
- Precedent for `intervalMonths`: `schemas/schedules.ts` (`scheduleFieldsSchema`, `hasScheduleInterval` used in `data-export.ts:39-42`).
- `packages/shared/src/domain/data-export-builder.ts`:
  - `:57` `DataExportExpenseRow`, `:85` input rows, `:156` groupBy.
  - **`:252-261` maps each field explicitly**, so new fields must be added here.
- `packages/shared/src/data-export-zip.ts`: fflate writer used by local mode.
- API export: `apps/api/src/modules/data-export/repository.ts:68-73,122`, `service.ts` (yazl).
- API import: `apps/api/src/modules/data-import/service.ts`:
  - `:75-101` `parseDocument` (400 if `formatVersion !== 1`).
  - `:108` `buildPlan` with old→new maps; expenses at `:245-256`. A source link would be remapped like `scheduleId`.
  - `data-import/repository.ts:32,117-133`.
- Tests (no stored fixtures; old zips are built by removing keys):
  - `apps/api/test/data-import.test.ts:964-980` (v1 without expenses), `:1063-1069`.
  - `packages/shared/src/schemas/data-export.test.ts`: `:236`, `:245` (defaults), `:209`, `:226`, `:337`, `:573`.
  - `data-export-builder.test.ts`, `apps/api/test/data-export.test.ts`, `e2e/tests/data-portability.spec.ts`.

## 2. Local DataSource
- `apps/web/src/lib/data-source/types.ts:79` `DataSource`; expenses `:107-112`; `dataPortability` `:209-211`.
- `http.ts:111-117`.
- `local/expenses.ts`:
  - `:10` `ExpenseRow`.
  - `:19` `listExpenses` (reused by stats, data-export, csv-import).
  - `:45` `localExpenses` (create `:58`, update `:65-70`).
- `local/index.ts:64` registration. **Local import is not implemented (501)**, so only export matters.
- Local export: `local/data-export.ts:93-98` (`getTableColumns(expenses)`, so new columns come through automatically) and `:140`.
- Migrations: `local/migrations.ts` bundles `packages/db/migrations` with `import.meta.glob`; `pnpm db:generate` is enough. Sync checked by `local/database.test.ts:37,113`.
- Local tests:
  - `local-data-source.test.ts`: `:507` CRUD, `:570` invalid/future, `:163-176` cascade.
  - `local-export.test.ts`: `:107`, `:176`.

## 3. Pattern
- `specs/vehicle-expenses-api/design.md:21-35` (file table by layer), `:116-121` (export/import).
- Commits: `052a7c1`, `5686f22`, `2fdbecc`, `48cded0`.
- `specs/data-import-strict-schemas/design.md:26-55,85-101`: the `.required()` rule; a tolerant mode keyed on `appVersion` was rejected.

Suggested sequence:
1. Migration `0018`.
2. Fields in `expenseFieldsSchema`/`expenseSchema`.
3. Export: `.extend()` with a default after `.required()`.
4. Link in `checkIntegrity` + remap in `buildPlan`.
5. Explicit mapping in the builder.
6. `formatVersion` stays at 1.
7. Tests "imports a v1 zip without recurrence fields" (copy of `data-import.test.ts:964`) and a shared schema test.
