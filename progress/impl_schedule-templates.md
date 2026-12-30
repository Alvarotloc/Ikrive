# Implementación: schedule-templates (#136)

Tras crear un vehículo, y desde su ficha, el usuario elige mantenimientos sugeridos y ajusta intervalo y última vez antes de guardarlos. T1–T17 hechas. Sin cambios en `apps/api`, la base de datos, el contrato HTTP ni `DataSource`.

## Archivos

| Archivo | Cambio |
|---|---|
| `packages/shared/src/domain/schedule-templates.ts` (nuevo), `src/index.ts` | Tabla aprobada, `suggestedSchedules`, `suggestedWarnings`, `suggestedLastDone` |
| `packages/shared/src/domain/schedule-templates.test.ts` (nuevo) | Tests |
| `apps/web/src/features/schedules/form.ts` | Extraídos `scheduleValueFields` e `intervalRequired`; mismo comportamiento |
| `apps/web/src/features/schedules/suggestions.ts` y `.test.ts` (nuevos) | Esquema, valores iniciales y cuerpo del `POST` |
| `apps/web/src/features/schedules/suggestions-form.tsx` y `.test.tsx` (nuevos) | Lista, campos y guardado |
| `apps/web/src/features/schedules/queries.ts` | `useAddSuggestedSchedules` |
| `apps/web/src/features/schedules/schedules-section.tsx` y `.test.tsx` | Enlace «Ver sugerencias»; el test se monta con router |
| `apps/web/src/routes/_app/vehicles/$vehicleId/suggested-schedules.tsx` (nuevo), `routeTree.gen.ts` | Ruta; el árbol lo regenera el plugin |
| `apps/web/src/routes/_app/vehicles/new.tsx` | Navega a las sugerencias tras el alta |
| `apps/web/src/i18n/locales/es.json`, `en.json`, `i18n/locales.test.ts` | Textos y su test |
| `apps/web/src/features/mobile/local-mode.test.tsx` | Test del modo local |
| `apps/web/src/features/maintenance/maintenance-form.test.tsx` | Router en el test que monta `SchedulesSection` |
| `e2e/tests/vehicles.spec.ts` | Alta adaptada y test nuevo |
| `CHANGELOG.md`, `specs/schedule-templates/tasks.md`, `progress/current.md` | Documentación |

## Trazabilidad

Abreviaturas: **ST** `packages/shared/src/domain/schedule-templates.test.ts`; **SU** `apps/web/src/features/schedules/suggestions.test.ts`; **SF** `apps/web/src/features/schedules/suggestions-form.test.tsx`; **SS** `apps/web/src/features/schedules/schedules-section.test.tsx`; **LM** `apps/web/src/features/mobile/local-mode.test.tsx`; **E2E** `e2e/tests/vehicles.spec.ts`.

| R | Test |
|---|---|
| R1 | ST › `suggests the plans of the table for each vehicle type and fuel` |
| R2 | ST › `suggests no engine maintenance for electric and other fuels` |
| R3 | ST › `gives round intervals in miles that never exceed the ones in km`; SF › `shows the intervals in miles` |
| R4 | ST › `always has an interval in months` |
| R5 | ST › `warns at 10 % of the interval up to a maximum` |
| R6 | ST › `starts blank last done values at today and the latest reading`; SU › `sends today and the latest reading when last done is blank`, `sends a null odometer when the vehicle has no readings` |
| R7 | SF › `opens the suggestions after creating a vehicle`; LM › `creates a vehicle and adds suggested plans on the device`; E2E, ambos tests |
| R8, R9 | SS › `links to the suggestions only for active vehicles` |
| R10 | SF › `skips without creating any plan`; E2E › `creates a vehicle from the form` |
| R11, R12, R17 | SF › `lists the suggestions of the vehicle with none selected` |
| R13 | SF › `shows editable fields when a suggestion is selected` |
| R14, R15 | SF › `explains how a blank last done counts` |
| R16 | SF › `shows the plans the vehicle already has in the category` |
| R18, R23 | SF › `creates only the selected plans and opens the vehicle`; SU › `sends the typed values`; E2E › `adds suggested plans after creating a vehicle` |
| R19 | SF › `saves the title in the language of the user` |
| R20 | SF › `shows the errors on their fields without creating any plan`; SU › `requires an interval in selected suggestions`, `ignores the values of unselected suggestions` |
| R21 | ST › `requires the last done date only for the inspection`; SU › `requires the date of the last inspection`; SF › `shows the errors on their fields without creating any plan` |
| R22 | ST › `a suggested plan starts up to date`; LM y E2E, los tests citados en R7 y R18 |
| R24 | SF › `keeps the plans created before a failure and retries only the rest`, `shows the generic error when none is created` |
| R25 | LM › `creates a vehicle and adds suggested plans on the device` |
| R26 | `apps/web/src/i18n/locales.test.ts` › `has the suggested maintenance texts in both languages`, `es and en define the same keys` |

