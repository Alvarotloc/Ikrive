# #127 plug-in-hybrid-api: modelo y escritura de repostajes

Solo he leído código, no he ejecutado tests. Las rutas son relativas a `/home/alvaro/dev/personal/ikrive/`.

**Lo principal**
- La unidad de un repostaje no se guarda: se deriva al leer, con `fuelQuantityUnit(vehicle.fuelType, volumeUnit)`. Para distinguir combustible de carga hace falta un dato nuevo por fila.
- Ni el service ni el DataSource local leen hoy `fuelType` al escribir un repostaje.
- Cambiar `fuelType` con repostajes ya guardados se acepta sin avisar y reinterpreta la unidad de todos ellos.

## 1. Shared

**Tipos y unidad**
- `packages/shared/src/enums.ts:10-12`: `FUEL_QUANTITY_UNITS = ['l','gal','kwh']`. `:24-34`: `FUEL_TYPES` (gasoline, diesel, hybrid, plugin_hybrid, electric, lpg, cng, other).
- `packages/shared/src/domain/fuel.ts:7-9`: `fuelType === 'electric' ? 'kwh' : volumeUnit`. Es la única comparación con `'electric'` en código de producción. No hay ninguna con `'plugin_hybrid'`.

**Vehículo** (`packages/shared/src/schemas/vehicles.ts`)
- `fuelType` tiene default `gasoline` al crear (`:18`), es opcional y sin default en el PATCH (`:35`) y aparece en el DTO (`:69`).

**Repostaje** (`packages/shared/src/schemas/fuel-logs.ts`)
- Campos base en `:7-19`: `quantity` positiva y ≤ 10 000; los precios, positivos y ≤ `MONEY_MAX` = 1 000 000 000 (`common.ts:18-21`); `odometer` entero de 0 a 9 999 999 (`common.ts:15`). Los topes no dependen de la unidad.
- Crear (`:45-59`): exige al menos un precio y calcula el otro. PATCH (`:63-66`): parcial y sin defaults. DTO en `:70-82`.
- Son `z.object` normales: una clave desconocida se descarta sin error. Un cliente que envíe hoy el campo nuevo no recibe un 400.
- Cálculo (`domain/fuel.ts:27-53`): total a 2 decimales y precio unitario a 3. Si llegan los dos, se respetan. Al editar solo la cantidad, se conserva el total y se recalcula el unitario.
- `computedFuelPriceIssue` (`:27-42`) rechaza un precio calculado que supere `MONEY_MAX` o redondee a 0, y lo asigna al campo enviado.

**Usos de `fuelQuantityUnit`**

| Uso | Lugar |
|---|---|
| Import CSV en la API | `apps/api/src/modules/csv-import/service.ts:55` |
| Import CSV local | `apps/web/src/lib/data-source/local/csv-import.ts:90` (y `csv-import.perf.ts:89`) |
| Asistente CSV | `apps/web/src/features/csv-import/csv-import-wizard.tsx:83` |
| Formato web | `apps/web/src/features/fuel/use-fuel-format.ts:24` |

`useFuelFormat` lo consumen `fuel-log-form.tsx:68`, `fuel-logs-section.tsx:83` y `features/stats/use-stats-format.ts:17`. Todos reciben un `fuelType` por vehículo, no por repostaje.

Los demás usos de los literales son etiquetas: `domain/sale-report.ts:179-180, 243-244` e i18n `es.json`/`en.json:308-309`. El informe de venta solo muestra el tipo de combustible.

**Otros consumidores del modelo**
- **Estadísticas:** `domain/stats.ts:10-17` (`StatsFuelLog` no tiene tipo de energía), `:137-160` (segmentos entre llenos, mezcla todos los logs) y `:248-287`. La respuesta (`schemas/stats.ts`) tiene un solo `consumption.average`, un `costPerDistance.fuel` y un `consumptionBySegment`.
- **Export:** `schemas/data-export.ts:70-76` usa `fuelLogFieldsSchema.required()`. El builder enumera los campos a mano (`domain/data-export-builder.ts:239-251`), igual que el import en la API (`modules/data-import/service.ts:228-241`).
- **Precedente para zips antiguos:** los campos de recurrencia se añaden **después** de `.required()` con `.default(null)`, porque `.required()` elimina los defaults (`data-export.ts:78-91`). `DATA_EXPORT_FORMAT_VERSION` siguió en 1 (`:21`). El import rechaza cualquier otra versión (`data-import/service.ts:84`).
- **CSV:**
  - Hay una sola unidad `target.quantity` por fichero; si difiere de la detectada, devuelve `unit_mismatch` sin convertir (`csv-import/parse.ts:85-87, 179`).
  - Drivvo ya detecta ranuras eléctricas (`drivvo.ts:71`), pero solo para rechazar la fila mixta con `mixed_fuel_units` (`:84-87`). Una fila solo eléctrica se importa como cantidad normal, también en un PHEV.
  - La clave de duplicados es `fuel|fecha|odómetro|cantidad|total` (`keys.ts:18-20`), sin tipo de energía.

