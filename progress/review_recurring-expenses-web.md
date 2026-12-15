# Review — #121 recurring-expenses-web

**Veredicto:** APPROVED

Revisado: `git diff main...HEAD` (solo spec + `feature_list.json` a `in_progress`), `git diff` completo sin commitear y el archivo nuevo `apps/web/src/features/expenses/recurrence-fields.tsx`. `pnpm harness --full` ejecutado por el reviewer: verde (shared 387, db 3, api 955, web 1125, lint y typecheck OK).

## Trazabilidad requirements ↔ tests
- R1: [x] `expense-form.test.tsx` › `shows the interval and end date only while recurring` (casilla desmarcada, campos ausentes; marcada → `12`, fin vacío, `min` = hoy; desmarcar/marcar conserva `3`)
- R2: [x] `expense-form.test.tsx` › `creates a recurring expense with its interval and end date` (cuerpo POST exacto con `recurrenceMonths: 6`, `recurrenceEndDate`); `form.test.ts` › `builds the create body…` (fin vacío → `null`)
- R3: [x] `expense-form.test.tsx` › `creates a non-recurring expense without recurrence fields` (cuerpo exacto sin claves, tras marcar y desmarcar)
- R4: [x] `expense-form.test.tsx` › `shows interval and end date errors without calling the API` (vacío y `121`: alert, `aria-invalid`, sin POST); `form.test.ts` › `rejects a blank or out-of-range interval…` (`0`,`121`,`1,5`,`doce`,`-3`)
- R5: [x] mismo test de componente (mensaje `recurrenceEnd`, `aria-invalid`, sin POST); `form.test.ts` › `rejects an end date before the expense date` (borde igual admitido)
- R6: [x] `expense-form.test.tsx` › `shows the end date error on a 400 on recurrenceEndDate` (mensaje en el fin, fecha no marcada, diálogo abierto)
- R7: [x] `expense-form.test.tsx` › `prefills a series…` (casilla marcada, `6`, `2027-12-31`); `form.test.ts` › `takes the recurrence of a series when editing`
- R8: [x] `expense-form.test.tsx` › `prefills a series and sends its recurrence with PATCH` (cuerpo exacto, fin vacío → `null`)
- R9: [x] `expense-form.test.tsx` › `stops a series with recurrenceMonths null` (cuerpo exacto con ambos `null`)
- R10: [x] `expense-form.test.tsx` › `prefills the form and sends every field with PATCH when editing` (cuerpo exacto sin claves, sin cambios); `form.test.ts` › `builds the update body without recurrence keys for a non-series`
- R11: [x] `expenses-section.test.tsx` › `shows the interval and next date of a recurring expense` (texto exacto con la fecha del DTO, svg `lucide-repeat` `aria-hidden`); `local-mode.test.tsx` › serie local
- R12: [x] `expenses-section.test.tsx` › `shows a series without a next date as ended` («Cada 1 mes · Sin más repeticiones»)
- R13: [x] `expenses-section.test.tsx` › `shows no recurrence on a non-recurring expense` (sin texto ni icono)
- R14: [x] `renew-form.test.tsx` › `shows an empty optional cost` (vacío, `inputmode=decimal`, sin campos del gasto)
- R15: [x] `renew-form.test.tsx` › `shows the expense fields with the proposed category and title only with a cost` (`tax`, título, casilla desmarcada, `12`, aviso, sin fin; al vaciar se ocultan)
- R16: [x] `packages/shared/src/domain/documents.test.ts` › `proposes an expense category for each document type` (los cuatro tipos); `documents/form.test.ts` › `proposes the category…`
- R17: [x] `renew-form.test.tsx` › `renews and then creates the expense with today's date` (orden PATCH→POST y cuerpos exactos) y `creates a recurring expense when ticked` (título vacío → `null`, `recurrenceMonths: 12`)
- R18: [x] `renew-form.test.tsx` › `sends only the new expiry date and keeps the previous files` (sin cambios); `documents/form.test.ts` › `has no expense when the cost is blank`
- R19: [x] `renew-form.test.tsx` › `rejects an invalid cost without calling the API` (tres alerts, tres `aria-invalid`, sin escrituras); `documents/form.test.ts` › `rejects an invalid cost, long title or interval…`
- R20: [x] `renew-form.test.tsx` › `creates no expense when renewing fails` (alert genérico, diálogo abierto, solo el PATCH: ni POST de gasto ni subida)
- R21: [x] `renew-form.test.tsx` › `keeps the renewal and points to Expenses when the expense fails` (toast de aviso, archivo subido, diálogo cerrado, orden de escrituras)
- R22: [x] `renew-form.test.tsx` › `refreshes the vehicle after creating the expense` (la lista de gastos observada se vuelve a pedir: 1 → 2 GET)
- R23: [x] `renew-form.test.tsx` › `renews and then creates…` (toast «Documento renovado y gasto añadido» y ausencia de «Documento renovado»)
- R24: [x] `camera-restore-handler.test.tsx` › `restores a renewal with its expense fields without saving it` (los cinco campos restaurados, sin escrituras hasta guardar, cuerpo POST exacto) y `restores an older renewal capture without expense fields with a blank cost`
- R25: [x] `local-mode.test.tsx` › `vehicle page adds a recurring expense on the device and shows its next date` (fila en `local.expenses.list`, texto con la siguiente fecha, `fetchMock` sin llamadas)
- R26: [x] `local-mode.test.tsx` › `vehicle page renews a document with its cost as an expense on the device` (caducidad en `local.documents.list`, gasto en `local.expenses.list`, sin HTTP)
- R27: [x] `apps/web/src/i18n/locales.test.ts` (paridad es/en); claves nuevas presentes en ambos JSON; los tests afirman los textos en español
- R28: [x] `pnpm harness --full` verde (ejecutado por el reviewer)

