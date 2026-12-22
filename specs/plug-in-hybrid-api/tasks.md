# Tasks — plug-in-hybrid-api

> Vitest: una sola ejecución a la vez y `--maxWorkers=4` como máximo. No ejecutar `csv-import.perf.ts`.

## Shared y base de datos

- [ ] T1 — `FUEL_ENERGIES`/`FuelEnergy` en `packages/shared/src/enums.ts` y, en `packages/shared/src/domain/fuel.ts`, `fuelEnergiesOf`, `defaultFuelEnergy`, `fuelEnergyUnit`, `fuelEnergyIssue`, `fuelTypeChange` y `csvImportTarget`; `fuelQuantityUnit` se apoya en ellas sin cambiar de resultado. Cubre: R2, R3, R6, R8, R9, R10.
- [ ] T2 — Tests en `packages/shared/src/domain/fuel.test.ts`: `derives the unit from the energy`, `admits both energies only in plug-in hybrids` (recorre `FUEL_TYPES`), `decides what a fuel type change does to the logs` (cada fila de la tabla de `design.md`, y sin repostajes → `keep`). Cubre: R3, R6, R8, R9, R10.
- [ ] T3 — `energy` en `fuelLogFieldsSchema` (opcional, sin default, con descripción) y en `fuelLogSchema` (`packages/shared/src/schemas/fuel-logs.ts`); test `leaves a missing energy undefined on create and edit` en `fuel-logs.test.ts`, que también rechaza un valor desconocido y `null`. Cubre: R1, R2, R4.
- [ ] T4 — Columna `energy` en `packages/db/src/schema/fuel.ts`, `pnpm db:generate --name fuel_log_energy` y el `UPDATE` a mano en `0019_fuel_log_energy.sql`. Cubre: R7.
- [ ] T5 — Tests de la migración desde `0018` con repostajes de un PHEV, un gasolina y un eléctrico; comparan filas completas de `vehicles` y `fuel_logs` antes y después: `labels the logs of electric vehicles and keeps the rest as fuel` en `apps/api/test/fuel-energy-migration.test.ts` (nuevo, con el patrón de `account-migration.test.ts`) y `migrates the energy of local fuel logs` en `apps/web/src/lib/data-source/local/database.test.ts`. Cubre: R7.

## Repostajes y vehículos

- [ ] T6 — API: `energy` obligatoria en `NewFuelLogRow`, y validación y valor por defecto en `apps/api/src/modules/fuel-logs/service.ts`. Cubre: R1, R2, R3, R4, R5.
- [ ] T7 — Tests en `apps/api/test/fuel-logs.test.ts` › `describe('energy')`: `stores fuel and charges in a plug-in hybrid` (POST, lista y detalle), `uses the energy of the vehicle when it is missing` (PHEV, gasolina y eléctrico), `rejects an energy the vehicle does not admit` (POST y PATCH, `errors` en `energy`, nada guardado, ni la lectura de odómetro), `keeps the energy on a partial edit`, `changes the energy keeping quantity and prices`. Cubre: R1, R2, R3, R4, R5.
- [ ] T8 — API: cambio de `fuelType` con `fuelTypeChange` en `apps/api/src/modules/vehicles/{service,repository}.ts`, en una transacción. Cubre: R8, R9, R10.
- [ ] T9 — Tests en `apps/api/test/vehicles.test.ts` › `describe('fuel type change with fuel logs')`: `keeps the logs when the new type admits them` (gasolina → diésel, eléctrico → PHEV, PHEV solo con combustible → gasolina), `relabels the logs between types with one energy` (gasolina → eléctrico y vuelta; cantidad y precios iguales), `rejects leaving plug-in hybrid with logs the new type does not admit` (`errors` en `fuelType`; tampoco cambian los demás campos del PATCH). Cubre: R8, R9, R10.
- [ ] T10 — Local: las mismas reglas en `apps/web/src/lib/data-source/local/{fuel-logs,vehicles}.ts`. Cubre: R1, R2, R3, R4, R5, R8, R9, R10.
- [ ] T11 — Tests en `local-data-source.test.ts`: `applies the energy rules of the API to fuel logs` y `applies the fuel type change rules of the API` (mismos casos y errores que T7 y T9). Cubre: R1, R2, R3, R4, R5, R8, R9, R10.

## Estadísticas