## 2. Tabla y migraciones

**Tabla `fuel_logs`** (`packages/db/src/schema/fuel.ts:9-42`, migración `0009_fuel_logs.sql`)
- `quantity`, `total_price` y `price_per_unit` son `real`, en unidades del usuario (sin mililitros ni céntimos). `odometer` es entero.
- `full_tank` tiene default true y `missed_previous`, false.
- FK a `vehicles` (cascade) y a `odometer_readings` (set null).
- Índices: `(vehicle_id, date)` y único en `odometer_reading_id`.
- No hay CHECK aquí ni en ningún otro schema. Los enums son `text({ enum })`, que solo valida en TypeScript.

**Generar y aplicar**
- Se edita `packages/db/src/schema/`, se ejecuta `pnpm db:generate` y se commitea el SQL (`docs/PLAN.md:341-344`). La última es `0018_recurring_expenses`.
- API: `runMigrations` (`apps/api/src/db/client.ts:29-31`).
- Local: Vite empaqueta los mismos `.sql` y el journal (`apps/web/src/lib/data-source/local/migrations.ts:13-34`). `migrateLocal` aplica las pendientes en una transacción (`:47-75`) al abrir la base (`database.ts:42`). No hay que escribir nada aparte para local.

**Ejemplos**
- Columna con default: `0005_notifications.sql:19`, ``ALTER TABLE `user_settings` ADD `reminder_hour` integer DEFAULT 8 NOT NULL;``
- Columnas anulables: `0018_recurring_expenses.sql`.
- SQL retocado a mano: `0004_maintenance_schedules.sql:18-19`.

## 3. Escritura: servidor y local

**Compartido (`@ikrive/shared`):** schemas zod, `editedFuelPrices`, `computedFuelPriceIssue`, `validateOdometerWrite`, `fuelReadingChange` y `odometerConflictMessage`.

**Duplicado:** orquestación, `toDto`, orden del listado, transacciones con la lectura enlazada y los textos «Fuel log not found» y «The fuel log date cannot be in the future».
- API: `apps/api/src/modules/fuel-logs/{routes,service,repository}.ts`; crear en `service.ts:72-76` y editar en `:78-88`.
- Local: `apps/web/src/lib/data-source/local/fuel-logs.ts`; crear en `:76-93` y editar en `:95-132`.

**Dónde entraría una regla «energía según vehículo»**
- API: `requireVehicle` (`service.ts:30-32`) comprueba que existe pero no devuelve el vehículo.
- Local: `requireVehicle` sí devuelve la fila (`local/vehicles.ts:50-58`), pero `fuel-logs.ts` la ignora.
- `toDto` y los inserts propagan los campos con spread, así que una columna nueva pasa sola en crear, editar y aplicar el CSV. No pasa sola en stats (`apps/api/src/modules/stats/service.ts:25-35`, `local/stats.ts:22-31`) ni en export/import, que enumeran los campos.

**Errores** (RFC 7807 en ambos; local usa `local/problems.ts`)

| Caso | Respuesta |
|---|---|
| Schema inválido | 400 `Validation failed` con `errors[{path,message}]` |
| Precio calculado fuera de rango al editar | Igual; la API añade `detail` (`service.ts:82`), local no (`fuel-logs.ts:100`) |
| Fecha futura | 400 con `detail`, sin `errors` |
| Odómetro contradictorio | 409 |
| Vehículo o log inexistente o ajeno | 404 |

**Ojo:** el formulario web interpreta todo 409 como conflicto de odómetro y todo 400 sin `errors` como fecha futura (`apps/web/src/features/fuel/form.ts:97-104`). Un error nuevo debería ser un 400 con `errors`.

El mismo día se admiten lecturas en cualquier orden o iguales (`findOdometerConflict` en `domain/odometer.ts`): repostar y cargar con el mismo odómetro el mismo día no da conflicto.

## 4. Cambiar `fuelType` con repostajes

