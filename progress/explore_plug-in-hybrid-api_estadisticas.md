# Informe: estadísticas y #127 `plug-in-hybrid-api`

Solo lectura del código; no he ejecutado tests. Rutas relativas a `/home/alvaro/dev/personal/ikrive/`. «Inferencia» marca lo que deduzco y no está escrito en el código.

## Lo esencial
- `computeVehicleStats` no conoce ninguna unidad: suma `quantity` sin más. Una carga guardada en un PHEV se sumaría hoy como litros.
- La unidad no viaja en la respuesta. La web la deduce de `vehicle.fuelType` y `settings.volumeUnit`, y para `plugin_hybrid` siempre da L o gal.
- Los importes (gasto, coste por km, coste total) siguen siendo correctos al mezclar. Falla lo que use `quantity`: consumo medio, tramos y formato de cada repostaje.
- Vía compatible con la web actual (inferencia): en un PHEV, `consumption.average` y `series.consumptionBySegment` solo con combustible, y lo eléctrico en campos nuevos. La lista de repostajes seguiría mostrando las cargas en «L» hasta #128.

## 1. Funciones puras (`packages/shared/src/domain/stats.ts`)
Entrada `StatsFuelLog` (:10-17): `date, odometer, quantity, totalPrice, fullTank, missedPrevious`. No lleva tipo de energía.

| Función | Algoritmo y precisión | Casos límite |
|---|---|---|
| `distanceDriven(readings)` :91 | última lectura − primera | <2 lecturas → `null` |
| `distanceByMonth(readings)` :102 | interpolación lineal por días, entero en cada día 1; la serie suma lo recorrido | <2 → `[]` |
| `rawSegments(logs)` :137 (privada) | ordena por fecha y odómetro; tramo de lleno a lleno; suma lo posterior al lleno inicial, incluido el final | ver abajo |
| `consumptionSegments(logs)` :163 | cantidad × 100 / distancia; consumo a 2 decimales, cantidad a 3 | sin tramos → `[]` |
| `averageConsumption(logs)` :173 | Σ cantidad / Σ distancia × 100, sin redondeo previo; 2 decimales | sin tramos → `null` |
| `costPerDistance(total, distance)` :183 | 3 decimales | distancia `null` o ≤0 → `null` |
| `spendingByCategory` :189 y `spendingByExpenseCategory` :200 | mantenimiento y gastos; céntimos, de mayor a menor | el combustible no entra |
| `spendingByMonth(logs, records, expenses)` :214 | `{month, fuel, maintenance, expenses}`; meses sin huecos, a 0 | sin datos → `[]` |
| `computeVehicleStats(input)` :248 | lo agrega todo | `ratio` (:54) evita `NaN`/`Infinity` |

Reglas de `rawSegments`:
- Los parciales anteriores al primer lleno se ignoran (:143-147).
- `missedPrevious` en cualquier repostaje posterior al lleno inicial, incluido el final, descarta el tramo (:149-152). En el lleno inicial no afecta.
- Distancia 0 descarta el tramo, pero el segundo lleno pasa a ser el nuevo inicio (:151-157).

Coste:
- Por km (:266-271): **todo** el `totalPrice` / distancia **total** entre lecturas, no la de los tramos. `total` = combustible + mantenimiento + gastos, sin compra.
- Coste total de propiedad (:277): compra (0 si falta) + combustible + mantenimiento + gastos.

Unidad: `fuelQuantityUnit(fuelType, volumeUnit)` en `domain/fuel.ts:7` (`electric` → `kwh`; el resto, PHEV incluido, → `volumeUnit`). `resolveFuelPrices` (:27) y `editedFuelPrices` (:42) no dependen de la unidad.

