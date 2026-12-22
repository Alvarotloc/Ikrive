# Design — plug-in-hybrid-api

## Idea

Cada repostaje guarda su energía (`fuel` o `electricity`). La fila deja de depender del `fuelType` del vehículo para saber su unidad, y se mantiene siempre esta **invariante**:

> Todo repostaje guardado tiene una energía admitida por el tipo de combustible de su vehículo.

La protegen los cinco puntos de escritura: crear/editar repostaje, cambiar `fuelType`, import CSV, import zip y la migración. De ella se deduce que todo zip exportado se puede reimportar y que un eléctrico nunca tiene filas `fuel`.

**Frontera con #128:** aquí no cambia la interfaz. La web actual sigue funcionando: POST sin `energy` → energía por defecto; PATCH sin `energy` → se conserva; las estadísticas solo ganan un campo.

## Base de datos

`packages/db/src/schema/fuel.ts`: `energy: text({ enum: FUEL_ENERGIES }).notNull().default('fuel')`, y se actualiza el comentario de `quantity`.

Migración `0019_fuel_log_energy` (`pnpm db:generate --name fuel_log_energy`) con un `UPDATE` añadido a mano (precedente: `0004`):

```sql
ALTER TABLE `fuel_logs` ADD `energy` text DEFAULT 'fuel' NOT NULL;--> statement-breakpoint
-- Added by hand: the logs of electric vehicles were already in kWh.
UPDATE `fuel_logs` SET `energy` = 'electricity' WHERE `vehicle_id` IN (SELECT `id` FROM `vehicles` WHERE `fuel_type` = 'electric');
```

La misma migración corre en el servidor y en el teléfono. SQLite exige el default para añadir una columna `NOT NULL`, pero ese default es peligroso: olvidar `energy` en un insert guardaría `fuel` sin error. Por eso los tipos de inserción lo hacen **obligatorio** (`typeof fuelLogs.$inferInsert & { energy: FuelEnergy }`) en `NewFuelLogRow`, en `ImportPlan.fuelLogs` y en los inserts locales. El test de ida y vuelta (T16) lo cubre además en ejecución.

## `packages/shared`

`enums.ts`: `FUEL_ENERGIES = ['fuel', 'electricity']` y `FuelEnergy`.

`domain/fuel.ts`:

```ts
export function fuelEnergiesOf(fuelType: FuelType): readonly FuelEnergy[]; // PHEV: ambas
export function defaultFuelEnergy(fuelType: FuelType): FuelEnergy;
export function fuelEnergyUnit(energy: FuelEnergy, volumeUnit: VolumeUnit): FuelQuantityUnit;
/** Sin cambios de firma ni de resultado: unidad de la energía por defecto del vehículo. */
export function fuelQuantityUnit(fuelType: FuelType, volumeUnit: VolumeUnit): FuelQuantityUnit;
/** Issue en `energy` si el vehículo no la admite; null si la admite o no se envía. */
export function fuelEnergyIssue(fuelType: FuelType, energy: FuelEnergy | undefined): { path: 'energy'; message: string } | null;
/** Qué hacer con los repostajes al cambiar el tipo de combustible (`stored`: energías distintas guardadas). */
export function fuelTypeChange(from: FuelType, to: FuelType, stored: readonly FuelEnergy[]):
  | { kind: 'keep' }
  | { kind: 'relabel'; energy: FuelEnergy }
  | { kind: 'rejected'; issue: { path: 'fuelType'; message: string } };
/** `target` del parser CSV; sustituye a los cuatro literales que hoy lo construyen. */
export function csvImportTarget(fuelType: FuelType, units: { distanceUnit: DistanceUnit; volumeUnit: VolumeUnit }):
  { distance: DistanceUnit; quantity: FuelQuantityUnit; charges: boolean };
```

`schemas/fuel-logs.ts`:

- `energy: z.enum(FUEL_ENERGIES).optional()` en `fuelLogFieldsSchema`, **sin default**: lo heredan crear y editar, así que un PATCH no lo reinicia y el servicio distingue «no enviado».
- `energy: z.enum(FUEL_ENERGIES)` en `fuelLogSchema` (siempre presente en la respuesta).
- La regla por vehículo no cabe en el esquema: se indica en la descripción del campo, que sale en OpenAPI.

### Cambio de `fuelType`

| De → a | Repostajes | Resultado |
|---|---|---|
| cualquiera → PHEV, o entre tipos de la misma energía | cualquiera | Se conservan (R8). Un `electric` que pasa a PHEV mantiene sus cargas en kWh |
| no PHEV → no PHEV de otra energía (`gasoline` ↔ `electric`) | con alguno | Se reetiquetan todos: 40 L pasan a 40 kWh, como hoy (R9) |
| PHEV → otro tipo | todos admitidos | Se conservan (R8) |
| PHEV → otro tipo | alguno no admitido | 400 en `fuelType`, no cambia nada (R10) |

