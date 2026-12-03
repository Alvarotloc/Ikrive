# Review — #110 fuel-computed-price-zero

**Veredicto:** APPROVED

## Trazabilidad requirements ↔ tests
- R1: [x] `packages/shared/src/schemas/fuel-logs.test.ts` › `rejects a computed price that rounds to 0 on the sent field` (issue `custom` con `path` del precio enviado en ambos casos); `apps/api/test/fuel-logs.test.ts` › `rejects a computed price that rounds to 0 on create` (400, `application/problem+json`, `title: 'Validation failed'`, `errors[0].path` = `totalPrice` / `pricePerUnit`)
- R2: [x] mismo test de API: `api.list()` y `api.readings()` vacíos tras los dos rechazos
- R3: [x] `apps/api/test/fuel-logs.test.ts` › `rejects a computed price that rounds to 0 on edit` (PATCH `totalPrice` 4.99 → `totalPrice`; `pricePerUnit` 0.004 → `pricePerUnit`; `quantity` 10000 → `quantity`; 400 problem+json `Validation failed`); `fuel-logs.test.ts` (shared) › `blames the quantity when the computed price rounds to 0` (path y mensaje exactos)
- R4: [x] mismo test de API: `api.get` de ambos logs igual al original y `api.readings()` igual a la instantánea previa
- R5: [x] `apps/web/src/lib/data-source/local/local-data-source.test.ts` › `rejects a computed fuel price that rounds to 0` (create → `path: 'totalPrice'`, update `{ quantity: 10000 }` → `path: 'quantity'`, status 400 y título; `writes()` vacío y lista sin cambios)
- R6: [x] `packages/shared/src/csv-import/drivvo.test.ts` › `rejects a refuel whose computed price rounds to 0 (%s)` (errors exactos `{ row: 3, code: 'out_of_range', field }` y solo la fila 4 en `rows`)
- R7: [x] `drivvo.test.ts` › `rejects merged fuels whose price per unit rounds to 0` (`out_of_range` `pricePerUnit`, fuera de `rows`; `drivvo.ts` sin tocar)
- R8: [x] `fuel-logs.test.ts` (shared) › `accepts the smallest positive computed price` y `apps/api/test/fuel-logs.test.ts` › `accepts the smallest positive computed price` (201 con `pricePerUnit` 0.001; 200 con `totalPrice` 0.01); `completes the missing price on create` y `recomputes prices on edit` sin editar
- R9: [x] `apps/api/test/data-import.test.ts` › `round-trips fuel logs with the smallest positive computed price` (export con 0.001 / 0.01, `dataExportSchema.safeParse` sin error, import 201 y mismos precios al reexportar)
- R10: [x] `pnpm harness --full` en verde (ejecutado por el reviewer: shared, db, api 870/870, web 1014/1014, lint y typecheck OK)

## Tasks
- T1..T11: [x]

## Excepción aprobada en Gate 1 (tests de #109)
Comprobado en el diff: en `apps/api/test/fuel-logs.test.ts` › `accepts computed prices at the money limit` y `apps/api/test/data-import.test.ts` › `round-trips fuel logs with a computed price at the money limit` el único cambio es `totalPrice: 1` → `totalPrice: 10` en el dato inicial del log que luego se edita. Aserciones, resto de datos y resto de tests de #109 intactos. El cambio de texto de T5/T9 en `tasks.md` recoge esa excepción.

## Checkpoints
- C1: [x] harness OK, una sola feature activa (#110 in_progress), rama `feat/fuel-computed-price-zero`
- C2: [x] spec completo, EARS, tabla de acceptance completa, tasks `[x]`, tests leídos
- C3: [x] el diff solo toca `computedFuelPriceIssue` + JSDoc, tests previstos, CHANGELOG, tasks y progress
- C4: [x] lógica en `packages/shared` con tests unitarios; sin cambios de rutas, BD ni UI
- C5: [x] sin `any`, `@ts-ignore`, `console.log` ni TODOs; fechas `YYYY-MM-DD` en los tests
- C6: [x] `pnpm harness --full` verde; tests con resultados concretos, SQLite en memoria; sin UI (no aplican capturas)
- C7: [x] `impl_fuel-computed-price-zero.md` con archivos, mapa R→test y salida; `current.md` al día; `PLAN.md` no requiere cambios

## Hallazgos
Ninguno bloqueante. La comprobación `<= 0` va después de las de `MONEY_MAX` y usa el mismo `blame`, conforme a design (decisiones 1–3).

## Avisos para el humano (no bloquean)
- El test local (R5) cubre create con `path: 'totalPrice'` y update con `path: 'quantity'`, pero no el caso `pricePerUnit` enviado; el código es el mismo helper compartido, ya cubierto en shared y API.

## Cambios requeridos
Ninguno.
