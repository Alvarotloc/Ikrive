# Implementación — #127 plug-in-hybrid-api

T1–T22 hechas. `pnpm harness --full` en verde. Sin cambios visuales ni de i18n en la web.

## Cambios por archivo

**`packages/shared/src`**
- `enums.ts`, `domain/fuel.ts`: `FUEL_ENERGIES`, `fuelEnergiesOf`, `defaultFuelEnergy`, `fuelEnergyUnit`, `fuelEnergyIssue`, `fuelTypeChange` y `csvImportTarget`. `fuelQuantityUnit` da el mismo resultado que antes.
- `schemas/fuel-logs.ts`: `energy` opcional y sin default al crear y editar; obligatoria en la respuesta.
- `schemas/stats.ts`, `domain/stats.ts`: `byEnergy`; `fuelType` y `energy` obligatorios en la entrada.
- `schemas/data-export.ts`, `domain/data-export-builder.ts`: `energy` en el zip (`null` si falta) y regla en `checkIntegrity`.
- `csv-import/{types,parse,drivvo,apply,keys}.ts`: `target.charges` y `energy` obligatoria en las filas `fuel`. En `keys.ts` solo cambia el comentario.

**`packages/db`**: columna `energy` en `src/schema/fuel.ts` y migración `0019_fuel_log_energy`, con el `UPDATE` de los eléctricos a mano.

**`apps/api/src/modules`**: `fuel-logs`, `vehicles`, `stats`, `data-import` y `csv-import`.

**`apps/web/src`**: `lib/data-source/local/{fuel-logs,vehicles,stats,csv-import}.ts`. En `csv-import-wizard.tsx` y `csv-import.perf.ts` (no ejecutado) solo se usa `csvImportTarget`.

**Docs**: `docs/PLAN.md`, `docs/self-hosting.md` y `CHANGELOG.md`.

## Trazabilidad

`shared` = `packages/shared/src`, `api` = `apps/api/test`, `local` = `apps/web/src/lib/data-source/local`. «local › energía» es `local/local-data-source.test.ts` › `applies the energy rules of the API to fuel logs`; «local › tipo» es, en el mismo archivo, `applies the fuel type change rules of the API`.