La diferencia: fuera de un PHEV la energía se deduce del vehículo, así que cambiar el tipo es corregirlo (el alta propone gasolina por defecto). En un PHEV la energía es un dato de cada repostaje y no se reinterpreta. Para salir de un PHEV con datos mezclados, antes se corrige la `energy` de esos repostajes o se borran.

### Estadísticas (`domain/stats.ts`, `schemas/stats.ts`)

`VehicleStatsInput` gana `fuelType` y `StatsFuelLog` gana `energy`, ambos obligatorios: TypeScript señala los dos sitios que copian los campos a mano. La respuesta gana una sola clave:

```ts
byEnergy: null | {          // null si no es PHEV
  fuel: EnergyStats;
  electricity: EnergyStats;
}
EnergyStats = {
  consumption: number | null;            // L o gal / 100, kWh / 100
  costPerDistance: number | null;
  spending: number;
  consumptionBySegment: ConsumptionSegment[];
}
```

- Se reutilizan `averageConsumption`, `consumptionSegments` y `costPerDistance` sobre los repostajes filtrados por energía. Una carga no abre, cierra ni anula tramos de combustible, ni al revés.
- En un PHEV, `consumption.average` y `series.consumptionBySegment` son los de `byEnergy.fuel`. El resto de campos no cambia de significado: `fuel` sigue siendo el gasto en energía, con las cargas incluidas, y el desglose de la web actual sigue cuadrando con el total.
- Los dos consumos se miden sobre **todos** los km entre llenos de cada energía. Ejemplo: 3 L/100 km **y** 10 kWh/100 km a la vez, no «en modo eléctrico».

### Zip (`schemas/data-export.ts`, `domain/data-export-builder.ts`)

- `fuelLogExportSchema`: `energy: z.enum(FUEL_ENERGIES).nullable().default(null)` en el `.extend` posterior a `.required()` (precedente: recurrencia). `null` = «no consta: energía por defecto del vehículo». El export siempre escribe el valor real.
- `checkIntegrity`: si `energy` no es null y el vehículo no la admite, issue `vehicles.N.fuelLogs.N.energy`.
- `DATA_EXPORT_FORMAT_VERSION` sigue en 1.

### CSV (`csv-import/`)

- `target.charges?: boolean` (true en un PHEV). `unitsDiffer` acepta `quantity: 'kwh'` si `target.charges`.
- La fila `fuel` de `CsvRow` lleva `energy` obligatoria. La pone `parse.ts`: la que indique el adaptador, solo si `target.charges`; si no, `electricity` cuando la unidad resultante (`source.quantity ?? target.quantity`) es `kwh`, y `fuel` en otro caso.
- `drivvo.ts` indica `electricity` cuando todos los combustibles con datos de la fila son eléctricos (`isElectric`, ya existente).
- `csvRowKey` no cambia (R24).

## API y local

| Archivo | Cambio |
|---|---|
| `apps/api/src/modules/fuel-logs/service.ts` | `requireVehicle` devuelve el vehículo; `create` valida con `fuelEnergyIssue` y completa con `defaultFuelEnergy`; `update` valida la `energy` enviada |
| `apps/api/src/modules/fuel-logs/repository.ts` | `NewFuelLogRow` con `energy` obligatoria |
| `apps/api/src/modules/vehicles/{service,repository}.ts` | Si cambia `fuelType`: leer las energías distintas, `fuelTypeChange`, y actualizar vehículo y `energy` de los repostajes en una transacción |
| `apps/api/src/modules/stats/service.ts` | Pasar `fuelType` y `energy` |
| `apps/api/src/modules/data-import/{service,repository}.ts` | `energy: fuelLog.energy ?? defaultFuelEnergy(vehicle.fuelType)`; tipo obligatorio en `ImportPlan` |
| `apps/api/src/modules/csv-import/service.ts` | `csvImportTarget` |
| `apps/web/src/lib/data-source/local/{fuel-logs,vehicles,stats,csv-import}.ts` | Lo mismo que en la API, con los mismos textos de error. El export local ya lee todas las columnas |
| `apps/web/src/features/csv-import/csv-import-wizard.tsx`, `local/csv-import.perf.ts` | Solo sustituir el literal por `csvImportTarget`, para que el análisis previo use las reglas del import. El `.perf.ts` no se ejecuta |

**Contrato HTTP.** Sin rutas nuevas.

| Petición | Error nuevo |
|---|---|
| `POST`/`PATCH /api/vehicles/:id/fuel-logs[/:logId]` con `energy?` | 400 `Validation failed`, `errors[{ path: 'energy' }]` |
| `PATCH /api/vehicles/:id` | 400 `Validation failed`, `errors[{ path: 'fuelType' }]` |
| `POST /api/me/import` | 400 existente, `errors[{ path: 'vehicles.0.fuelLogs.0.energy' }]` |

