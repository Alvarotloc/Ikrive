# Implementación — fuel-computed-price-cap (#109)

## Cambios por archivo

- `packages/shared/src/schemas/common.ts`: `export const MONEY_MAX = 1_000_000_000`; `moneySchema` usa `.max(MONEY_MAX)`.
- `packages/shared/src/schemas/fuel-logs.ts`: tipo `FuelPriceField` y `computedFuelPriceIssue(sent, prices)`. Solo mira los precios que no llegaron en `sent`. Si alguno pasa de `MONEY_MAX`, devuelve `{ path, message }` con el path en el otro precio enviado, o en `quantity` si no se envió ninguno, y el mensaje `The computed <field> would exceed 1000000000`. Si todo está dentro del límite, devuelve `null`. El `.transform` de `createFuelLogSchema` llama a `ctx.addIssue({ code: 'custom', path: [issue.path], … })` y devuelve `z.NEVER`.
- `apps/api/src/modules/fuel-logs/service.ts` › `update`: calcula `editedFuelPrices(log, input)` y `computedFuelPriceIssue`. Si hay issue, lanza `AppError(400, 'Validation failed', issue.message, [issue])` antes de `validate` y `repo.update`, que recibe `{ ...input, ...prices }`.
- `apps/web/src/lib/data-source/local/fuel-logs.ts` › `update`: la misma comprobación con `problem(400, 'Validation failed', undefined, [issue])`, antes de `validate` y de la transacción.
- `CHANGELOG.md`: entrada en `[Unreleased]` › `Fixed`.
- Tests:
  - `packages/shared/src/schemas/fuel-logs.test.ts`
  - `packages/shared/src/csv-import/drivvo.test.ts`
  - `apps/api/test/fuel-logs.test.ts`
  - `apps/api/test/data-import.test.ts`
  - `apps/web/src/lib/data-source/local/local-data-source.test.ts`
- `specs/fuel-computed-price-cap/tasks.md`: T1–T14 marcadas. `progress/current.md`: bitácora.

No hay cambios de BD, i18n ni UI. `drivvo.ts` y `domain/fuel.ts` no se han tocado.

## Trazabilidad

| R | Test |
|---|---|
| R1 | `packages/shared/src/schemas/fuel-logs.test.ts` › `rejects a computed price over the money limit on the sent field`; `apps/api/test/fuel-logs.test.ts` › `rejects a computed price over the money limit on create` |
| R2 | `apps/api/test/fuel-logs.test.ts` › `rejects a computed price over the money limit on create` (`list` y `readings` vacíos) |
| R3 | `apps/api/test/fuel-logs.test.ts` › `rejects a computed price over the money limit on edit`; `packages/shared/src/schemas/fuel-logs.test.ts` › `computedFuelPriceIssue` › `blames the quantity when no price was sent`, `ignores the prices that were sent` |
| R4 | `apps/api/test/fuel-logs.test.ts` › `rejects a computed price over the money limit on edit` (`get` y `readings` sin cambios) |
| R5 | `apps/web/src/lib/data-source/local/local-data-source.test.ts` › `rejects a computed fuel price over the money limit` |
| R6 | `packages/shared/src/csv-import/drivvo.test.ts` › `rejects a refuel whose computed price exceeds the money limit` |
| R7 | `packages/shared/src/csv-import/drivvo.test.ts` › `rejects merged fuels whose total exceeds the money limit` |
| R8 | `packages/shared/src/schemas/fuel-logs.test.ts` › `accepts a computed price at the money limit`; `apps/api/test/fuel-logs.test.ts` › `accepts computed prices at the money limit`, `completes the missing price on create`, `recomputes prices on edit` (los dos últimos sin editar) |
| R9 | `apps/api/test/data-import.test.ts` › `creation` › `round-trips fuel logs with a computed price at the money limit` |
| R10 | `pnpm harness --full` (abajo) |

## `pnpm harness --full`

```
[OK]    110 features: 105 done, 4 pending, 0 spec_ready, 0 blocked
[OK]    Feature activa: #109 fuel-computed-price-cap (in_progress)
[OK]    Rama actual: feat/fuel-computed-price-cap
[OK]    pnpm lint
[OK]    pnpm typecheck
e2e 6 · apps/mobile 32 · packages/shared 356 · packages/db 3 · apps/api 866 · apps/web 1013 tests passed
[OK]    pnpm test
[OK]    Arnés en verde.
```

La primera pasada falló solo en el lint, por formato e imports sin ordenar en los archivos nuevos. Lo corregí con `biome check --write` sobre esos tres archivos.

## Desviaciones y notas

- **El riesgo del design no se materializó.** `fastify-type-provider-zod` sí lleva a `errors[].path` el issue añadido dentro del `transform`: el test de T4 lo comprueba contra la API real. No hizo falta la alternativa con `superRefine`.
- **Caso extra en el test de T6.** `PATCH { totalPrice: 1000000.01, odometer: 1 }` responde 400 aunque el odómetro también daría 409. Así queda fijada la decisión 3 del design: el tope se comprueba antes que el odómetro.
- **T10, cómo se escribió la fila.** Se escribió completa en el formato de 21 columnas de los tests existentes (`100,2025-01-01,Gasoline,200000,,10000,Yes,…`). Debajo va una fila válida, la `sourceRow` 4, que sí se importa.
- **Sin UI.** No hacen falta capturas.