## Verificación

- `VITEST_MAX_WORKERS=4 pnpm_config_workspace_concurrency=1 pnpm harness --full`: verde (salida 0). Lint y typecheck bien; tests: e2e unitarios 6, shared 429, db 3, api 1032, web 1333.
- `pnpm build` y después `pnpm --filter @ikrive/e2e test:e2e tests/vehicles.spec.ts --workers=1`: 3 pasan (el setup y los dos de vehículos). No hubo cambios de código después.
- Los E2E esperan al título de cada página antes de actuar. Ningún otro E2E crea vehículos por la interfaz: usan `createVehicle` por la API.
- Revisión visual con la API y Vite en modo desarrollo sobre una base de datos temporal (puertos 3000 y 5197), en Chrome, a 1280 px y 360 px, en claro y oscuro: sin desborde horizontal en ninguna de las 18 capturas. Miradas una a una seis: `light-3`, `light-5`, `dark-2`, `mobile-light-3`, `mobile-light-4` y `mobile-dark-5`. Servidores cerrados por su PID.

En las capturas de página completa la barra lateral o la cabecera, que son fijas, pueden salir a media altura: es efecto de la captura.

## Desviaciones

1. **Esquema:** `z.object` con una entrada por sugerencia en vez de `z.record`. Así la fecha obligatoria de la ITV se valida en su propia fila y su error sale junto a los de las demás. Las filas sin marcar siguen sin validarse.
2. **Grupo de campos:** `<fieldset>` con `aria-labelledby` en vez de `role="group"`: es el mismo rol y Biome exige el elemento nativo.
3. **Recarga tras un fallo:** los planes se invalidan igual, pero el error se muestra sin esperar a la recarga, para no dejar la pantalla bloqueada si el servidor no responde.
4. **`maintenance-form.test.tsx`** no estaba en las tasks: monta la sección, que ahora tiene un enlace y necesita router. Sus aserciones no cambian.
5. **Revisión visual** sin `pnpm dev`: los mismos servidores, lanzados a mano para no leer el `.env` ni los datos de desarrollo.

## Sin probar

- La APK o un teléfono real: el modo local solo está probado en jsdom con SQLite en memoria.
- El resto de los E2E y la imagen Docker (CI del PR), Safari y Firefox.
- La pantalla en inglés a la vista (sí en un test), y en pantalla el aviso de guardado parcial (sí en un test).

## Capturas

- `/tmp/claude-1000/s/215616212467/scratchpad/schedule-templates-lkemKu/shots/dark-1-unselected.png`
- `/tmp/claude-1000/s/215616212467/scratchpad/schedule-templates-lkemKu/shots/dark-2-open.png`
- `/tmp/claude-1000/s/215616212467/scratchpad/schedule-templates-lkemKu/shots/dark-3-errors.png`
- `/tmp/claude-1000/s/215616212467/scratchpad/schedule-templates-lkemKu/shots/dark-5-section.png`
- `/tmp/claude-1000/s/215616212467/scratchpad/schedule-templates-lkemKu/shots/light-1-unselected.png`
- `/tmp/claude-1000/s/215616212467/scratchpad/schedule-templates-lkemKu/shots/light-2-open.png`
- `/tmp/claude-1000/s/215616212467/scratchpad/schedule-templates-lkemKu/shots/light-3-errors.png`
- `/tmp/claude-1000/s/215616212467/scratchpad/schedule-templates-lkemKu/shots/light-4-moto-no-odometer.png`
- `/tmp/claude-1000/s/215616212467/scratchpad/schedule-templates-lkemKu/shots/light-5-section.png`
- `/tmp/claude-1000/s/215616212467/scratchpad/schedule-templates-lkemKu/shots/mobile-dark-1-unselected.png`
- `/tmp/claude-1000/s/215616212467/scratchpad/schedule-templates-lkemKu/shots/mobile-dark-2-open.png`
- `/tmp/claude-1000/s/215616212467/scratchpad/schedule-templates-lkemKu/shots/mobile-dark-3-errors.png`
- `/tmp/claude-1000/s/215616212467/scratchpad/schedule-templates-lkemKu/shots/mobile-dark-5-section.png`
- `/tmp/claude-1000/s/215616212467/scratchpad/schedule-templates-lkemKu/shots/mobile-light-1-unselected.png`
- `/tmp/claude-1000/s/215616212467/scratchpad/schedule-templates-lkemKu/shots/mobile-light-2-open.png`
- `/tmp/claude-1000/s/215616212467/scratchpad/schedule-templates-lkemKu/shots/mobile-light-3-errors.png`
- `/tmp/claude-1000/s/215616212467/scratchpad/schedule-templates-lkemKu/shots/mobile-light-4-moto-no-odometer.png`
- `/tmp/claude-1000/s/215616212467/scratchpad/schedule-templates-lkemKu/shots/mobile-light-5-section.png`