## 2. Schema, endpoint y local
- `packages/shared/src/schemas/stats.ts:12-55`, `vehicleStatsSchema`: `consumption: { average }` (:20), `costPerDistance` (:21-27), `spending` (:28-39), `series.consumptionBySegment` con `{startDate, endDate, distance, quantity, consumption}` (:42-50), `series.spendingByMonth` (:51-53). Ningún campo de unidad.
- API: `GET /vehicles/:id/stats`, `apps/api/src/modules/stats/routes.ts:9-18`. `stats/service.ts:18-43` carga vehículo, lecturas, repostajes, mantenimientos y gastos; no lee ajustes.
- Local: `apps/web/src/lib/data-source/local/stats.ts:10-36`, misma función y mismas entradas.
- **Ambos copian los campos del repostaje uno a uno** (API `service.ts:28-35`, local `stats.ts:24-31`): un campo nuevo no llega a la función si no se añade en los dos.
- Los valores no se convierten (R22 de `specs/vehicle-stats-api/requirements.md`). El diseño de esa spec dejó fuera el consumo separado de los PHEV (`design.md:115`).
- La tabla tampoco guarda unidad: `packages/db/src/schema/fuel.ts:22`, «Unit derived on read».

## 3. Consumidores
«Mal» = con litros y kWh mezclados sin cambiar el cálculo.

| Consumidor | Usa | Con mezcla |
|---|---|---|
| Consumo medio, `apps/web/src/features/stats/vehicle-stats-section.tsx:31-35` | `consumption.average` | **Mal**: L+kWh con etiqueta «L/100 km» |
| Gráfico de consumo, `stats-charts.tsx:276-324` | `consumptionBySegment`, una sola línea | **Mal**: valores y tramos (una carga «llena» cerraría un tramo de gasolina) |
| Unidad, `use-stats-format.ts:17`, `format.ts:47` | `fuelType` | Una sola unidad por vehículo |
| Lista de repostajes, `apps/web/src/features/fuel/fuel-logs-section.tsx:83-100` | `useFuelFormat(fuelType)` | **Mal**: «12 L» y «€/L» en una carga |
| Formulario, `fuel-log-form.tsx:68,128-130` | igual | Etiqueta «L» al editar una carga |
| Combustible por km y coste total, `vehicle-stats-section.tsx:36-63` | importes | Correcto si `fuel` incluye ambas energías; el texto dice «Combustible» |
| Gasto por mes, `stats-charts.tsx:326-377` | importes | Correcto, misma salvedad |
| Gasto por categoría y distancia | sin repostajes / odómetro | Sin cambios |
| CSV: API `csv-import/service.ts:55`, local `local/csv-import.ts:90`, asistente `csv-import-wizard.tsx:83` | una unidad destino por vehículo | No admite cargas en un PHEV. `drivvo.ts:85-87` rechaza filas mixtas (`mixed_fuel_units`) |
| Duplicados CSV, `packages/shared/src/csv-import/keys.ts:18-20` | fecha, odómetro, cantidad y total | Carga y repostaje con los mismos valores serían duplicados |
| Export/import: `data-export-builder.ts:239`, `apps/api/src/modules/data-import/service.ts:228-243` | campos copiados uno a uno | Se perdería el tipo de energía. Un zip antiguo necesita un `.default(...)` tras `.required()`, como hacen los gastos en `schemas/data-export.ts` |

Sin relación con cantidades ni consumo:
- **PDF de venta**: solo recibe `fuelType`, lecturas y mantenimientos (`domain/sale-report.ts:30-41`) y usa `roundMoney` de stats (:6).
- **Notificaciones, calendario y planes**: usan lecturas de odómetro. Una carga les afectaría solo porque cada repostaje crea una lectura `fuel`.
- **Resto de la ficha**: `routes/_app/vehicles/$vehicleId/index.tsx` calcula km/año desde lecturas (:61). Es la única página que carga `statsQuery` (:44, :188).

**OpenAPI**: sale de los schemas zod (`apps/api/src/lib/openapi.ts:70-74`) y se actualiza sola. Los campos que no estén en `vehicleStatsSchema` tampoco saldrían en la respuesta (inferencia: zod los descarta al serializar).

**Cliente HTTP**: `lib/data-source/http.ts:160` solo tipa la respuesta, no la valida, así que añadir campos no rompe la web actual. Quitar o renombrar `consumption.average` o `consumptionBySegment` sí.

**Editar desde la web actual**: su formulario no conocerá el campo nuevo. El PATCH debe conservarlo si falta y el POST tomar «combustible» por defecto. `updateFuelLogSchema` (`schemas/fuel-logs.ts:63-66`) redefine los flags sin defaults justo por eso.

