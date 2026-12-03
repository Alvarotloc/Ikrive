# Design — fuel-computed-price-zero

Continuación de #109 (`specs/fuel-computed-price-cap/`): mismo helper, mismos puntos de llamada y mismo contrato de error; solo cambia el criterio.

## Decisiones a validar en Gate 1

1. **El criterio es «precio calculado `<= 0`» sobre el valor ya redondeado**, que es el que se guarda y se exporta. Es exactamente lo que rechaza `positive()` del import estricto, así que no se rechaza nada que hoy haga ida y vuelta ni se acepta nada que no la haga. No se añade un mínimo propio (p. ej. 0.001) distinto del de `positive()`.
2. **Se amplía `computedFuelPriceIssue`** en lugar de crear un helper nuevo: los tres puntos de llamada de #109 (`createFuelLogSchema`, `update` de la API y `update` local) ya pasan por él, así que no cambian. Mensaje nuevo: `The computed <field> would round to 0`.
3. **Mismo `path` y título que #109**: precio enviado, o `quantity` si solo se cambió la cantidad (`PATCH { quantity: 10000 }` sobre total 0.01 → `pricePerUnit` 0); `title: 'Validation failed'`; la comprobación va antes que odómetro y fecha.
4. **Drivvo con varios combustibles (R7) ya se rechaza hoy**: la mezcla manda los dos precios, y `pricePerUnit` 0 cae en `moneySchema.positive()` (`out_of_range`, `field: 'pricePerUnit'`, comprobado). R7 solo se fija con un test, como el R7 de #109.
5. **El formulario web no cambia** (igual que #109): envía los tres valores, así que un 0 calculado en cliente ya lo rechaza `positive()` con el error genérico.

## Estado actual (comprobado ejecutando el código del repo)

| Entrada | Resultado hoy |
|---|---|
| `resolveFuelPrices({ quantity: 10000, totalPrice: 0.01 })` | `pricePerUnit: 0` (se guarda; el zip no se reimporta) |
| `{ quantity: 10000, totalPrice: 4.99 }` / `5` | `pricePerUnit` 0 / 0.001 |
| `{ quantity: 1, pricePerUnit: 0.004 }` / `0.005` | `totalPrice` 0 / 0.01 |
| `{ quantity: 0.499, pricePerUnit: 0.01 }` / `0.5` | `totalPrice` 0 / 0.01 |
| `editedFuelPrices({ quantity: 1, totalPrice: 0.01 }, { quantity: 10000 })` | `pricePerUnit: 0` |
| Drivvo `Gasoline,,0.01,10000,Yes` (un combustible) | se importa con `pricePerUnit` 0, sin error |
| Drivvo `Gasoline,0.01,,0.4,Yes` | se importa con `totalPrice` 0, sin error |
| Drivvo `Gasoline,,1,6000,Yes,LPG,,1,4000,Yes` (mezcla) | ya da `out_of_range` `pricePerUnit` |

`createFuelLogSchema.safeParse({ …, quantity: 10000, totalPrice: 0.01 })` hoy es `success: true`.

## Archivos por capa

### `packages/shared`

- `src/schemas/fuel-logs.ts` › `computedFuelPriceIssue`: por cada precio no enviado (`sent[field] === undefined`) y presente en `prices`, además de `> MONEY_MAX`, devuelve issue si `<= 0`, con el mismo `blame` (el otro precio si se envió, si no `quantity`). Firma y tipo de retorno sin cambios; actualizar el JSDoc («past MONEY_MAX or rounded to 0»).
- `createFuelLogSchema`, `src/domain/fuel.ts` y `csv-import/*`: sin cambios.

### `apps/api` y `apps/web`

- Sin cambios de código: `fuel-logs/service.ts` › `update` y `lib/data-source/local/fuel-logs.ts` › `update` ya llaman a `computedFuelPriceIssue`. Solo tests.

### Otros

- `CHANGELOG.md` › `[Unreleased]` › `Fixed`. Sin BD, migración, i18n ni UI.

## Contrato HTTP

| Petición | Respuesta |
|---|---|
| `POST …/fuel-logs` `{ quantity: 10000, totalPrice: 0.01 }` | 400 `{ title: 'Validation failed', errors: [{ path: 'totalPrice', … }] }` |
| `POST …/fuel-logs` `{ quantity: 1, pricePerUnit: 0.004 }` | 400, `path: 'pricePerUnit'` |
| `PATCH …/:logId` `{ totalPrice: 4.99 }` sobre `quantity` 10000 | 400, `path: 'totalPrice'` |
| `PATCH …/:logId` `{ pricePerUnit: 0.004 }` sobre `quantity` 1 | 400, `path: 'pricePerUnit'` |
| `PATCH …/:logId` `{ quantity: 10000 }` sobre total 0.01 | 400, `path: 'quantity'` |
| Menor positivo (`10000` + total `5` → 0.001; `0.5` × `0.01` → 0.01) | 201 / 200 como hoy |

## Alternativas descartadas

- **`.pipe(fuelLogFieldsSchema)` tras el transform.** Ya descartada en #109: el error saldría en el precio calculado (no enviado) y el CSV lo reportaría como `missing_field`.
- **Redondear hacia arriba (`Math.ceil`) o subir a 0.001 / 0.01.** Evita el 400, pero guarda un precio que no sale de los datos y cambia el resultado de entradas que hoy se guardan bien (contra R8).
- **Guardar sin redondear.** Rompe el formato de surtidor (3 decimales) que asumen la UI y los tests de #109.

## Riesgos

- Coma flotante en la frontera de `Math.round(x.5)`: los tests usan solo valores comprobados arriba (5/10000 → 0.001, 0.5 × 0.01 → 0.01, 1 × 0.005 → 0.01).
- En los tests de CSV, un número con 3 decimales (`0.004`) hace que el parser pida `decimalSeparator` (`needs_options`); usar filas con 2 decimales o pasar `decimalSeparator: '.'`.

## Fuera de alcance

- Mostrar el error en el campo del formulario web (decisión 5).
- Precios enviados a 0 o negativos: ya los rechaza `positive()`.
