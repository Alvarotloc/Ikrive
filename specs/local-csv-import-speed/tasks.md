# Tasks — local-csv-import-speed

Orden: hacer T1–T4 **antes** de tocar el código del import. Fijan el «antes» y la red de equivalencia con el código actual.

> ⚠️ CPU: `pnpm --filter @ikrive/web perf:csv-import` importa 3000 filas 6 veces en un hilo (estimado: 1–3 min). **El humano autorizó en Gate 1 exactamente dos ejecuciones (T2 y T11)**: no hace falta parar a pedir confirmación para ellas. Cualquier ejecución adicional sí requiere avisar al leader y parar. No la lances en paralelo con otras suites ni la repitas más veces de las indicadas.

- [x] T1 — Infraestructura de medición (design › Medición y Datos):
  - Crear `apps/web/src/test/bridged-sqlite.ts` (`createBridgedSqlite`: cuenta `run`/`query` con la regla de `deviceCallback` y resuelve en una macrotarea).
  - Crear `apps/web/src/test/csv-import-dataset.ts` (`fuelioRefuels(count)`, determinista).
  - Crear `apps/web/vitest.perf.config.ts`: solo `src/**/*.perf.ts`, entorno Node, sin paralelismo y `testTimeout` de 10 min.
  - Añadir el script `perf:csv-import` en `apps/web/package.json`.
  - Crear `apps/web/src/lib/data-source/local/csv-import.perf.ts`: 1 pasada de calentamiento y 5 medidas, línea `CSV_IMPORT_PERF {…}` con `rows`, `medianMs`, `minMs`, `calls`, `callMs`, `modelledMs`, `phases`, `maxBlockMs`, `dryRunMedianMs`, `fingerprint`, `node` y `cpu`.
  - Comprobar que `pnpm test` no lo ejecuta.
  
  Cubre: R1.
- [x] T2 — **(CPU, autorizada en Gate 1)** Medición «antes» con el código del import sin cambios:
  1. Ejecutar `pnpm --filter @ikrive/web perf:csv-import` con `IKRIVE_PERF_CALL_MS=0`.
  2. Calcular `L = (65 000 − medianMs) / calls.total`, fijarlo como constante en `csv-import.perf.ts` y volver a imprimir `modelledMs` con esos números (aritmética sobre la salida, sin otra pasada).
  3. Anotar en `progress/impl_local-csv-import-speed.md` el commit, la máquina, Node, la salida completa, `L` y qué hipótesis (H1–H4 de design.md) respaldan los números.
  
  Cubre: R2, R3, R4, R5.
- [x] T3 — `equivalenceDataset()` en `apps/web/src/test/csv-import-dataset.ts` (design › Datos) y tests en `apps/web/src/lib/data-source/local/local-csv-import.test.ts`, en `describe('same result after the speed-up')`:
  - `matches the summaries and rows of the equivalence dataset`: siembra los datos previos, importa el Fuelio y luego el de odómetro, y compara los dos resúmenes y las filas normalizadas (con la lectura enlazada de cada registro) con `toMatchFileSnapshot('__snapshots__/csv-import-equivalence.json')`. El snapshot se genera ahora, con el código sin cambios, y se versiona.
  
  Cubre: R6, R7.
- [x] T4 — Más tests en el mismo `describe`, en verde con el código sin cambios:
  - `previews the equivalence dataset with the same summary`: la vista previa (`dryRun: true`) da el mismo resumen que el snapshot, con `dryRun: true`, y `writes()` sin `insert`/`begin`.
  - `rolls back the equivalence dataset when its last write fails`: un trigger `RAISE(ABORT)` sobre la última fila aceptada (p. ej. el último gasto) → el import rechaza y la BD queda igual que tras la siembra.
  
  Cubre: R8, R9.
- [x] T5 — Decidir con los números de T2 qué cambiar y escribirlo en `progress/impl_local-csv-import-speed.md` antes de programar: qué hipótesis se aborda, cuáles se descartan y por qué, y cuánto se espera ganar en el tiempo modelado. Si nada razonable llega a la mitad, parar y avisar al leader (design › Decisión 4). Cubre: R3.
- [x] T6 — Si T5 respalda H1/H3, cambiar las escrituras de `apps/web/src/lib/data-source/local/csv-import.ts`:
  - Ids generados en JS y sin `RETURNING`.
  - `INSERT` de varias filas por tabla y en lotes de ≤ 999 parámetros.
  - Todo dentro de la misma `db.transaction`, por drizzle y sin métodos serializados.
  
  Si no lo respalda, marcar la task y anotar por qué se descarta. Cubre: R3, R7, R9.
- [x] T7 — Si T5 respalda H2, hacer incremental la comprobación de odómetro de `planCsvImport` en `packages/shared/src/csv-import/apply.ts`, reproduciendo la misma lectura en conflicto que `findOdometerConflict` (orden de `listReadings` y luego las aceptadas). Test `matches the reference planner on generated imports` en `packages/shared/src/csv-import/apply.test.ts`:
  - La referencia es el bucle actual con `validateOdometerWrite`, copiado en el test.
  - Usa unas decenas de casos generados con una semilla fija, con conflictos, fechas futuras, duplicados y mismos días.
  - Compara `accepted`, `duplicates` y `rejected` con `toEqual`.
  
  Los tests existentes de `apply.test.ts` no cambian sus expectativas. Si no lo respalda, marcar la task y anotar por qué se descarta. Cubre: R3, R6, R11.
- [x] T8 — Si un cambio alarga el mayor tramo síncrono, ceder con una macrotarea entre fases o lotes en `local/csv-import.ts` (design › Restricciones, event loop). Si no hace falta, marcar la task y anotar el `maxBlockMs`. Cubre: R4.
- [x] T9 — Ejecutar sin editarlos:
  - `local-csv-import.test.ts` completo, con `imports a Fuelio file in one transaction` y `rolls back when a write fails`, y los tests de T3/T4 con el snapshot sin cambios.
  - `csv-import-wizard.test.tsx`: `disables the controls while importing` y `local mode: previews and imports into the device database`.
  - `apps/api/test/csv-import.test.ts`.
  
  Cubre: R6, R7, R8, R9, R10, R11.
- [x] T10 — Docs:
  - `CONTRIBUTING.md` › Tests: los `*.perf.ts` se ejecutan con `pnpm --filter @ikrive/web perf:csv-import`, no forman parte de `pnpm test` y usan mucha CPU.
  - `CHANGELOG.md` › `[Unreleased]` › `Changed`: el import CSV en «En este teléfono» es más rápido, con la cifra medida (la del móvil si el humano repite la prueba en Gate 2; si no, la modelada).
  
  Cubre: R1.
- [x] T11 — **(CPU, autorizada en Gate 1)** Medición «después», igual que T2 y en la misma máquina, con el mismo `L`.
  - Anotar en `progress/impl_local-csv-import-speed.md` una tabla antes/después: `medianMs`, `calls`, `modelledMs` (≤ 50 % del de antes), fases, `maxBlockMs` (≤ antes) y `fingerprint` (idéntica).
  - Si algo no se cumple, parar y avisar al leader.
  - Dejar un hueco para la prueba opcional en el móvil (design › Decisión 1).
  
  Cubre: R3, R4, R5.
- [x] T12 — Ejecutar `pnpm harness --full` y documentar trazabilidad en `progress/impl_local-csv-import-speed.md`. Cubre: R12.