Todos llevan `errors`, así que `formErrorFor` del formulario de repostajes no los confunde con fecha futura (400 sin `errors`) ni con conflicto de odómetro (409). Primero se comprueba el vehículo (404), luego la energía y después fecha y odómetro.

**Web.** Sin cambios visuales ni de i18n. Los fixtures tipados como `FuelLog` o `VehicleStats` necesitan el campo nuevo para compilar.

**Docs.** `docs/PLAN.md` (modelo de `fuel_logs`), `docs/self-hosting.md` (una versión anterior importa las cargas como combustible sin aviso) y `CHANGELOG.md`.

## Decisiones a validar (Gate 1)

| # | Decisión | Alternativa descartada y motivo |
|---|---|---|
| 1 | Los eléctricos guardan y devuelven `electricity`; la migración y los zips antiguos lo aplican | Usar `energy` solo en PHEV y `null` en el resto: obligaría a mirar el vehículo en cada lectura y a decidir qué significa `null` al cambiar de tipo |
| 2 | Un PHEV sin `energy` en el POST guarda `fuel` | Exigirla: rompería el formulario actual hasta #128 |
| 3 | Una energía incompatible da 400 | Ignorarla: guardaría kWh como litros sin avisar |
| 4 | Entre tipos no PHEV se reetiqueta, como hoy | Bloquear el cambio: quien dio de alta un eléctrico como gasolina tendría que borrar su historial |
| 5 | Salir de PHEV con energías no admitidas da 400 | Reetiquetar: convertiría cargas en litros. Conservarlas: mezclaría energías en un vehículo que no lo admite y el zip no se podría reimportar |
| 6 | Un PATCH puede cambiar la `energy` sin reenviar la cantidad | Exigirla: lo normal será corregir una carga apuntada como combustible, donde el número ya es correcto |
| 7 | `fuel` en gastos y costes incluye las cargas; el desglose va en `byEnergy` | Dejar en `fuel` solo combustible: el desglose de la web actual no sumaría el total |
| 8 | Consumos sobre todos los km entre llenos de cada energía | Pedir los km en modo eléctrico: exige un dato que casi nadie apunta |
| 9 | `fullTank` en una carga significa batería cargada hasta el nivel habitual, y sigue siendo true por defecto | Guardar el porcentaje de batería: dato y formulario nuevos |
| 10 | El zip incoherente se rechaza | Aceptarlo o corregirlo: escondería datos mal etiquetados. Ikrive no genera zips así |
| 11 | La clave de duplicados del CSV no incluye la energía | Incluirla: al reimportar un CSV, las cargas ya guardadas como combustible se duplicarían |

## Riesgos

- **Cargas mostradas en litros hasta #128.** Una carga creada por API, zip o CSV sale como «12 L» en la lista y el formulario web. Los datos y las estadísticas son correctos. Conviene no publicar una versión entre #127 y #128.
- **Error genérico al salir de PHEV.** Hasta #128, la web muestra «Algo ha ido mal» para el 400 de `fuelType`. Solo ocurre si hay cargas guardadas, o al pasar a eléctrico con repostajes de combustible.
- **PHEV con kWh ya apuntados como litros.** La migración no puede distinguirlos: quedan como combustible (lo pide el acceptance) y se corrigen con un PATCH de `energy`.
- **Carga parcial marcada como completa.** Distorsiona su tramo; en la media ponderada el efecto se compensa casi por completo entre tramos.
- **Tests y snapshot existentes.** Cambian por el campo nuevo los `toEqual` de `apps/api/test/stats.test.ts`, los del parser CSV y `csv-import-equivalence.json`. En el diff solo debe aparecer `energy` o `byEnergy: null`.
- **CPU.** Ninguna task necesita carga alta. Los tests, en una sola ejecución de Vitest a la vez y con 4 workers como máximo; `pnpm harness --full` lanza varias suites a la vez si no se limita, así que T22 lo ejecuta en serie.

## Fuera de alcance

- Formulario, lista, gráficos y mensajes de la web (#128).
- CSV: dividir en dos una fila de Drivvo que mezcla combustible y electricidad (sigue dando `mixed_fuel_units`), interpretar `FuelType`/`TankNumber` de Fuelio, una columna de energía en el CSV genérico y declarar kWh desde el asistente web. En un vehículo que no es PHEV, el CSV se comporta como hoy.
- Separar las cargas en el gasto por mes.
- Importar un zip en modo local (sigue en 501).

**Posibles features propias** (no añadidas a `feature_list.json`): cargas gratuitas, porque hoy el precio debe ser mayor que 0, y cargas sin odómetro, para quien enchufa a diario.
