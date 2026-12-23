# Tasks — plug-in-hybrid-web

> Rutas desde `apps/web/src/` salvo que se indique otra. Vitest: una sola ejecución a la vez y `--maxWorkers=4` como máximo. Los tests existentes de `features/{fuel,stats}` conservan sus aserciones.

## Formulario y lista

- [x] T1 — Textos de `design.md` › i18n en `i18n/locales/{es,en}.json` y test `has the plug-in hybrid texts in both languages` en `i18n/locales.test.ts` (cada clave nueva existe y no está vacía en ambos). Cubre: R23.
- [x] T2 — `features/fuel/use-fuel-format.ts` recibe `energy`; `energy` opcional en `fuelFormSchema` y `fuelType` en `defaultsFrom` (`features/fuel/form.ts`). Tests en `form.test.ts`: `proposes fuel for a new log of a plug-in hybrid`, `takes the stored energy when editing`, `leaves the energy out for other fuel types` (recorre `FUEL_TYPES`). Cubre: R2, R3, R4, R9.
- [x] T3 — Elección de energía, unidad, textos de las casillas y avisos de guardado en `features/fuel/fuel-log-form.tsx`. Cubre: R1, R2, R3, R4, R5, R6, R7, R8, R11.
- [x] T4 — Tests en `features/fuel/fuel-log-form.test.tsx` › `describe('plug-in hybrid')`: `asks for fuel or charge and proposes fuel`, `labels the values with the unit of the chosen energy` (L y gal → kWh y vuelta), `keeps the typed values when the energy changes` (también el «Calculado»), `creates a charge` (cuerpo exacto y toast «Carga añadida»), `sends the fuel energy when it is not changed`, `turns a fuel log into a charge when editing` (PATCH con la misma cantidad y precios), `opens a charge with its energy and texts`. Y, fuera del grupo, `does not ask for the energy of other vehicles` (gasolina y eléctrico, sin `energy` en el cuerpo). Cubre: R1, R2, R3, R4, R5, R6, R7, R8, R11.
- [x] T5 — Unidad por fila, energía en los detalles y textos de carga en `features/fuel/fuel-logs-section.tsx`. Cubre: R9, R10, R11.
- [x] T6 — Tests en `features/fuel/fuel-logs-section.test.tsx`: `shows each log of a plug-in hybrid in the unit of its energy` (una fila en L y otra en kWh, con «Combustible» y «Carga»), `names a charge in its badge, actions and delete dialog` (incluido el toast de borrado), `does not name the energy in other vehicles`. Cubre: R9, R10, R11.

## Tipo de combustible

- [x] T7 — Error de `fuelType` en `features/vehicles/vehicle-form.tsx`. Cubre: R12.
- [x] T8 — Tests en `features/vehicles/vehicle-save-errors.test.tsx`, sobre `/vehicles/v1/edit`: `explains on the field why a plug-in hybrid cannot change its fuel type` (a gasolina → cargas; a eléctrico → combustible; `aria-invalid`, foco en el campo, otro campo editado conserva su valor, sin toast genérico) y `keeps the generic error for other failures when editing`. Cubre: R12.

## Estadísticas

- [x] T9 — `useStatsFormat(energy)`, tarjetas de un PHEV en `vehicle-stats-section.tsx`, y `ConsumptionChart` y nombre de la serie en `stats-charts.tsx` (`features/stats/`). Cubre: R13, R14, R15, R16, R17, R18, R19, R20, R21.
- [x] T10 — Tests en `features/stats/vehicle-stats-section.test.tsx` › `describe('plug-in hybrid')`: `shows both average consumptions in their units` (con ajustes métricos e imperiales, y la nota de la distancia), `explains what is missing for one energy and keeps the other` (tarjeta y gráfico), `draws a consumption chart per energy` (dos figuras con `svg`; el tooltip de cada una en su unidad), `splits the cost per distance and the total cost into fuel and charges` (con y sin precio de compra), `names the monthly series as fuel and charges`. Y, fuera del grupo, `shows a single consumption without a breakdown` (gasolina y eléctrico: seis tarjetas, cuatro figuras y ningún texto de PHEV). Cubre: R13, R14, R15, R16, R17, R18, R19, R20, R21.

## Modo local, E2E y cierre

- [x] T11 — Test `vehicle page adds a charge to a plug-in hybrid on the device` en `features/mobile/local-mode.test.tsx`: la carga queda como `electricity` en `local.fuelLogs.list`, la fila sale en kWh y `fetchMock` no recibe llamadas. Cubre: R22.
- [x] T12 — E2E `adds fuel and charges to a plug-in hybrid and shows both consumptions` en `e2e/tests/fuel-stats.spec.ts`: dos repostajes llenos y dos cargas completas desde el formulario. Tras `pnpm build`, ejecutar solo ese archivo una vez: `pnpm --filter @ikrive/e2e test:e2e tests/fuel-stats.spec.ts --workers=1`. Cubre: R1, R5, R7, R9, R13.
- [x] T13 — Revisión visual con `pnpm dev`: formulario, lista, estadísticas de un PHEV y error de `fuelType`, en claro, oscuro y móvil. Rutas de las capturas en `progress/impl_plug-in-hybrid-web.md`. Cubre: R1, R10, R12, R13, R16.
- [x] T14 — `CHANGELOG.md` › `[Unreleased]`: cargas de los híbridos enchufables en la web y en la app, cómo corregir las apuntadas como combustible y el mensaje al cambiar de tipo. Cubre: R4, R7, R12, R13.
- [x] T15 — Ejecutar `pnpm harness --full` una vez, con las suites en serie (`VITEST_MAX_WORKERS=4 pnpm_config_workspace_concurrency=1 pnpm harness --full`), y documentar trazabilidad en `progress/impl_plug-in-hybrid-web.md`. Cubre: R21, R23.