| R | Tests |
|---|---|
| R1 | `api/fuel-logs.test.ts` › `stores fuel and charges in a plug-in hybrid`; local › energía |
| R2 | `api/fuel-logs.test.ts` › `uses the energy of the vehicle when it is missing`; `shared/schemas/fuel-logs.test.ts` › `leaves a missing energy undefined on create and edit`; local › energía |
| R3 | `api/fuel-logs.test.ts` › `rejects an energy the vehicle does not admit`; `shared/domain/fuel.test.ts` › `admits both energies only in plug-in hybrids`; local › energía |
| R4 | `api/fuel-logs.test.ts` › `keeps the energy on a partial edit`; `shared/schemas/fuel-logs.test.ts` › `leaves a missing energy undefined on create and edit`; local › energía |
| R5 | `api/fuel-logs.test.ts` › `changes the energy keeping quantity and prices`; local › energía |
| R6 | `shared/domain/fuel.test.ts` › `derives the unit from the energy` |
| R7 | `api/fuel-energy-migration.test.ts` › `labels the logs of electric vehicles and keeps the rest as fuel`; `local/database.test.ts` › `migrates the energy of local fuel logs` |
| R8 | `api/vehicles.test.ts` › `keeps the logs when the new type admits them`; `shared/domain/fuel.test.ts` › `decides what a fuel type change does to the logs`; local › tipo |
| R9 | `api/vehicles.test.ts` › `relabels the logs between types with one energy`; `shared/domain/fuel.test.ts` › `decides what…`; local › tipo (comprueba también la transacción) |
| R10 | `api/vehicles.test.ts` › `rejects leaving plug-in hybrid with logs the new type does not admit`; `shared/domain/fuel.test.ts` › `decides what…`; local › tipo |
| R11 | `shared/domain/stats.test.ts` › `computes each consumption from its own logs` y `returns null consumption for an energy without two full logs`; `api/stats.test.ts` › `returns both consumptions of a plug-in hybrid`; `local/local-data-source.test.ts` › `computes the same stats as computeVehicleStats: plugin_hybrid` |
| R12 | `shared/domain/stats.test.ts` › `splits spending and cost per distance by energy`; `api/stats.test.ts` › `returns both consumptions…` |
| R13 | `shared/domain/stats.test.ts` › `adds charges to the fuel totals`; `api/stats.test.ts` › `returns both consumptions…` |
| R14 | `shared/domain/stats.test.ts` › `keeps the top-level consumption for fuel only`; `api/stats.test.ts` › `returns both consumptions…` |
| R15 | `shared/domain/stats.test.ts` › `returns no breakdown for other fuel types`; `api/stats.test.ts` (los `toEqual` existentes, con `byEnergy: null`) |
| R16 | `shared/domain/data-export-builder.test.ts` y `local/local-export.test.ts` › `exports the energy of each fuel log`; `api/data-import.test.ts` › `round-trips the charges of a plug-in hybrid` |
| R17 | `api/data-import.test.ts` › `round-trips the charges of a plug-in hybrid` |
| R18 | `api/data-import.test.ts` › `imports a v1 zip without energy`; `shared/schemas/data-export.test.ts` › `reads a v1 fuel log without energy as null` |
| R19 | `api/data-import.test.ts` y `shared/schemas/data-export.test.ts` › `rejects an energy the vehicle does not admit` |
| R20 | `api/data-import.test.ts` › `re-imports the export after changing the fuel type` |
| R21 | `shared/csv-import/parse.test.ts` › `labels fuel rows with the energy of the vehicle`; `api/csv-import.test.ts` y `local/local-csv-import.test.ts` › `imports refuels of an electric vehicle as electricity` |
| R22 | `shared/csv-import/drivvo.test.ts` › `reads electric rows as charges in a plug-in hybrid`; `api/csv-import.test.ts` y `local/local-csv-import.test.ts` › `imports charges into a plug-in hybrid` |
| R23 | `shared/csv-import/parse.test.ts` › `reads a kWh file as charges only in a plug-in hybrid`; `api` y `local` › `imports charges into a plug-in hybrid` |
| R24 | `shared/csv-import/keys.test.ts` › `ignores the energy of a refuel`; `api` y `local` › `imports charges into a plug-in hybrid` |

## Verificación

`VITEST_MAX_WORKERS=4 pnpm_config_workspace_concurrency=1 pnpm harness --full`: código de salida 0; `lint`, `typecheck` y `test` en verde.

| Paquete | Archivos | Tests |
|---|---|---|
| `e2e` | 2 passed (2) | 6 passed (6) |
| `packages/shared` | 47 passed (47) | 420 passed (420) |
| `packages/db` | 1 passed (1) | 3 passed (3) |
| `apps/api` | 67 passed (67) | 1032 passed (1032) |
| `apps/web` | 148 passed (148) | 1283 passed (1283) |

**Límites de CPU:** muestreo de procesos cada segundo durante el harness (73 muestras): como máximo, 1 suite de Vitest a la vez y 4 procesos hijos.

**Snapshots y `toEqual` existentes:**
- `csv-import-equivalence.json`: el diff son 654 líneas `"energy": "fuel"` añadidas y ninguna eliminada.
- En los `toEqual` existentes solo se ha añadido `energy` o `byEnergy: null`.

No ejecutado: E2E, `csv-import.perf.ts`, Docker ni capturas (el spec no los pide).

## Desviaciones e incidencias

- **Spec:** ninguna desviación de comportamiento.
- **`local-data-source.test.ts`:** `computes the same stats as computeVehicleStats` se ejecuta ahora con `gasoline` y `plugin_hybrid`. En gasolina se mantienen las aserciones anteriores.
- **`fuel-logs-section.test.tsx`:** el repostaje del test del eléctrico lleva `energy: 'electricity'`, como lo devolvería la API. Sus aserciones no cambian.
- **Suite web completa de más:** al regenerar el snapshot, `vitest -u <ruta>` tomó la ruta como valor de `-u` y ejecutó toda la suite web en modo actualización, en vez de un archivo. Fue una sola pasada con `--maxWorkers=4` (43 s). `git status` confirma que solo se actualizó `csv-import-equivalence.json`.