## Tasks
- T1..T16: [x]

## Checkpoints
- C1: [x] harness verde; una sola feature activa (#121 `in_progress`); rama `feat/recurring-expenses-web`.
- C2: [x] spec completo, EARS, tabla de cobertura del acceptance; tasks todas `[x]`; cada R con test leído.
- C3: [x] el diff toca solo los archivos de `design.md` › Archivos (+ `progress/`, CHANGELOG). Sin cambios en API, BD, `DataSource` ni OpenAPI.
- C4: [x] lógica pura de categoría en `packages/shared` con test; web en `features/<dominio>/`; textos en es/en; componentes de marca (`FormField`, `Input`, `Select`). Sin cambios de API/BD (casillas de API/migración no aplican).
- C5: [x] sin `any`/`@ts-ignore`, sin `console.log` ni TODOs; fechas `YYYY-MM-DD` (`todayIso()`, `nextRecurrenceDate` del DTO sin recalcular).
- C6: [x] harness `--full` verde; tests con resultados concretos y solo `fetch` simulado; capturas claro/oscuro/móvil referenciadas en `impl` (12 PNG presentes en el scratchpad; revisada `mobile-dark-renew.png`).
- C7: [x] `impl_recurring-expenses-web.md` con archivos, mapa R→test y salida; `current.md` describe la sesión; `PLAN.md` sin cambios correctamente (la fase 10 no se cierra aquí).

## Hallazgos
Ninguno bloqueante.

## Avisos para el humano (no bloquean)
- Las validaciones de recurrencia y del gasto de la renovación están en `superRefine` de objeto (`apps/web/src/features/expenses/form.ts` `checkRecurrence`, `apps/web/src/features/documents/form.ts` `renewFormSchema`): zod no las ejecuta mientras otro campo base tenga error (p. ej. sin nueva caducidad o sin importe), así que esos errores aparecen en un segundo intento de guardar. Nunca se llama a la API con datos inválidos; es el mismo patrón que `fuel/form.ts` y `schedules/form.ts`. Documentado por el implementer.
- Si falla el gasto en la renovación, el usuario ve dos toasts («Documento renovado» + aviso de error), tal como pide el design (paso 3 y 4).
- Desviaciones de firma justificadas en `impl` (props de `RecurrenceFields`, `VehicleDocumentType`, tipos estructurales en `renewDefaults`) sin cambio de comportamiento.
- `restoreTarget` guarda ahora siempre `expense` (también con el coste vacío); al restaurar se recupera tal cual, lo cual es correcto.
- No he cambiado `feature_list.json` a `ready_to_merge`: la definición del reviewer prohíbe editar ese archivo. Lo tiene que hacer el leader (y formatear con biome).

## Cambios requeridos
Ninguno.
