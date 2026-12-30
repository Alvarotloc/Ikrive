# Tasks — schedule-templates

> Rutas de la web desde `apps/web/src/`. Vitest: una sola ejecución a la vez y `--maxWorkers=4` como máximo; nunca suites en paralelo.

## packages/shared

- [x] T1 — `suggestedSchedules`, `suggestedWarnings`, `suggestedLastDone` y sus datos en `packages/shared/src/domain/schedule-templates.ts`, exportados en `src/index.ts`. Cubre: R1, R2, R3, R4, R5, R6.
- [x] T2 — Tests en `packages/shared/src/domain/schedule-templates.test.ts`: `suggests the plans of the table for each vehicle type and fuel` (recorre `VEHICLE_TYPES` × `FUEL_TYPES` con claves, categorías e intervalos esperados escritos en el test, no derivados del código), `suggests no engine maintenance for electric and other fuels`, `gives round intervals in miles that never exceed the ones in km`, `always has an interval in months`, `requires the last done date only for the inspection`. Cubre: R1, R2, R3, R4, R21.
- [x] T3 — Tests en el mismo fichero: `warns at 10 % of the interval up to a maximum` (km, mi, 1 mes, 800 km y sin uno de los intervalos), `starts blank last done values at today and the latest reading` (cada campo por separado y sin lecturas → `null`), `a suggested plan starts up to date` (toda sugerencia con `computeScheduleDue`, con y sin una lectura de hoy, en km y en mi → `ok`). Cubre: R5, R6, R22.

## Web: lógica

- [x] T4 — Textos de `design.md` en `i18n/locales/{es,en}.json` y test `has the suggested maintenance texts in both languages` en `i18n/locales.test.ts` (recorre `SCHEDULE_TEMPLATE_KEYS`; ninguno vacío). Cubre: R26.
- [x] T5 — Extraer los campos reutilizables de `features/schedules/form.ts` sin cambiar `scheduleFormSchema`; `form.test.ts` pasa sin tocar sus aserciones. Cubre: R20.
- [x] T6 — `features/schedules/suggestions.ts` (esquema, valores iniciales y cuerpo del `POST`). Tests en `suggestions.test.ts`: `ignores the values of unselected suggestions`, `requires an interval in selected suggestions`, `requires the date of the last inspection`, `sends today and the latest reading when last done is blank`, `sends a null odometer when the vehicle has no readings` (con `purchaseDate` y `purchaseOdometer`), `sends the typed values`. Cubre: R6, R18, R20, R21.
- [x] T7 — `useAddSuggestedSchedules` en `features/schedules/queries.ts`. Cubre: R18, R24.

## Web: pantalla

- [x] T8 — `features/schedules/suggestions-form.tsx` y la ruta `routes/_app/vehicles/$vehicleId/suggested-schedules.tsx`, cuyo loader espera al vehículo, los planes y los ajustes. Cubre: R10, R11, R12, R13, R14, R15, R16, R17, R18, R19, R20, R21, R23, R24.
- [x] T9 — Tests en `features/schedules/suggestions-form.test.tsx`, con `renderApp('/vehicles/v1/suggested-schedules')`: `lists the suggestions of the vehicle with none selected` (gasolina y eléctrico; botón desactivado y aviso del manual visible), `shows the intervals in miles` (ajustes en `mi`), `shows editable fields when a suggestion is selected` (y conserva lo escrito al desmarcar y volver a marcar), `explains how a blank last done counts` (con y sin kilometraje), `shows the plans the vehicle already has in the category` (sin impedir marcarla), `skips without creating any plan` (ningún `POST`). Cubre: R3, R10, R11, R12, R13, R14, R15, R16, R17.
- [x] T10 — Tests en el mismo fichero: `creates only the selected plans and opens the vehicle` (cuerpos exactos, toast y planes en la ficha), `saves the title in the language of the user` (con i18n en `en`), `shows the errors on their fields without creating any plan` (intervalo vacío, valor no válido e ITV sin fecha; `aria-invalid`), `keeps the plans created before a failure and retries only the rest` (falla el segundo de tres; el reintento envía dos), `shows the generic error when none is created`. Cubre: R18, R19, R20, R21, R23, R24.
- [x] T11 — Enlace «Ver sugerencias» en `features/schedules/schedules-section.tsx` y test `links to the suggestions only for active vehicles` en `schedules-section.test.tsx` (activo, archivado y vendido). Si el montaje actual del test no tiene router, añadirlo sin cambiar las aserciones existentes. Cubre: R8, R9.
- [x] T12 — `routes/_app/vehicles/new.tsx` navega a la pantalla de sugerencias. Test `opens the suggestions after creating a vehicle` en `features/schedules/suggestions-form.test.tsx`, desde `/vehicles/new`: ningún `POST` de planes sin confirmar. Cubre: R7, R18.

## Modo local, E2E y cierre

- [x] T13 — Test `creates a vehicle and adds suggested plans on the device` en `features/mobile/local-mode.test.tsx`: alta de un vehículo con fecha y km de compra antiguos, dos sugerencias marcadas, `local.schedules.list` devuelve esas dos en estado `ok` y `fetchMock` no recibe llamadas. Cubre: R7, R18, R22, R25.
- [x] T14 — E2E en `e2e/tests/vehicles.spec.ts`: adaptar `creates a vehicle from the form` (pulsa «Ahora no» y llega a la ficha) y añadir `adds suggested plans after creating a vehicle` (coche con compra de hace años; un plan con el intervalo cambiado y otro sin tocar, ambos «Al día» en la ficha). Tras `pnpm build`, ejecutar solo ese archivo una vez: `pnpm --filter @ikrive/e2e test:e2e tests/vehicles.spec.ts --workers=1`. Cubre: R7, R10, R18, R22, R23.
- [x] T15 — Revisión visual con `pnpm dev`: pantalla sin marcar, con filas abiertas, con errores y con planes existentes, y sección de la ficha, en claro, oscuro y móvil (360 px, sin desbordes). Rutas de las capturas en `progress/impl_schedule-templates.md`. Cubre: R8, R12, R13, R16.
- [x] T16 — `CHANGELOG.md` › `[Unreleased]`: mantenimientos sugeridos al crear un vehículo y desde la ficha, orientativos, en servidor y en «En este teléfono». Cubre: R7, R8, R12.
- [x] T17 — Ejecutar `pnpm harness --full` una vez, con las suites en serie (`VITEST_MAX_WORKERS=4 pnpm_config_workspace_concurrency=1 pnpm harness --full`), y documentar trazabilidad en `progress/impl_schedule-templates.md`. Cubre: R1, R26.
