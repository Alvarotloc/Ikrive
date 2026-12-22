# Requirements — plug-in-hybrid-api

Términos:

- **PHEV**: vehículo con `fuelType: 'plugin_hybrid'`.
- **Energía** (`energy`) de un repostaje: `'fuel'` (cantidad en la unidad de volumen del usuario) o `'electricity'` (una carga, cantidad en kWh).
- **Energías admitidas** por un vehículo: PHEV → `fuel` y `electricity`; `electric` → solo `electricity`; el resto → solo `fuel`.
- **Energía por defecto**: `electricity` en un `electric`; `fuel` en los demás, PHEV incluido.
- **400 de campo**: `application/problem+json` con título `Validation failed` y `errors: [{ path, message }]`.

Salvo que se diga otra cosa, «el sistema» es la API y también el `DataSource` local.

## Repostajes

## R1
CUANDO se crea un repostaje con una `energy` admitida por el vehículo, el sistema DEBE guardarla y devolverla en la respuesta, en la lista y, en la API, en el detalle.

## R2
CUANDO se crea un repostaje sin `energy`, el sistema DEBE guardarlo con la energía por defecto del vehículo.

## R3
SI al crear o editar un repostaje se envía una `energy` no admitida por el vehículo ENTONCES el sistema DEBE responder con un 400 de campo en `energy` sin guardar nada.

## R4
CUANDO se edita un repostaje sin enviar `energy`, el sistema DEBE conservar la que tenía.

## R5
CUANDO se edita un repostaje de un PHEV enviando otra `energy`, el sistema DEBE cambiarla y mantener la cantidad y los precios que no se envíen.

## R6
El sistema DEBE derivar la unidad de una cantidad de su energía: kWh para `electricity` y la unidad de volumen del usuario para `fuel`.

## Datos existentes

## R7
CUANDO se aplica la migración, el sistema DEBE dejar los repostajes de los vehículos `electric` como `electricity` y todos los demás, incluidos los de un PHEV, como `fuel`, sin cambiar su cantidad, sus precios ni sus demás campos, ni los vehículos.

## Cambio de tipo de combustible

## R8
CUANDO se cambia el `fuelType` de un vehículo a un tipo que admite la energía de todos sus repostajes, el sistema DEBE guardar el cambio sin modificar los repostajes.

## R9
CUANDO se cambia el `fuelType` entre dos tipos que no son `plugin_hybrid` y el nuevo no admite la energía de los repostajes, el sistema DEBE asignar a todos la energía del tipo nuevo, conservando cantidad y precios, en la misma transacción que el cambio.

## R10
SI se cambia el `fuelType` de un PHEV a un tipo que no admite la energía de alguno de sus repostajes ENTONCES el sistema DEBE responder con un 400 de campo en `fuelType` sin modificar el vehículo ni sus repostajes.

## Estadísticas

## R11
CUANDO se calculan las estadísticas de un PHEV, el sistema DEBE devolver en `byEnergy.fuel` y `byEnergy.electricity` el consumo medio y los tramos de cada energía, calculados solo con los repostajes de esa energía (llenos, parciales y `missedPrevious` incluidos).

## R12
CUANDO se calculan las estadísticas de un PHEV, el sistema DEBE devolver en cada entrada de `byEnergy` el gasto de esa energía y su coste por unidad de distancia sobre la distancia total recorrida.

## R13
CUANDO se calculan las estadísticas de un PHEV, el sistema DEBE sumar combustible y cargas en `costPerDistance.fuel`, `costPerDistance.total`, `spending.fuel`, `spending.total` y `series.spendingByMonth[].fuel`.

## R14
CUANDO se calculan las estadísticas de un PHEV, el sistema DEBE devolver en `consumption.average` y `series.consumptionBySegment` solo el consumo de combustible.

## R15
MIENTRAS el vehículo no es un PHEV, el sistema DEBE devolver `byEnergy: null` y los demás campos de las estadísticas con los mismos valores que antes de esta feature.

## Export e import en zip

## R16
El sistema DEBE incluir la `energy` de cada repostaje en el `data.json` del export, con `formatVersion` 1.

## R17
CUANDO la API importa un zip, el sistema DEBE guardar cada repostaje con la `energy` del documento.

## R18
CUANDO la API importa un zip cuyos repostajes no tienen `energy`, el sistema DEBE importarlos con la energía por defecto de su vehículo.

## R19
SI el zip contiene un repostaje con una `energy` no admitida por su vehículo ENTONCES la API DEBE responder 400 con `errors` en la ruta de ese campo sin importar nada.

## R20
CUANDO se exporta un vehículo con repostajes cuyo `fuelType` se ha cambiado, el sistema DEBE generar un zip que la API acepta y que conserva la energía de cada repostaje.

## Import CSV

## R21
CUANDO se importa un CSV, el sistema DEBE guardar con la energía por defecto del vehículo todo repostaje al que no se apliquen R22 ni R23.

## R22
CUANDO se importa en un PHEV un CSV de Drivvo con una fila cuyos combustibles son todos eléctricos, el sistema DEBE guardarla como `electricity`.

## R23
CUANDO se importa un CSV en un PHEV con `sourceUnits.quantity: 'kwh'`, el sistema DEBE guardar como `electricity` todos sus repostajes en vez de rechazar el fichero por unidades distintas.

## R24
CUANDO se importa un CSV cuyo repostaje coincide en fecha, km, cantidad y total con uno guardado, el sistema DEBE contarlo como duplicado aunque la energía sea distinta.

## Cobertura del acceptance

| Criterio de `feature_list.json` | Requirements |
|---|---|
| Cada repostaje de un `plugin_hybrid` indica si es combustible o carga; el resto no admite mezclarlos | R1, R2, R3, R4, R5, R6, R8, R9, R10 |
| Consumo por separado y coste por km con ambos (tests en `packages/shared`) | R11, R12, R13, R14, R15 |
| Los vehículos no cambian y los repostajes que ya tenga un `plugin_hybrid` siguen siendo de combustible, con la misma cantidad y precio | R7 |
| `DataSource` local y zip lo soportan; un zip antiguo se sigue importando | R1–R15 (local), R16, R17, R18, R19, R20 |
| Import CSV (descripción de la feature) | R21, R22, R23, R24 |
| `pnpm harness --full` en verde | Última task |
