# Implementación — fuel-computed-price-zero (#110)

**Estado: done.** T1–T11 hechas y marcadas en `specs/fuel-computed-price-zero/tasks.md`. Sin commits.

## Cambios por archivo

- `packages/shared/src/schemas/fuel-logs.ts` › `computedFuelPriceIssue`: tras las comprobaciones de `MONEY_MAX` (mismo orden que #109), devuelve un issue si un precio no enviado es `<= 0`, con el mismo `blame` y el mensaje `The computed <field> would round to 0`. JSDoc actualizado. (T1)
- `packages/shared/src/schemas/fuel-logs.test.ts`: `rejects a computed price that rounds to 0 on the sent field`, `accepts the smallest positive computed price` y, en `describe('computedFuelPriceIssue')`, `blames the quantity when the computed price rounds to 0`. (T2)
- `apps/api/test/fuel-logs.test.ts`: `rejects a computed price that rounds to 0 on create` (T3), `rejects a computed price that rounds to 0 on edit` (T4), `accepts the smallest positive computed price` (T5). En `accepts computed prices at the money limit` (#109), el dato inicial pasa de `totalPrice: 1` a `totalPrice: 10`, sin tocar las aserciones (excepción aprobada, T5).
- `apps/web/src/lib/data-source/local/local-data-source.test.ts`: `rejects a computed fuel price that rounds to 0`. (T6)
- `packages/shared/src/csv-import/drivvo.test.ts`: `rejects a refuel whose computed price rounds to 0 (%s)` (`it.each` con los dos casos) (T7) y `rejects merged fuels whose price per unit rounds to 0` (T8). `drivvo.ts` no se toca.
- `apps/api/test/data-import.test.ts`: en `round-trips fuel logs with a computed price at the money limit` (#109), el dato inicial pasa de `totalPrice: 1` a `totalPrice: 10`, sin tocar las aserciones (excepción aprobada, T9). Nuevo `round-trips fuel logs with the smallest positive computed price` en `describe('creation')`. (T9)
- `CHANGELOG.md` › `[Unreleased]` › `Fixed`: nueva entrada. (T10)
- `specs/fuel-computed-price-zero/tasks.md` y `progress/current.md`: tasks marcadas y bitácora.

## Trazabilidad

| R | Test |
|---|---|
| R1 | `packages/shared/src/schemas/fuel-logs.test.ts` › `rejects a computed price that rounds to 0 on the sent field`; `apps/api/test/fuel-logs.test.ts` › `rejects a computed price that rounds to 0 on create` |
| R2 | `apps/api/test/fuel-logs.test.ts` › `rejects a computed price that rounds to 0 on create` |
| R3 | `packages/shared/src/schemas/fuel-logs.test.ts` › `blames the quantity when the computed price rounds to 0`; `apps/api/test/fuel-logs.test.ts` › `rejects a computed price that rounds to 0 on edit` |
| R4 | `apps/api/test/fuel-logs.test.ts` › `rejects a computed price that rounds to 0 on edit` |
| R5 | `apps/web/src/lib/data-source/local/local-data-source.test.ts` › `rejects a computed fuel price that rounds to 0` |
| R6 | `packages/shared/src/csv-import/drivvo.test.ts` › `rejects a refuel whose computed price rounds to 0 (%s)` |
| R7 | `packages/shared/src/csv-import/drivvo.test.ts` › `rejects merged fuels whose price per unit rounds to 0` |
| R8 | `packages/shared/src/schemas/fuel-logs.test.ts` › `accepts the smallest positive computed price`; `apps/api/test/fuel-logs.test.ts` › `accepts the smallest positive computed price` (y `completes the missing price on create`, `recomputes prices on edit` sin editar) |
| R9 | `apps/api/test/data-import.test.ts` › `round-trips fuel logs with the smallest positive computed price` |
| R10 | `pnpm harness --full` en verde (abajo) |

## `pnpm harness --full`

```
[OK]    110 features: 106 done, 3 pending, 0 spec_ready, 0 blocked
[OK]    Feature activa: #110 fuel-computed-price-zero (in_progress)
[OK]    Rama actual: feat/fuel-computed-price-zero
[OK]    pnpm lint
[OK]    pnpm typecheck
e2e            6/6
apps/mobile    32/32
packages/shared 362/362
packages/db    3/3
apps/api       870/870
apps/web       1014/1014
[OK]    pnpm test
[OK]    Arnés en verde.
```

(La primera pasada falló solo en lint por el formato de una línea del test nuevo de `data-import.test.ts`; corregido con `biome format --write` en ese archivo.)

## Desviaciones

- Fixtures de #109 en `apps/api/test/fuel-logs.test.ts` y `apps/api/test/data-import.test.ts` (`totalPrice: 1` → `10`): excepción aprobada por el humano y ya recogida en T5 y T9.
- T7 está escrito como `it.each` (el título lleva el sufijo `(%s)` con la fila), igual que los tests parametrizados que ya hay en `drivvo.test.ts`.
- Sin UI: no hay capturas.