## 4. Tests existentes
- `packages/shared/src/domain/stats.test.ts`: distancia (:44), consumo con parciales, olvidados y distancia 0 (:96-158), costes (:160-369), sin `NaN` (:372).
- `packages/shared/src/domain/fuel.test.ts:5-13`: **fija PHEV → `volumeUnit`**. Cambia si cambia la firma.
- `packages/shared/src/schemas/fuel-logs.test.ts` y `apps/api/test/fuel-logs.test.ts`: validación, precios y lectura vinculada.
- `apps/api/test/stats.test.ts` (:97, :111, :134, :190): `toEqual` de la respuesta completa. **Fallarán con cualquier campo nuevo** que se devuelva siempre.
- `apps/web/.../local/local-data-source.test.ts:980`: local = `computeVehicleStats`; copia los campos a mano.
- Web: `features/stats/vehicle-stats-section.test.tsx` (kWh en eléctrico :244), `format.test.ts`, `category-spending.test.ts`, `features/fuel/fuel-logs-section.test.tsx:112`, `fuel-log-form.test.tsx:241`. `features/vehicles/vehicle-page-history.test.tsx:59` tiene un objeto tipado `VehicleStats`: un campo obligatorio nuevo rompe el typecheck.
- CSV y zip: `csv-import/*.test.ts` (fila mixta en `drivvo.test.ts:258`), `schemas/data-export.test.ts`, `data-export-builder.test.ts`, `apps/api/test/{csv-import,data-import}.test.ts` y el snapshot local `csv-import-equivalence.json`.
- E2E: `e2e/tests/fuel-stats.spec.ts` (6 L/100 km).
- No he encontrado ningún test de estadísticas con `plugin_hybrid`; solo aparece en `fuel.test.ts`.

## 5. Decisiones para el spec
1. **«Lleno» en una carga**: ¿`fullTank` = 100 % (o el límite habitual)? Muchas cargas son parciales, y sin dos llenas no habría consumo eléctrico.
2. **Reparto de km**: los datos no dicen con qué energía se hizo cada km.
   - (a) Cada energía sobre todos los km entre sus propios llenos: solo exige filtrar por energía y reutilizar `rawSegments`. Son consumos combinados (p. ej. 3 L/100 km **y** 10 kWh/100 km), no «en modo eléctrico». Es la que menos cambia el código.
   - (b) Pedir los km eléctricos: dato y formulario nuevos.
3. **`missedPrevious`**: ¿anula solo los tramos de su energía? Con (a), lo natural es que sí.
4. **Coste por km**: ¿`costPerDistance.fuel` y `spending.fuel` suman ambas energías (la web actual sigue cuadrando) con desglose aparte, o `fuel` pasa a ser solo combustible? Lo segundo descuadra el desglose del coste total en la web actual.
5. **Forma de la respuesta**: ¿campos eléctricos siempre presentes (`null`/`[]`) o solo en PHEV? ¿Y en un `electric`, siguen los kWh en `consumption.average`? Moverlos rompería la web actual.
6. **Unidad**: ¿se añade a la respuesta o se sigue deduciendo?
7. **Lista de repostajes hasta #128**: una carga creada por API, zip o CSV saldría en «L». ¿Se acepta o #127 incluye un ajuste mínimo de formato?
8. **Cambio de `fuelType`**: ¿qué pasa con las cargas si un PHEV pasa a gasolina, o con los repostajes de un eléctrico que pasa a PHEV? Hoy la unidad se reinterpreta sin aviso.
9. **Carga en un vehículo que no es PHEV**: rechazarla en POST, PATCH y zip, y decidir si el campo se devuelve en esos vehículos.
10. **Carga sin coste**: `totalPrice` y `pricePerUnit` exigen > 0 (`schemas/fuel-logs.ts:14-15`), así que una carga gratuita no se puede registrar.
11. **Odómetro obligatorio en cada carga**: también crea una lectura y entra en la validación de conflictos. Es incómodo con cargas diarias.
12. **CSV**: cómo indicar la energía por fila, qué hacer con las filas mixtas de Drivvo (¿dividirlas en dos?) y si la clave de duplicados incluye la energía sin dejar de reconocer lo ya importado.
13. **Zip nuevo en un servidor antiguo**: `formatVersion` es 1 (`schemas/data-export.ts:21`). Si no sube, un servidor antiguo podría importar las cargas como litros (inferencia).
