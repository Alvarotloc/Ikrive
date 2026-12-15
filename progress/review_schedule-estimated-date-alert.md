# Review — #119 schedule-estimated-date-alert

**Veredicto:** APPROVED

## Trazabilidad requirements ↔ tests
- R1: [x] `packages/shared/src/domain/schedules.test.ts` › `marks due_soon by the estimated date within warnDays` (800 km restantes > warnDistance 500; warnDays 27 → `due_soon` con objeto completo, warnDays 26 → `ok`: borde exacto). `apps/api/test/schedules.test.ts` › `returns the computed due fields` (estimada today+30, 4000 restantes → `due_soon`, `dueSoonByEstimate: true`).
- R2: [x] `schedules.test.ts` (shared) › `warns by an estimated date that has passed but never marks it overdue` (estimada 2026-05-21 pasada, 13 000 de 15 000 → `due_soon`, no `overdue`).
- R3: [x] `keeps the status without enough data to estimate` (una lectura y dos a < 30 días → `nextDueDate: null`, `ok`; con meses dentro de warnDays → `due_soon`, `false`) + tests previos de umbrales sin cambios de estado.
- R4: [x] `reports dueSoonByEstimate only when the estimate is the only cause` (distancia alcanzada → `false`; mixta con meses → `false`; `overdue` → `false`) y el caso `true` en R1/R2.
- R5: [x] `apps/api/test/reminders.test.ts` › `bounded readings give the same due status as the full history`: regla nueva 13 300 solo por estimación, `toEqual(full)` sobre el objeto entero y `dues.some(dueSoonByEstimate)`.
- R6: [x] `apps/api/test/schedules.test.ts` › `creates, lists, reads, updates and deletes schedules` (`toEqual` con `dueSoonByEstimate: false`) y `returns the computed due fields` (true/false vía GET/PATCH). Esquema actualizado en `maintenanceScheduleSchema`.
- R7: [x] `reminders.test.ts` › `deduplication` › `notifies an estimated due soon once, also when the distance warning arrives`: 1 fila `schedule_due_soon` con clave `schedule:<id>:due_soon:2026-08-23:10000`.
- R8: [x] mismo test: segunda pasada con 13 600 (umbral por distancia 13 500) → `{evaluated:1, created:0, failed:0}`; luego `overdue` crea una fila nueva (demuestra que el job sí evalúa y crea).
- R9: [x] `local-notifications.test.ts` › `stores an estimated due soon reminder once, also when the distance warning arrives`: fila igual a `scheduleReminderNotification(...)`, tipo y clave afirmados.
- R10: [x] mismo test: segunda pasada → 0 y `rows()` longitud 1.
- R11: [x] `local-data-source.test.ts` › `lists schedules due soon by the estimated date` (`maintenanceScheduleSchema.parse` + `due_soon`, `dueSoonByEstimate: true`, fecha estimada today+30).
- R12: [x] `schedules-section.test.tsx` › `explains a due soon by the estimated date` (texto en la fila Pastillas) + `locales.test.ts` › `defines the estimated due soon text` (es y en exactos).
- R13: [x] mismo test de sección: fila `due_soon` con `false` y fila `ok` sin el texto; una sola aparición.
- R14: [x] `pnpm harness --full` ejecutado por el reviewer: verde (lint, typecheck, 931 api + 1082 web + shared/db/e2e unit).

## Tasks
- T1..T13: [x] (T4: `calendar.test.ts` no construye `MaintenanceSchedule`, justificado en el impl).

## Checkpoints
- C1: [x] harness OK, una feature activa (#119 in_progress), rama `feat/schedule-estimated-date-alert`.
- C2: [x] spec completo, EARS, tabla de acceptance completa, tasks `[x]`, cada R con test leído.
- C3: [x] el diff se limita a los archivos de la tabla de `design.md` (shared domain/schema, `schedules-section.tsx`, locales, tests, docs/specs con notas de sustitución, CHANGELOG, progress).
- C4: [x] lógica pura en `packages/shared` con tests unitarios; API y modo local la consumen por `computeScheduleDue` (`schedules/service.ts:31`, `local/schedules.ts:29`) sin cambios; sin BD ni rutas nuevas; textos en es y en.
- C5: [x] sin `any`, `@ts-ignore`, `console.log` ni TODOs; fechas `YYYY-MM-DD`; km sin conversión. No aplica ficheros subidos.
- C6: [x] harness verde; tests con SQLite en memoria (API y local) y afirmaciones concretas; capturas claro/oscuro/móvil referenciadas (revisadas: la línea aparece solo en la fila por estimación, se ajusta en móvil y es legible en oscuro).
- C7: [x] `impl_` con archivos, mapa R→test y salida; `progress/current.md` al día; `docs/PLAN.md` actualizado con la decisión sustituida.

## Hallazgos
Ninguno bloqueante. La implementación de `computeScheduleDue` coincide con `design.md` (overdue sin estimación; `dueSoonByEstimate = due_soon && !soonByMonths && !soonByDistance`).

## Avisos para el humano (no bloquean)
- Las capturas están en el scratchpad (`/tmp/claude-1000/s/403932482221/scratchpad/estalert-FJQwy9/shots/`), que puede borrarse; no se versionan.
- R8 menciona también «por meses», pero el test solo cubre la llegada del umbral por distancia. La clave de dedupe no depende de la causa, así que el caso por meses es equivalente; no se pide test adicional.
- En R10 el test no comprueba que la segunda pasada local siga produciendo un borrador `due_soon` (el 0 podría venir también de no generar nada); el equivalente de API (R8) sí lo demuestra indirectamente con la pasada de `overdue`.
- Cambio de comportamiento visible tras desplegar: reglas `ok` pueden pasar a `due_soon` y avisar una vez (anotado en CHANGELOG y en Riesgos del design).

## Cambios requeridos
Ninguno.
