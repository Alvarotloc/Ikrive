# Review — #112 local-csv-import-speed

**Veredicto:** APPROVED

Revisado sobre `feat/local-csv-import-speed` (commit del spec `b01c3a2` + cambios sin commitear). Diff leído entero: `git diff main...HEAD`, `git diff` y los 8 ficheros sin trackear.

## Trazabilidad requirements ↔ tests

- R1: [x] `apps/web/src/lib/data-source/local/csv-import.perf.ts` › `measures the local import of 3000 refuels`: imprime `CSV_IMPORT_PERF` con todos los campos de R1 (`medianMs`, `minMs`, `calls.{run,query,total}`, `modelledMs`, `phases.{decodeMs,parseMs,planMs}`, `maxBlockMs`, `fingerprint`, `node`, `cpu`) y afirma que la huella es igual en las 6 pasadas. Apoyo: `src/test/bridged-sqlite.test.ts` (cuenta `run`/`query` con la regla de `deviceCallback` y afirma la resolución tras una macrotarea) y `src/test/csv-import-dataset.test.ts`. No lo he ejecutado (lo prohíbe el leader).
- R2: [x] `progress/impl_local-csv-import-speed.md` › Medición «antes»: commit `b01c3a2`, máquina, Node, salida completa y `L = 9,94`. El snapshot tiene mtime 13:25, anterior a la medición de las 13:31 y al cambio del código.
- R3: [x] Tabla antes/después del informe: `modelledMs` pasa de 65 028,71 a 772,42 (1,2 %). Es coherente con lo que he medido yo de forma independiente: con el código nuevo, el CSV de 3000 filas hace 62 llamadas al motor (54 INSERT), igual que en el informe.
- R4: [x] Tabla: `maxBlockMs` pasa de 64,01 a 10,37. `planMs` baja de 61,6 a 3,6 ms.
- R5: [x] La huella `6d6a6676…4524` es idéntica antes y después.
- R6: [x] `apps/web/src/lib/data-source/local/local-csv-import.test.ts` › `same result after the speed-up` › `matches the summaries and rows of the equivalence dataset`: compara con `toMatchFileSnapshot` los dos resúmenes (con `rejected[].conflict`) y las filas. Además, `packages/shared/src/csv-import/apply.test.ts` › `matches the reference planner on generated imports`.
- R7: [x] El mismo test: las filas normalizadas de las cuatro tablas con su lectura enlazada, y un bucle que afirma que cada repostaje o mantenimiento con odómetro tiene una lectura de su misma fecha y valor, y que los que no tienen odómetro no tienen lectura.
- R8: [x] `previews the equivalence dataset with the same summary`: el resumen es igual al del snapshot con `dryRun: true`, `writes()` está vacío y la BD queda igual que tras la siembra.
- R9: [x] `rolls back the equivalence dataset when its last write fails`: un trigger `RAISE(ABORT)` sobre el último gasto. Con los lotes, ese INSERT es la última sentencia y llega después de los lotes de lecturas, repostajes y mantenimientos, así que el test prueba de verdad el rollback de todos los lotes anteriores. La BD queda igual que tras la siembra. `rolls back when a write fails` sigue sin editar.
- R10: [x] `csv-import-wizard.test.tsx` no está en el diff y pasa en verde.
- R11: [x] `apps/api/test/csv-import.test.ts` no está en el diff. En `apply.test.ts` solo hay añadidos (imports, test nuevo y helpers): ninguna expectativa existente cambia. Todo en verde.
- R12: [x] He ejecutado `pnpm harness --full`: verde (shared 368, api 872, web 1060).

### Verificaciones propias (en una copia del repo en el scratchpad, sin tocar `apps/` ni `packages/`)

1. **El snapshot no se ha regenerado tras el cambio.** He exportado `HEAD` (`b01c3a2`, con `csv-import.ts` y `apply.ts` originales) a `/tmp/claude-1000/s/200554420124/scratchpad/before-3WXBIS` y he copiado el test, el dataset y el snapshot. Con `CI=true`, el código anterior al cambio pasa los 3 tests de equivalencia contra el mismo snapshot (sha256 `f27b2f09…889f4f`, el mismo que el del árbol de trabajo). Para comprobar que el test es sensible, he alterado un valor del snapshot en la copia y `matches the summaries…` ha fallado con «Snapshot mismatched».
2. **Límite de 999 parámetros.** He contado los parámetros de cada INSERT con el código nuevo:
   - Dataset de equivalencia: 16 INSERT, máximo 996 parámetros.
   - CSV de 3000 filas: 54 INSERT, máximo 996.

   Ninguno pasa de 999. Drizzle pone un parámetro por columna y fila (los `$defaultFn` y los `.default()` también van como parámetro), así que el tamaño `floor(999 / columnas)` de `getTableColumns` es una cota correcta.
