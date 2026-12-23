# Requirements — plug-in-hybrid-web

Términos:

- **PHEV**: vehículo con `fuelType: 'plugin_hybrid'`.
- **Energía** de un repostaje: `fuel` (en la unidad de volumen del usuario) o `electricity` (una **carga**, en kWh).
- **Textos de carga**: las variantes «carga» de los textos de repostaje, en `design.md` › i18n.

«El sistema» es la web, con servidor y en modo local.

## Formulario de repostaje

## R1
CUANDO se abre el formulario de repostaje de un PHEV, para crear o para editar, el sistema DEBE mostrar una elección obligatoria entre «Combustible» y «Carga eléctrica».

## R2
MIENTRAS el vehículo no es un PHEV, el sistema NO DEBE mostrar esa elección ni enviar `energy` al guardar.

## R3
CUANDO se abre el formulario para crear un repostaje en un PHEV, el sistema DEBE proponer «Combustible».

## R4
CUANDO se abre el formulario para editar un repostaje de un PHEV, el sistema DEBE marcar la energía que tiene guardada.

## R5
MIENTRAS el formulario de un PHEV está abierto, el sistema DEBE rotular la cantidad y el precio por unidad con la unidad de la energía elegida.

## R6
CUANDO se cambia la energía elegida, el sistema DEBE conservar todos los valores del formulario.

## R7
CUANDO se guarda el formulario de un PHEV, nuevo o editado, el sistema DEBE enviar la energía elegida.

## R8
MIENTRAS está elegida «Carga eléctrica» en un PHEV, el sistema DEBE rotular las casillas de lleno y de repostaje saltado con los textos de carga.

## Lista de repostajes

## R9
El sistema DEBE mostrar la cantidad y el precio por unidad de cada repostaje en la unidad de su propia energía.

## R10
MIENTRAS el vehículo es un PHEV, el sistema DEBE indicar con texto en cada fila si es «Combustible» o «Carga».

## R11
DONDE el repostaje es una carga de un PHEV, el sistema DEBE usar los textos de carga en su distintivo, en sus acciones de editar y eliminar, en la confirmación de borrado y en los avisos de guardado y borrado.

## Cambio de tipo de combustible

## R12
SI al guardar un vehículo la respuesta es un 400 con un error en `fuelType` ENTONCES el sistema DEBE mostrar en ese campo, sin perder lo escrito, qué repostajes impiden el cambio y cómo resolverlo.

## Estadísticas de un PHEV

## R13
CUANDO se muestran las estadísticas de un PHEV, el sistema DEBE mostrar por separado el consumo medio de combustible y el eléctrico, cada uno en su unidad.

## R14
SI una energía no tiene datos suficientes para su consumo medio ENTONCES el sistema DEBE mostrar «—» y lo que falta para esa energía, sin alterar el consumo de la otra.

## R15
MIENTRAS se muestra un consumo medio de un PHEV, el sistema DEBE indicar que se mide sobre toda la distancia recorrida.

## R16
CUANDO se muestran los gráficos de un PHEV, el sistema DEBE dibujar el consumo por tramo de cada energía en un gráfico propio, con su título y su unidad.

## R17
SI una energía no tiene tramos ENTONCES el sistema DEBE mostrar en su gráfico lo que falta para esa energía.

## R18
CUANDO se muestra el coste de energía por distancia de un PHEV, el sistema DEBE rotularlo como suma de combustible y cargas, con el desglose de cada uno.

## R19
CUANDO se muestra el coste total de un PHEV, el sistema DEBE desglosar por separado el gasto en combustible y en cargas.

## R20
CUANDO se muestra el gasto por mes de un PHEV, el sistema DEBE nombrar «Combustible y cargas» la serie que suma ambos.

## R21
MIENTRAS `byEnergy` es `null`, el sistema DEBE mostrar las mismas cifras, gráficos y textos que antes de esta feature.

## General

## R22
MIENTRAS la app está en modo local, el sistema DEBE guardar y mostrar las cargas de un PHEV sin llamar a ningún servidor.

## R23
El sistema DEBE tener todos los textos nuevos en `es` y en `en`.

## Cobertura del acceptance

| Criterio de `feature_list.json` | Requirements |
|---|---|
| Para un PHEV, el formulario pregunta si es combustible o carga y usa la unidad correspondiente | R1, R3, R4, R5, R6, R7, R8 |
| Las estadísticas y gráficos muestran los dos consumos por separado | R13, R14, R15, R16, R17, R18, R19, R20 |
| El resto de tipos de vehículo no cambia | R2, R9, R21 |
| Tests de componente cubren el formulario y las estadísticas de un PHEV | R1–R8 y R13–R20 (T4, T10) |
| Todos los textos existen en `es` y en `en` | R23 |
| `pnpm harness --full` en verde | Última task |
| Avisos de #127: cargas en litros y error genérico al salir de PHEV | R9, R10, R11, R12 |