- Servidor (`apps/api/src/modules/vehicles/service.ts:80-85`) y local (`local/vehicles.ts:130-141`) actualizan sin mirar los repostajes: sin error, aviso ni conversión.
- De `gasoline` a `electric`, 40 L pasan a leerse como 40 kWh; al revés, igual. Entre tipos que no son `electric` no cambia nada.
- El consumo de las estadísticas conserva el número y cambia de etiqueta.

## 5. Tests existentes

- **Shared:** `domain/fuel.test.ts` (`:10-11` fija que `plugin_hybrid` usa el volumen), `schemas/fuel-logs.test.ts`, `domain/stats.test.ts`, `schemas/data-export.test.ts` (`:248` cubre el default de recurrencia en un zip v1), `domain/data-export-builder.test.ts`, `csv-import/{drivvo,keys,apply,parse}.test.ts` (`drivvo.test.ts:258`, fila mixta).
- **API:** `apps/api/test/fuel-logs.test.ts` (CRUD, precios, topes, lectura enlazada, propiedad), `stats.test.ts`, `csv-import.test.ts` (`:507`, unidades), `data-export.test.ts`, `data-import.test.ts` (`:968`, `:1031`, `:1178`, zips v1 antiguos), `vehicles.test.ts`.
- **Local:** `local-data-source.test.ts` (`:248-350` repostajes, `:980` stats iguales a shared), `database.test.ts` (mismo esquema y hashes que la API), `local-csv-import.test.ts`, `local-export.test.ts`. El snapshot `__snapshots__/csv-import-equivalence.json` probablemente cambie, porque `apps/web/src/test/csv-import-dataset.ts:335-342` vuelca todas las columnas salvo ids y fechas.
- **Web y E2E:** `fuel-log-form.test.tsx:241`, `fuel-logs-section.test.tsx:112`, `vehicle-stats-section.test.tsx:244`, `e2e/tests/fuel-stats.spec.ts`.
- **Huecos:** no he encontrado ningún test que cambie `fuelType` con repostajes guardados, ni ninguno de API o local con un `plugin_hybrid`.

## 6. Decisiones para el spec

1. **Filas de vehículos `electric`.** Con `NOT NULL DEFAULT 'fuel'`, sus repostajes quedarían marcados como combustible aunque sean kWh. Opciones: corregirlos con un `UPDATE` en la migración, columna anulable, o que el campo solo cuente en `plugin_hybrid`. Lo mismo vale para los zips antiguos: el default del schema no conoce el `fuelType` del vehículo.
2. **Campo omitido al crear.** ¿En un PHEV es obligatorio o equivale a combustible? La web actual no lo enviará hasta #128, así que exigirlo rompería su formulario para los PHEV. En los demás tipos, ¿se deduce del vehículo?
3. **Valor incompatible** (carga en gasolina, combustible en eléctrico): 400 con `errors` en el campo, o ignorarlo. ¿Se valida también al importar un zip?
4. **PATCH que cambia combustible por carga:** ¿se permite?, ¿obliga a reenviar la cantidad?, ¿qué pasa con los precios?
5. **Cambio de `fuelType` con repostajes:** bloquear, reasignar o conservar el tipo por fila. Es crítico al salir de `plugin_hybrid` con datos mezclados. Si se conserva por fila, pasar de `gasoline` a `electric` dejaría de reinterpretar los litros, lo que cambia el comportamiento actual.
6. **Firma de `fuelQuantityUnit`:** añadir el tipo de energía como parámetro. El uso en CSV es por fichero, no por fila.
7. **CSV en un PHEV:** ¿las filas eléctricas de Drivvo se importan como carga?, ¿la fila mixta se divide en dos o se sigue rechazando?, ¿cómo se indica la energía en Fuelio, LubeLogger y genérico?
8. **Clave de duplicados del CSV:** incluir la energía o no. Si se incluye, las filas ya guardadas deben seguir coincidiendo.
9. **Estadísticas:** forma de la respuesta sin romper la web actual (campos nuevos o reemplazo), si `fuel` sigue siendo la suma de ambos, y qué significan `fullTank` y `missedPrevious` en una carga. Cada consumo se calcularía sobre la distancia total entre llenos de su energía, no sobre los km hechos con ella.
10. **Export:** mantener `formatVersion` 1 con default, como en recurrencia. Una versión anterior de Ikrive descartaría el campo sin avisar y leería los kWh como litros.
11. **Topes:** ¿sirven los mismos 10 000 y 3 decimales para kWh? ¿Se admite una carga gratuita? Hoy el precio debe ser mayor que 0, también en eléctricos.
