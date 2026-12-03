# Review — #109 fuel-computed-price-cap

**Veredicto:** APPROVED

## Trazabilidad requirements ↔ tests
- R1: [x] `apps/api/test/fuel-logs.test.ts` › `rejects a computed price over the money limit on create`. Prueba los dos casos (`10000 × 100000.001` y `1000000.01 / 0.001`) y comprueba 400, `application/problem+json`, `title: 'Validation failed'` y `errors[0].path` igual al precio enviado. A nivel de esquema lo cubre `packages/shared/src/schemas/fuel-logs.test.ts` › `rejects a computed price over the money limit on the sent field`, que comprueba un solo issue `custom` con el path concreto.
- R2: [x] El mismo test de API comprueba después que `api.list()` y `api.readings()` están vacíos.
- R3: [x] `apps/api/test/fuel-logs.test.ts` › `rejects a computed price over the money limit on edit` prueba `{ quantity: 0.5 }`, `{ pricePerUnit }` y `{ totalPrice }`, y comprueba el path de cada uno (`quantity`, `pricePerUnit`, `totalPrice`), 400, problem+json y `Validation failed`. También cubre el caso de la decisión 3 (precio fuera de rango junto con un odómetro que daría 409). Las pruebas unitarias de `computedFuelPriceIssue` comprueban a qué campo se culpa y el mensaje.
- R4: [x] El mismo test comprueba que `api.get` de los dos repostajes es igual al original (`toEqual`) y que `api.readings()` no cambia.
- R5: [x] `apps/web/src/lib/data-source/local/local-data-source.test.ts` › `rejects a computed fuel price over the money limit`. Un `create` responde `{400, 'Validation failed', path: 'pricePerUnit'}` y un `update { quantity: 0.5 }` responde `path: 'quantity'`. Después `writes()` es `[]` y `list` es `[log]`.
- R6: [x] `packages/shared/src/csv-import/drivvo.test.ts` › `rejects a refuel whose computed price exceeds the money limit` comprueba `errors` igual a `[{ row: 3, code: 'out_of_range', field: 'pricePerUnit' }]` y que `rows` solo contiene la fila válida 4.
- R7: [x] `drivvo.test.ts` › `rejects merged fuels whose total exceeds the money limit` comprueba `out_of_range` con `field: 'totalPrice'` y que la fila no está en `rows`. `drivvo.ts` no se ha tocado.
- R8: [x] `apps/api/test/fuel-logs.test.ts` › `accepts computed prices at the money limit` (201 y 200 con `totalPrice` 1e9) y `fuel-logs.test.ts` del paquete shared › `accepts a computed price at the money limit`. Los tests existentes `completes the missing price on create` y `recomputes prices on edit` no aparecen en el diff y siguen en verde.
- R9: [x] `apps/api/test/data-import.test.ts` › `creation` › `round-trips fuel logs with a computed price at the money limit`. Comprueba lo exportado (los dos repostajes con 1e9 / 100000), `dataExportSchema.safeParse` sin error, la importación de Bob con 201 y los precios reexportados iguales.
- R10: [x] Ejecuté `pnpm harness --full` en esta revisión y terminó en verde: api 866, web 1013 y el resto en OK.

## Tasks
- T1..T14: [x]

## Checkpoints
- C1: [x] El arnés está en verde, la única feature activa es #109 y la rama es `feat/fuel-computed-price-cap`.
- C2: [x] Hay requirements, design y tasks. Los requirements están en EARS, con un DEBE cada uno, y la tabla cubre los 5 acceptance. Todas las tasks están en `[x]` y he leído cada test.
- C3: [x] El diff solo toca los archivos que lista `design.md`, más el CHANGELOG y `progress/`. En `feature_list.json` entra el alta de #110 (decisión 5, aprobada en Gate 1) dentro del commit del spec. No hay refactors ajenos.
- C4: [x] El servicio comprueba la propiedad antes del tope (`requireLog` primero, así que un repostaje ajeno sigue dando 404). El error es un `AppError` RFC 7807 con `errors: ProblemError[]`. No hay cambios de BD. La lógica pura (`computedFuelPriceIssue`) está en `packages/shared` con tests unitarios. Esta feature no tiene web, UI ni i18n.
- C5: [x] No hay `any`, `@ts-ignore`, `console.log` ni TODOs. Las fechas del test usan el formato `YYYY-MM-DD`. No se suben ficheros.
- C6: [x] El arnés está en verde. Los tests afirman valores concretos sobre la app real con SQLite en memoria y sin mocks de BD. Como no hay UI, no hacen falta capturas.
- C7: [x] `impl_fuel-computed-price-cap.md` está completo y `current.md` refleja la sesión. `PLAN.md` no necesita cambios.

## Hallazgos
Ninguno bloqueante. La comprobación del tope en `update` (API y modo local) va antes de `validate` y de cualquier escritura, así que la transacción mantenimiento/lectura no corre riesgo. En API y modo local el tope se aplica al mismo `prices` que luego se guarda.

## Avisos para el humano (no bloquean)
- El test del modo local solo cubre el path `pricePerUnit` al crear y `quantity` al editar. Los paths `totalPrice` (crear) y `pricePerUnit` / `totalPrice` (editar) solo se prueban contra la API. El código es el mismo helper compartido, así que el riesgo es bajo.
- Al editar, el `detail` del problem de la API es el mensaje del issue, pero en modo local queda `undefined` (así lo pide el design). El status, el title y `errors` coinciden, que es lo que exige R5.

## Cambios requeridos
Ninguno.
