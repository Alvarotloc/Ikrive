# Review — #127 plug-in-hybrid-api

**Veredicto:** APPROVED

## Trazabilidad requirements ↔ tests

Todos los tests están abiertos y leídos. `api` = `apps/api/test`, `shared` = `packages/shared/src`, `local` = `apps/web/src/lib/data-source/local`.

- R1: [x] `api/fuel-logs.test.ts:549` (201, lista, detalle y filas en BD); `local/local-data-source.test.ts:354`
- R2: [x] `api/fuel-logs.test.ts:572` (PHEV, gasolina y eléctrico; respuesta y BD); `shared/schemas/fuel-logs.test.ts:52`; local `:354`
- R3: [x] `api/fuel-logs.test.ts:587` (POST y PATCH, `errors` en `energy`, repostajes y lecturas intactos, la energía antes que la fecha futura); `shared/domain/fuel.test.ts:34`; local `:354` (mensaje exacto y ninguna escritura)
- R4: [x] `api/fuel-logs.test.ts:613`; `shared/schemas/fuel-logs.test.ts:52`; local `:354`
- R5: [x] `api/fuel-logs.test.ts:624` (respuesta completa igual salvo `energy` y `updatedAt`); local `:354`
- R6: [x] `shared/domain/fuel.test.ts:27`
- R7: [x] `api/fuel-energy-migration.test.ts:25` (filas completas antes y después); `local/database.test.ts:113` (también compara el esquema con el de la API)
- R8: [x] `api/vehicles.test.ts:387`; `shared/domain/fuel.test.ts:74`; `local/local-data-source.test.ts:405`
- R9: [x] `api/vehicles.test.ts:399` (ida y vuelta, cantidad y precios iguales); `shared/domain/fuel.test.ts:74`; local `:405` (secuencia `begin` → `fuel_logs` → `vehicles`)
- R10: [x] `api/vehicles.test.ts:421` (vehículo y repostajes intactos con otros campos en el PATCH); `shared/domain/fuel.test.ts:74`; local `:405`
- R11: [x] `shared/domain/stats.test.ts:450` (parcial y `missedPrevious` en cada energía) y `:494`; `api/stats.test.ts:173`; local `:1103`
- R12: [x] `shared/domain/stats.test.ts:464`; `api/stats.test.ts:173`
- R13: [x] `shared/domain/stats.test.ts:476`; `api/stats.test.ts:173`
- R14: [x] `shared/domain/stats.test.ts:488`; `api/stats.test.ts:173`
- R15: [x] `shared/domain/stats.test.ts:516` (`toEqual` completo en gasolina y eléctrico); `toEqual` previos de `api/stats.test.ts`, solo con `byEnergy: null` añadido
- R16: [x] `shared/domain/data-export-builder.test.ts:241`; `local/local-export.test.ts:107`; `api/data-import.test.ts:1072`
- R17: [x] `api/data-import.test.ts:1072` (leído de la BD y reexportado)
- R18: [x] `api/data-import.test.ts:1095`; `shared/schemas/data-export.test.ts:270`
- R19: [x] `api/data-import.test.ts:1125` (ruta exacta; BD y disco intactos); `shared/schemas/data-export.test.ts:284`
- R20: [x] `api/data-import.test.ts:1141` (siete cambios de tipo)
- R21: [x] `shared/csv-import/parse.test.ts:126`; `api/csv-import.test.ts:432`; `local/local-csv-import.test.ts:419`
- R22: [x] `shared/csv-import/drivvo.test.ts:271`; `api/csv-import.test.ts:405`; `local/local-csv-import.test.ts:391`
- R23: [x] `shared/csv-import/parse.test.ts:139`; `api/csv-import.test.ts:405`; `local/local-csv-import.test.ts:391`
- R24: [x] `shared/csv-import/keys.test.ts:92`; `api/csv-import.test.ts:405`; `local/local-csv-import.test.ts:391`

## Tasks
- T1..T22: [x]

## Comprobaciones pedidas

- **Invariante:** se cumple en los cinco puntos de escritura. API y local usan las mismas funciones de `@ikrive/shared`, con el mismo orden (404, energía, precio calculado, fecha y odómetro) y los mismos `errors`.
- **Migración 0019:** añade la columna y actualiza solo los `electric`. El snapshot encadena con el `id` de `0018` y su única otra diferencia es la columna `energy`; el journal tiene `idx` 19 y un `when` posterior.
- **Cambio de `fuelType`:** una transacción en la API (`updateRelabellingFuelLogs`) y otra en local. El rechazo ocurre antes de cualquier escritura.
- **Estadísticas:** cada energía se calcula sobre sus repostajes filtrados. Fuera de un PHEV se llaman las mismas funciones con los mismos datos que antes.
- **Zip:** un script en el scratchpad confirma que omitir `energy` en `ImportPlan.fuelLogs` (TS2345) o en `NewFuelLogRow` (TS2322) no compila.
- **CSV fuera de un PHEV:** `charges` es false, así que se ignora la energía que indica Drivvo y kWh en un gasolina sigue siendo `unit_mismatch`.
- **Tests existentes:** solo ganan `energy`, `byEnergy: null`, el `fuelType` obligatorio de la entrada de estadísticas y cambios de tipos o de helpers. `computes the same stats as computeVehicleStats` pasa a `it.each` y conserva sus aserciones en gasolina. El diff del snapshot CSV son 654 líneas `"energy": "fuel"` añadidas y ninguna eliminada.

## Verificación

- `pnpm harness`: verde, ejecutado en esta revisión.
- `pnpm harness --full`: verde según el leader, en este mismo árbol. No se ha repetido, por el límite de CPU.
- Ejecutados en esta revisión, de uno en uno y con `--maxWorkers=4`: 6 archivos de `apps/api` (129 tests) y 4 de `local` (70 tests), todos en verde.

## Checkpoints
- C1: [x]
- C2: [x]
- C3: [x] `csv-import/apply.ts` y el comentario de `keys.ts` no figuran en la tabla del design; son el ajuste de tipos y de documentación que exige `energy` obligatoria.
- C4: [x]
- C5: [x]
- C6: [x] Sin UI nueva: no aplican capturas.
- C7: [x]

## Hallazgos

Ninguno que bloquee.

## Avisos para el humano (no bloquean)

- Hasta #128, la web muestra las cargas de un PHEV en litros o galones y un error genérico al salir de PHEV con repostajes no admitidos. Está en los riesgos del spec: no publicar una versión entre #127 y #128.
- En los 400 nuevos, la API rellena además `detail` con el mensaje y el modo local lo omite. Es el patrón previo (`computedFuelPriceIssue`); `title` y `errors` coinciden.

## Cambios requeridos

Ninguno.
