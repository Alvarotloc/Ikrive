# Requirements — schedule-templates

Términos:

- **Plan**: `maintenance_schedule` existente; la interfaz lo llama «regla».
- **Sugerencia**: plantilla de plan definida como dato en `packages/shared`. No se guarda en la base de datos.
- **Pantalla de sugerencias**: página nueva `/vehicles/:id/suggested-schedules`.
- **Punto de partida**: «última vez» (fecha y km) con la que se guarda un plan.

«El sistema» es la web, con servidor y en modo local, salvo en R1–R6, que son funciones puras de `packages/shared`.

## Datos (packages/shared)

## R1
El sistema DEBE devolver, para cada combinación de tipo de vehículo, combustible y unidad de distancia, las sugerencias e intervalos de la tabla de `design.md`, en su orden.

## R2
SI el combustible es `electric` u `other` ENTONCES el sistema NO DEBE devolver sugerencias propias de un motor de combustión (aceite, filtros de aire y de combustible, bujías, correa y refrigerante).

## R3
CUANDO la unidad es `mi`, el sistema DEBE devolver cada intervalo de distancia en millas como el de km × 0,6, siempre un múltiplo de 1.000.

## R4
El sistema DEBE dar a toda sugerencia un intervalo en meses, tenga o no intervalo de distancia.

## R5
CUANDO se calculan los umbrales de aviso de una sugerencia, el sistema DEBE usar el 10 % de cada intervalo, con un máximo de 30 días y de 1.000 km o 600 mi.

## R6
CUANDO la última vez está vacía, el sistema DEBE tomar como punto de partida la fecha de hoy y la última lectura de km, o `null` si el vehículo no tiene lecturas, sin usar los datos de compra.

## Dónde se ofrece

## R7
CUANDO se crea un vehículo desde el formulario, el sistema DEBE abrir la pantalla de sugerencias de ese vehículo.

## R8
MIENTRAS el vehículo está activo, el sistema DEBE ofrecer en «Próximos mantenimientos» de su ficha un enlace a la pantalla de sugerencias.

## R9
MIENTRAS el vehículo está vendido o archivado, el sistema NO DEBE mostrar ese enlace.

## R10
CUANDO el usuario pulsa «Ahora no», el sistema DEBE ir a la ficha del vehículo sin crear ningún plan.

## Pantalla de sugerencias

## R11
CUANDO se abre la pantalla, el sistema DEBE mostrar todas las sugerencias del vehículo sin ninguna marcada.

## R12
El sistema DEBE mostrar siempre en la pantalla que los intervalos son orientativos y que manda el manual del fabricante.

## R13
CUANDO se marca una sugerencia, el sistema DEBE mostrar sus intervalos en meses y en distancia, rellenos y editables, y la última vez (fecha y km), vacía y editable.

## R14
El sistema DEBE explicar en la pantalla que, si la última vez se deja vacía, se cuenta desde hoy y puede que ya toque hacerlo.

## R15
MIENTRAS el vehículo no tiene lecturas de km, el sistema DEBE indicar que los planes sin km de la última vez solo cuentan por fecha.

## R16
DONDE el vehículo ya tiene planes de la categoría de una sugerencia, el sistema DEBE mostrar en ella los títulos de esos planes, sin impedir marcarla.

## R17
MIENTRAS no hay ninguna sugerencia marcada, el sistema DEBE tener desactivado el botón de añadir.

## Guardar

## R18
CUANDO el usuario confirma, el sistema DEBE crear un plan por cada sugerencia marcada, y solo por ellas, con los valores escritos.

## R19
CUANDO se crea un plan desde una sugerencia, el sistema DEBE guardar como título el nombre de la sugerencia en el idioma en que se muestra.

## R20
SI una sugerencia marcada tiene un valor no válido o ningún intervalo ENTONCES el sistema DEBE mostrar el error en su campo sin crear ningún plan.

## R21
SI la sugerencia de ITV está marcada sin fecha de la última vez ENTONCES el sistema DEBE pedir esa fecha en su campo sin crear ningún plan.

## R22
CUANDO se crean planes sin tocar los intervalos y con la última vez vacía en un vehículo sin historial, el sistema DEBE dejarlos en estado `ok`.

## R23
CUANDO se crean todos los planes marcados, el sistema DEBE ir a la ficha del vehículo, que los muestra.

## R24
SI falla la creación de un plan ENTONCES el sistema DEBE detenerse, conservar los ya creados, indicar cuántos se han añadido y dejar marcados con sus valores solo los que faltan.

## General

## R25
MIENTRAS la app está en modo local, el sistema DEBE ofrecer y guardar las sugerencias en el teléfono sin llamar a ningún servidor.

## R26
El sistema DEBE tener todos los textos nuevos, incluido el nombre de cada sugerencia, en `es` y en `en`.

## Cobertura del acceptance

| Criterio de `feature_list.json` | Requirements |
|---|---|
| Función pura según tipo, combustible y unidad, con tests | R1, R2, R3, R4, R5 |
| Tras crear un vehículo y desde su ficha, elegir y cambiar intervalo y última vez | R6, R7, R8, R9, R11, R13, R14, R15, R16, R18, R19, R20, R21, R22, R23, R24 |
| Ningún plan sin confirmarlo, y se puede omitir | R10, R11, R17, R18 |
| Intervalos orientativos; manda el manual del fabricante | R12 |
| Servidor y modo local | R25 |
| Textos en `es` y en `en` | R26 |
| `pnpm harness --full` en verde | Última task |
