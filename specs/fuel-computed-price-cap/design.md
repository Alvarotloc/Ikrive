# Design — fuel-computed-price-cap

## Decisiones a validar en Gate 1

1. **Editar solo la cantidad culpa a `quantity`.** Con `PATCH { quantity }` se conserva el total y se recalcula `pricePerUnit` (total 1e9, cantidad 0.5 → 2e9). No se envió ningún precio, así que el error va en el campo que lo provoca.
2. **La edición responde con `title: 'Validation failed'`** (como el 400 de esquema al crear y como `csv-import/routes.ts`), no con el `'Bad Request'` de `BadRequestError`, para que crear y editar den el mismo problem.
3. **El tope se comprueba antes que el odómetro y la fecha**: un precio fuera de rango responde 400 aunque el odómetro también dé 409, igual que hoy pasa con cualquier error de esquema.
4. **El formulario web no cambia.** Envía siempre los tres valores (completa el tercero en cliente), así que la API ya los valida con `moneySchema` y hoy muestra el error genérico. Mostrarlo en el campo es una mejora de UI aparte.
5. **Fuera de alcance: el precio calculado que se redondea a 0.** `quantity` 10 000 y `totalPrice` 0.01 guardan `pricePerUnit` 0 (redondeo a 3 decimales), que el import estricto rechaza (`positive()`), así que tampoco hace ida y vuelta. No sale de este acceptance: propongo abrirlo como feature aparte con `sdd-new`.

## Estado actual (comprobado en el código)

- `createFuelLogSchema` (`packages/shared/src/schemas/fuel-logs.ts`) valida los precios enviados con `moneySchema.positive()` y luego `.transform(resolveFuelPrices)` sin validar el resultado: `quantity` 10 000 × `pricePerUnit` 1e9 guarda `totalPrice` 1e13.
- Al editar, `updateFuelLogSchema` es parcial y no conoce lo guardado. El precio se recalcula en `editedFuelPrices(stored, input)` dentro de `apps/api/src/modules/fuel-logs/service.ts` (`update`) y de `apps/web/src/lib/data-source/local/fuel-logs.ts` (`update`), sin tope.
- El import CSV (API `modules/csv-import/service.ts` y local `data-source/local/csv-import.ts`) pasa por `parseCsvImport` → `validateDraft` → `createFuelLogSchema.safeParse`. `schemaError` toma el primer `path` del issue: si el campo estaba en la fila es `out_of_range`, si no `missing_field`.
- Drivvo con varios combustibles (`csv-import/drivvo.ts`) ya manda los dos precios (`resolveFuelPrices(merged)`), así que `fuelLogFieldsSchema` los topa hoy (R7 solo se fija con un test). Con un solo combustible manda los precios que traiga la fila: si falta uno, es el caso de R6.
- El zip usa `fuelLogFieldsSchema.required()`: rechaza cualquier precio > 1e9 (#98).

## Archivos por capa

### `packages/shared`

- `src/schemas/common.ts`: `export const MONEY_MAX = 1_000_000_000;` y `moneySchema = z.number().min(0).max(MONEY_MAX)`.
- `src/schemas/fuel-logs.ts`:
  ```ts
  export type FuelPriceField = 'quantity' | 'totalPrice' | 'pricePerUnit';
  /**
   * The issue of a computed price past MONEY_MAX, on the field that was sent: the other price, or the
   * quantity when no price was sent. Null when every computed price is within the limit.
   */
  export function computedFuelPriceIssue(
    sent: { quantity?: number; totalPrice?: number; pricePerUnit?: number },
    prices: { totalPrice?: number; pricePerUnit?: number },
  ): { path: FuelPriceField; message: string } | null;
  ```
  Solo mira los precios de `prices` que no venían en `sent` (los enviados ya pasan `moneySchema`). Mensaje: `The computed <field> would exceed 1000000000`.
  `createFuelLogSchema`: el `.transform` pasa a `(value, ctx) => { const prices = resolveFuelPrices(value); const issue = computedFuelPriceIssue(value, prices); if (issue) { ctx.addIssue({ code: 'custom', path: [issue.path], message: issue.message }); return z.NEVER; } return { ...value, ...prices }; }`.
- `src/domain/fuel.ts`: sin cambios (`resolveFuelPrices` y `editedFuelPrices` siguen puros).
- Se exporta desde el índice como el resto de `schemas/fuel-logs.ts`.

### `apps/api`

- `src/modules/fuel-logs/service.ts` › `update`: tras `requireLog`, `const prices = editedFuelPrices(log, input); const issue = computedFuelPriceIssue(input, prices);` y si hay issue `throw new AppError(400, 'Validation failed', issue.message, [issue])`, antes de `validate` y de `repo.update`, que recibe `{ ...input, ...prices }`.
- `create` no cambia: el esquema de la ruta ya rechaza (`hasZodFastifySchemaValidationErrors` → `errors[].path` desde el `path` del issue).

### `apps/web`

- `src/lib/data-source/local/fuel-logs.ts` › `update`: la misma comprobación con `problem(400, 'Validation failed', undefined, [issue])` de `problems.ts`, antes de `validate` y de la transacción. `create` ya usa `parseInput(createFuelLogSchema, …)`.

### Otros

- `CHANGELOG.md` › `[Unreleased]` › `Fixed`.
- Sin cambios de BD ni migración. Sin i18n ni UI.

## Contrato HTTP

| Petición | Respuesta |
|---|---|
| `POST …/fuel-logs` `{ quantity: 10000, pricePerUnit: 100000.001 }` | 400 `{ title: 'Validation failed', errors: [{ path: 'pricePerUnit', … }] }` |
| `POST …/fuel-logs` `{ quantity: 0.001, totalPrice: 1000000.01 }` | 400, `path: 'totalPrice'` |
| `PATCH …/:logId` `{ pricePerUnit }` / `{ totalPrice }` con precio recalculado > 1e9 | 400, `path` del precio enviado |
| `PATCH …/:logId` `{ quantity: 0.5 }` sobre total 1e9 | 400, `path: 'quantity'` |
| Igual con precio calculado = 1e9 (`10000 × 100000`, `1000000 / 0.001`) | 201 / 200 como hoy |

## Alternativas descartadas

- **`.pipe(fuelLogFieldsSchema)` tras el transform.** Reutiliza el tope sin código nuevo, pero el error sale en el precio calculado, que el usuario no envió (contra el acceptance), y en el CSV `schemaError` lo reportaría como `missing_field` porque ese campo no estaba en la fila.
- **Recortar el precio calculado a 1e9.** Guarda un dato falso sin avisar.
- **Que `resolveFuelPrices` lance al pasarse.** Lo usan también `computeThirdValue` (formulario web) y la mezcla de Drivvo, que pasarían a romper con una excepción en vez de un error de validación.

## Riesgos

- Que `fastify-type-provider-zod` no traduzca a `errors[].path` un issue añadido dentro de un `transform`. El test de T4 lo comprueba sobre la API real.
- Coma flotante en el límite: `round(10000 × 100000, 2)` y `round(1000000 / 0.001, 3)` dan exactamente 1e9 (comprobado con Node); los tests de límite usan esos valores.

## Fuera de alcance

- Precio calculado redondeado a 0 (decisión 5).
- Mensaje en el campo del formulario web (decisión 4).