3. **Fenwick ≡ referencia.**
   - **Por construcción:** el índice solo decide si se llama a `validateOdometerWrite` sobre el mismo array `readings` de siempre. Un falso positivo no cambia el resultado; solo cuesta un recorrido. Un falso negativo sí lo cambiaría.
   - **Índices revisados a mano:**
     - Prefijo: las posiciones `< index` dan las fechas estrictamente anteriores.
     - Sufijo: con la posición invertida `size − index`, la consulta `size − index − 1` da las fechas estrictamente posteriores.
     - `position` siempre encuentra la fecha exacta, porque el índice se construye con todas las fechas de las lecturas guardadas y de las filas.
     - Con `NaN` nunca hay conflicto, igual que en `findOdometerConflict`.
   - **Prueba ampliada:** he pasado el test contra la referencia con 3000 semillas y solo 5 días por mes, para tener muchas fechas iguales. Pasa.
   - **Mutaciones:**
     - Desplazar el prefijo o el sufijo en 1 hace fallar el test.
     - Cambiar `>` por `>=` sobrevive, pero es equivalente: solo añade falsos positivos, que no cambian el resultado.
4. **Atomicidad.** Las filas y los ids se preparan en memoria. Los 4 `insertInBatches` van todos dentro del mismo `db.transaction((tx) => applyRows(...))` y usan `tx`. El orden es lecturas, repostajes, mantenimientos y gastos, que respeta las FK.

## Tasks

- T1..T12: [x]
- Las de CPU (T2 y T11) están documentadas. La ejecución extra la autorizó el humano y consta en `progress/current.md`.

## Checkpoints

- C1: [x] El arnés está en verde, hay una sola feature activa (#112 `in_progress`) y la rama es `feat/local-csv-import-speed`.
- C2: [x] El spec tiene los 3 ficheros en EARS y su tabla cubre los 4 acceptance. Las tasks están todas `[x]`. He abierto el test de cada R<n>.
- C3: [x] El diff se ciñe a `design.md`. Los ficheros extra están justificados en el informe: `tsconfig.json` (typecheck de la config de perf) y los tests de la infraestructura nueva. No hay cambios de otras features.
- C4: [x] La lógica pura está en `packages/shared` con su test unitario, y el modo local está en `local/`. No hay API, BD, i18n ni UI nuevas (N/A).
- C5: [x] Sin `any`, sin `@ts-ignore` y sin TODOs. El único `console.log` es la salida que pide el spec en `csv-import.perf.ts`. Las fechas siguen como `YYYY-MM-DD`.
- C6: [x] `pnpm harness --full` en verde. Los tests usan SQLite en memoria real. Sin UI, así que no hacen falta capturas.
- C7: [x] El informe del implementer tiene archivos, mapa R→test y verificación. `current.md` está al día. `PLAN.md` no necesita cambios, porque la feature no cierra ninguna fase ni cambia decisiones.

## Hallazgos

Ninguno bloqueante.

## Avisos para el humano (no bloquean)

1. **`createdAt` repetido dentro de un lote.** Antes cada fila recibía su propio `new Date()` al hacer su INSERT. Ahora todas las filas de un lote comparten casi siempre el mismo milisegundo.
   - `data-export.ts` desempata por `rowid`, y el orden de inserción dentro de cada tabla se mantiene.
   - `listFuelLogs` (`fuel-logs.ts:32`) ordena por `date, odometer, createdAt` sin `rowid`. Dos repostajes importados con la misma fecha y el mismo odómetro pueden salir en un orden no definido. Antes también podían coincidir en el mismo ms, así que el impacto es mínimo.
2. **R3, R4 y R5 dependen de las mediciones del informe.** No las he repetido porque el leader lo prohíbe. Mis propios recuentos (62 llamadas para 3000 filas) cuadran con la tabla.
3. **La cifra del CHANGELOG es modelada** («menos de 1 s»). La Decisión 1 recomienda repetir la prueba en el móvil en Gate 2 y, si se hace, usar ese tiempo.
4. **Copia de trabajo en el scratchpad.** He dejado `/tmp/claude-1000/s/200554420124/scratchpad/before-3WXBIS`, que usé para mis verificaciones: se puede borrar. Contiene un `params.test.ts` de prueba y un `apply.test.ts` con más semillas, que no forman parte del repo.

## Cambios requeridos

Ninguno.