- [ ] T12 — `byEnergy` en `packages/shared/src/schemas/stats.ts` y `computeVehicleStats` (`fuelType` y `energy` obligatorios); pasarlos en `apps/api/src/modules/stats/service.ts` y `local/stats.ts`. Cubre: R11, R12, R13, R14, R15.
- [ ] T13 — Tests en `packages/shared/src/domain/stats.test.ts` › `describe('plug-in hybrid')`: `computes each consumption from its own logs` (repostajes y cargas intercalados, con una parcial y una `missedPrevious` que solo afecta a su energía), `splits spending and cost per distance by energy`, `adds charges to the fuel totals`, `keeps the top-level consumption for fuel only`, `returns null consumption for an energy without two full logs`, `returns no breakdown for other fuel types` (mismos valores que antes en gasolina y eléctrico). Cubre: R11, R12, R13, R14, R15.
- [ ] T14 — `returns both consumptions of a plug-in hybrid` en `apps/api/test/stats.test.ts`, añadir `byEnergy: null` a los `toEqual` existentes, y un PHEV con cargas en `computes the same stats as computeVehicleStats` de `local-data-source.test.ts`. Cubre: R11, R12, R13, R14, R15.

## Export e import en zip

- [ ] T15 — `energy` en `fuelLogExportSchema` y regla en `checkIntegrity` (`schemas/data-export.ts`), mapeo en `data-export-builder.ts`, y `buildPlan` e `ImportPlan` (tipo obligatorio) en `apps/api/src/modules/data-import/`. Cubre: R16, R17, R18, R19.
- [ ] T16 — Tests:
  - `packages/shared/src/schemas/data-export.test.ts`: `reads a v1 fuel log without energy as null`, `rejects an energy the vehicle does not admit`.
  - `packages/shared/src/domain/data-export-builder.test.ts`: `exports the energy of each fuel log`.
  - `apps/web/src/lib/data-source/local/local-export.test.ts`: `exports the energy of each fuel log` (válido contra `dataExportSchema`).
  - `apps/api/test/data-import.test.ts`: `round-trips the charges of a plug-in hybrid` (la carga vuelve como `electricity`, leída de la BD), `imports a v1 zip without energy` (PHEV y gasolina → `fuel`, eléctrico → `electricity`; misma cantidad y precios), `rejects an energy the vehicle does not admit` (400 con la ruta, nada importado), `re-imports the export after changing the fuel type` (cada cambio permitido de T9).

  Cubre: R16, R17, R18, R19, R20.

## Import CSV

- [ ] T17 — `target.charges`, `energy` en las filas `fuel`, `unitsDiffer` y Drivvo en `packages/shared/src/csv-import/{types,parse,drivvo}.ts`; `csvImportTarget` en la API, en local, en `csv-import-wizard.tsx` y en `csv-import.perf.ts`. Cubre: R21, R22, R23.
- [ ] T18 — Tests: en `parse.test.ts`, `labels fuel rows with the energy of the vehicle` y `reads a kWh file as charges only in a plug-in hybrid` (en gasolina sigue siendo `unit_mismatch`); en `drivvo.test.ts`, `reads electric rows as charges in a plug-in hybrid` (la fila mixta sigue dando `mixed_fuel_units`; en gasolina la fila eléctrica no cambia); en `keys.test.ts`, `ignores the energy of a refuel`. Actualizar los `toEqual` existentes. Cubre: R21, R22, R23, R24.
- [ ] T19 — Tests `imports charges into a plug-in hybrid` (Drivvo y `sourceUnits: kwh`; un segundo import cuenta todo como duplicado, también tras cambiar la energía de una fila) e `imports refuels of an electric vehicle as electricity` en `apps/api/test/csv-import.test.ts` y `local-csv-import.test.ts`. Regenerar `csv-import-equivalence.json` y comprobar que el diff solo añade `energy`. Cubre: R21, R22, R23, R24.

## Cierre

- [ ] T20 — Añadir los campos nuevos a los fixtures web tipados como `FuelLog` o `VehicleStats`. Los tests de `apps/web/src/features/{fuel,stats}` pasan sin cambiar sus aserciones. Cubre: R4, R15.
- [ ] T21 — Docs: modelo de `fuel_logs` en `docs/PLAN.md`; en `docs/self-hosting.md` y `CHANGELOG.md` › `[Unreleased]`, el campo `energy`, `byEnergy`, el 400 al salir de PHEV y que una versión anterior importa las cargas como combustible sin aviso. Cubre: R3, R10, R11, R16.
- [ ] T22 — Ejecutar `pnpm harness --full` una vez, con las suites en serie (`VITEST_MAX_WORKERS=4 pnpm_config_workspace_concurrency=1 pnpm harness --full`), y documentar trazabilidad en `progress/impl_plug-in-hybrid-api.md`. Cubre: R1, R7, R11, R20.
