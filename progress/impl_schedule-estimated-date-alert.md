# Impl — schedule-estimated-date-alert

## Cambios por archivo

| Archivo | Cambio |
|---|---|
| `packages/shared/src/domain/schedules.ts` | `ScheduleDue.dueSoonByEstimate`; `computeScheduleDue` añade el umbral por estimación (`today >= estimada − warnDays`) solo para `due_soon`; `dueSoonByEstimate = due_soon && !soonByMonths && !soonByDistance`. JSDoc de la función y de `status` actualizados. |
| `packages/shared/src/schemas/schedules.ts` | `dueSoonByEstimate: z.boolean()` en `maintenanceScheduleSchema` (OpenAPI lo recoge solo). |
| `packages/shared/src/domain/schedules.test.ts` | 3 tests nuevos, `ignores the estimated date for the status` reescrito, `dueSoonByEstimate: false` en los `toEqual`. |
| `apps/api/test/schedules.test.ts` | `returns the computed due fields`: la regla estimada a `today + 30` pasa a `due_soon` / `dueSoonByEstimate: true`; tras `warnDistance: 4000`, `false`. También `dueSoonByEstimate: false` en el `toEqual` de `creates, lists, reads, updates and deletes schedules` (línea 82), que compara el objeto entero. |
| `apps/api/test/reminders.test.ts` | Test nuevo de dedupe en `describe('deduplication')`; `bounded readings…` ampliado con regla solo por estimación. |
| `apps/web/src/lib/data-source/local/local-notifications.test.ts` | Test nuevo de aviso local único. |
| `apps/web/src/lib/data-source/local/local-data-source.test.ts` | Test nuevo de listado con `dueSoonByEstimate`. |
| `apps/web/src/features/schedules/schedules-section.tsx` | Línea `text-sm break-words text-muted-foreground` con `schedules.dueSoonByEstimate` bajo «Vence» cuando `dueSoonByEstimate`. |
| `apps/web/src/i18n/locales/{es,en}.json` | Clave `schedules.dueSoonByEstimate`. |
| `apps/web/src/features/schedules/schedules-section.test.tsx`, `apps/web/src/i18n/locales.test.ts` | Tests nuevos de UI y textos. |
| Fixtures web (`maintenance-form.test.tsx`, `add-to-calendar.test.tsx`, `form.test.ts`, `schedule-form.test.tsx`, `schedules.test.ts`, `schedules-section.test.tsx`) | `dueSoonByEstimate: false`. `calendar.test.ts` no construye `MaintenanceSchedule`: sin cambios. |
| `docs/PLAN.md`, `specs/maintenance-schedules-api/{requirements,design}.md`, `specs/in-app-notifications/design.md` | Notas de sustitución apuntando a este spec. |
| `CHANGELOG.md` | Entrada `Changed` en `[Unreleased]`. |

Sin cambios de código en API ni en el modo local (consumen `computeScheduleDue`), sin cambios de BD.

## Trazabilidad

| R | Test |
|---|---|
| R1 | `packages/shared/src/domain/schedules.test.ts` › `marks due_soon by the estimated date within warnDays`; `apps/api/test/schedules.test.ts` › `returns the computed due fields` |
| R2 | `packages/shared/src/domain/schedules.test.ts` › `warns by an estimated date that has passed but never marks it overdue` |
| R3 | `packages/shared/src/domain/schedules.test.ts` › `keeps the status without enough data to estimate` (+ los tests previos `marks due_soon within the warning thresholds`, `marks overdue by date and by distance`, sin cambios) |
| R4 | `packages/shared/src/domain/schedules.test.ts` › `reports dueSoonByEstimate only when the estimate is the only cause`, `marks due_soon by the estimated date within warnDays` |
| R5 | `apps/api/test/reminders.test.ts` › `bounded readings give the same due status as the full history` |
| R6 | `apps/api/test/schedules.test.ts` › `returns the computed due fields`, `creates, lists, reads, updates and deletes schedules` (`toEqual` con el campo) |
| R7 | `apps/api/test/reminders.test.ts` › `deduplication` › `notifies an estimated due soon once, also when the distance warning arrives` |
| R8 | ídem (segunda pasada con umbral por distancia → `created: 0`; luego `overdue` → 1) |
| R9 | `apps/web/src/lib/data-source/local/local-notifications.test.ts` › `stores an estimated due soon reminder once, also when the distance warning arrives` |
| R10 | ídem (segunda pasada → 0, una sola fila) |
| R11 | `apps/web/src/lib/data-source/local/local-data-source.test.ts` › `lists schedules due soon by the estimated date` |
| R12 | `apps/web/src/features/schedules/schedules-section.test.tsx` › `explains a due soon by the estimated date`; `apps/web/src/i18n/locales.test.ts` › `defines the estimated due soon text` |
| R13 | `apps/web/src/features/schedules/schedules-section.test.tsx` › `explains a due soon by the estimated date` (fila `due_soon` con `false` y fila `ok` sin el texto) |
| R14 | `pnpm harness --full` (abajo) |

## `pnpm harness --full`

```
[OK]    131 features: 118 done, 12 pending, 0 spec_ready, 0 blocked
[OK]    Feature activa: #119 schedule-estimated-date-alert (in_progress)
[OK]    Rama actual: feat/schedule-estimated-date-alert
[OK]    pnpm lint
[OK]    pnpm typecheck
e2e              2 files,    6 tests passed
packages/shared 46 files,  375 tests passed
packages/db      1 file,     3 tests passed
apps/api        61 files,  931 tests passed
apps/web       138 files, 1082 tests passed
[OK]    pnpm test
[OK]    Arnés en verde.
```

## Revisión visual

Build de producción (`pnpm build`) servido por `apps/api/dist/server.js` en el puerto 3211 con un `DATA_DIR` del scratchpad (el 5173 estaba ocupado por otro proceso, así que no se usó `pnpm dev`). Datos: 100 km/día, regla «Neumáticos» solo por estimación (`due_soon`, `dueSoonByEstimate: true`), «ITV» próxima por meses y «Cambio de aceite» al día. Solo la fila de Neumáticos muestra la línea.

- Claro: `/tmp/claude-1000/s/403932482221/scratchpad/estalert-FJQwy9/shots/light.png`
- Oscuro: `/tmp/claude-1000/s/403932482221/scratchpad/estalert-FJQwy9/shots/dark.png`
- Móvil (390 px): `/tmp/claude-1000/s/403932482221/scratchpad/estalert-FJQwy9/shots/mobile.png`

Servidor parado por PID tras las capturas.

## Desviaciones

- T6: el test escribe las lecturas directamente en `odometer_readings` (como `bounded readings…`) y fija `lastDoneDate: '2026-08-23'` para que la clave sea determinista; la segunda pasada es en 2026-10-25, como pide la task. Valores los de la task.
- T8: la segunda pasada local es en 2026-10-23 (no domingo) para que el recordatorio semanal de km no se mezcle en el recuento; la lectura de 13 600 se data ese día.
- T5: además del test indicado, se añadió `dueSoonByEstimate: false` al `toEqual` completo de `creates, lists, reads, updates and deletes schedules` en el mismo archivo, que si no fallaba.
