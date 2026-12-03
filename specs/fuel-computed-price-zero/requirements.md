# Requirements — fuel-computed-price-zero

«Precio calculado»: el `totalPrice` o `pricePerUnit` que el sistema completa porque no llegó en la entrada (`resolveFuelPrices` al crear, `editedFuelPrices` al editar), ya redondeado: `totalPrice` a 2 decimales (`round(quantity × pricePerUnit, 2)`) y `pricePerUnit` a 3 (`round(totalPrice / quantity, 3)`). «Precio enviado»: el precio que sí llegó en la entrada. «Redondea a 0»: el precio calculado es `<= 0`, justo lo que rechaza `positive()` en el import estricto (`fuelLogFieldsSchema.required()`, #98).

## API

## R1
SI al crear un repostaje (`POST /api/vehicles/:id/fuel-logs`) el precio calculado redondea a 0 ENTONCES el sistema DEBE responder 400 `application/problem+json` con `title: 'Validation failed'` y un elemento de `errors` cuyo `path` es el precio enviado.

## R2
SI al crear un repostaje el precio calculado redondea a 0 ENTONCES el sistema NO DEBE guardar el repostaje ni su lectura de odómetro `fuel`.

## R3
SI al editar un repostaje (`PATCH /api/vehicles/:id/fuel-logs/:logId`) el precio recalculado redondea a 0 ENTONCES el sistema DEBE responder 400 `application/problem+json` con `title: 'Validation failed'` y un elemento de `errors` cuyo `path` es el precio enviado, o `quantity` si no se envió ningún precio.

## R4
SI al editar un repostaje el precio recalculado redondea a 0 ENTONCES el sistema NO DEBE modificar el repostaje ni su lectura de odómetro.

## Modo local

## R5
SI al crear o editar un repostaje en el modo local el precio calculado redondea a 0 ENTONCES el sistema DEBE rechazar con el mismo problem 400 `Validation failed` (mismo `path` que R1 y R3) sin escribir en la base local.

## Import CSV

## R6
CUANDO una fila de repostaje de un CSV trae un solo precio y el precio calculado redondea a 0, el sistema DEBE reportarla en `errors` con `code: 'out_of_range'` y `field` igual al precio enviado, sin incluirla en `rows`.

## R7
CUANDO una fila de Drivvo con varios combustibles da un `pricePerUnit` combinado que redondea a 0, el sistema DEBE reportarla en `errors` con `code: 'out_of_range'` sin incluirla en `rows`.

## Sin cambios por encima de 0

## R8
CUANDO el precio calculado al crear o editar es mayor que 0 tras el redondeo, el sistema DEBE guardar el repostaje con los mismos precios que hoy (`resolveFuelPrices` / `editedFuelPrices` sin cambios).

## Ida y vuelta

## R9
CUANDO se exporta una cuenta con repostajes cuyo precio calculado (al crear y al editar) es el menor positivo tras el redondeo (`pricePerUnit` 0.001, `totalPrice` 0.01), el sistema DEBE reimportar el zip con 201 y los mismos precios.

## Verificación

## R10
El sistema DEBE pasar `pnpm harness --full` en verde.

## Acceptance → requirements

| Acceptance (`feature_list.json`) | Requirements |
|---|---|
| Crear o editar un repostaje cuyo precio calculado se redondee a 0 responde 400 con el error en el campo del precio que se envió (o quantity si no se envió ninguno), sin guardar nada | R1, R2, R3, R4 |
| El modo local y el import CSV de Drivvo rechazan el mismo caso (el CSV lo reporta como fila con error, sin importarla) | R5, R6, R7 |
| Los repostajes con precios calculados mayores que 0 tras el redondeo se siguen guardando igual que antes | R8 |
| Un repostaje con el menor precio calculado permitido se exporta y se reimporta sin errores | R9 |
| pnpm harness --full pasa en verde | R10 |
