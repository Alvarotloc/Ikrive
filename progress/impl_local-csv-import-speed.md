# Implementación — local-csv-import-speed

## Medición «antes» (T2, R2)

- **Ejecución:** la segunda autorizada.
  - La primera (13:24, 45 s) no dio números. Vitest 5 elige su reporter `minimal` cuando lo lanza un agente IA, y ese reporter oculta el `console.log` de los tests que pasan.
  - Lo arregla `reporters: ['default']` en `apps/web/vitest.perf.config.ts`. El humano autorizó una ejecución extra.
- **Código:** commit `b01c3a2` (rama `feat/local-csv-import-speed`).
  - Solo había añadidos los ficheros de medición y de equivalencia (T1, T3 y T4).
  - `csv-import.ts` y `packages/` estaban sin cambios.
- **Máquina:** Intel Core i7-14700F (28 hilos lógicos), 30 GB de RAM, Linux 7.0, Node v24.19.0, carga media ~0,6.
- **Orden:** `IKRIVE_PERF_CALL_MS=0 pnpm --filter @ikrive/web perf:csv-import` (2026-12-10 13:31:41, 45,5 s).

```
CSV_IMPORT_PERF {"rows":3000,"runs":5,"medianMs":7098.39,"minMs":7086.9,"calls":{"run":2912,"query":2916,"total":5828},"callMs":0,"modelledMs":7098.39,"phases":{"decodeMs":0.16,"parseMs":10.08,"planMs":61.56},"maxBlockMs":64.01,"dryRunMedianMs":85.32,"fingerprint":"6d6a667617f2949740515ccf2d518ca55583ca9d2df80ba17c25999173884524","node":"v24.19.0","cpu":"Intel(R) Core(TM) i7-14700F"}
```

**Calibración de `L`:**

- `L = (65 000 − 7 098,39) / 5 828 = 9,935 ms`, redondeado a **`L = 9,94 ms`**.
- Está fijado como `CALL_MS` en `csv-import.perf.ts`.
- Tiempo modelado antes: `7 098,39 + 5 828 × 9,94 = 65 028,71 ms`.
- **Objetivo (R3):** un tiempo modelado de ≤ 32 514 ms.

**Hipótesis respaldadas:**

- **H1 (sí, domina).**
  - Hay 5 828 llamadas al motor: 2 910 `INSERT … RETURNING` de lecturas por `query`, 2 910 `INSERT` de repostajes por `run`, `BEGIN`/`COMMIT` y 6 lecturas previas.
  - Con `L` aplicado, el 89 % del tiempo modelado es el puente.
  - Incluso en Node, la mediana (7,1 s) es casi toda el macrotask por llamada del motor puenteado: las fases síncronas suman unos 72 ms.
- **H3 (secundaria).** Construir 5 820 sentencias con drizzle está dentro de esos 7,1 s. Desaparece con el mismo cambio que H1.
- **H2 (no hace falta para la mitad, pero sí para R4).**
  - `plan` = 61,6 ms, y es el tramo síncrono más largo: `maxBlockMs` = 64,0 ms coincide con él.
  - Tras quitar los viajes, `plan` seguiría marcando el `maxBlockMs`, a ~1 ms del límite de R4, que cualquier ruido rompería.
- **H4 (descartada).** `decode` (0,16 ms) y `parse` (10 ms) son lineales y despreciables.

## Decisión (T5, R3)

1. **T6 (H1/H3):**
   - Escrituras en lotes por tabla. Ids en JS y sin `RETURNING`, de modo que las lecturas van por `run`.
   - Un `INSERT` de varias filas por lote de `floor(999 / columnas)`: 166 lecturas o 83 repostajes por sentencia.
   - Para 3 000 filas: 18 + 36 inserts, `BEGIN`/`COMMIT` y 6 lecturas, **~62 llamadas** en lugar de 5 828.
   - Ganancia esperada: de ~65 s modelados a **~1–2 s**, menos del 5 %.
2. **T7 (H2):**
   - La comprobación de odómetro del plan pasa a saber en O(log n) si hay conflicto. Usa un árbol de Fenwick de máximo por prefijo y otro de mínimo por sufijo sobre las fechas comprimidas.
   - Solo cuando lo hay, llama a `validateOdometerWrite` sobre el mismo array de siempre, así que el conflicto devuelto es exactamente el mismo.
   - La existencia de conflicto se decide con las mismas desigualdades estrictas, así que el resultado es idéntico por construcción.
   - Objetivo: bajar `planMs` y con ello dar margen a R4.
3. **T8:** las filas y los ids se preparan dentro de la transacción, tras el `BEGIN`, que ya cede una macrotarea. No se espera un tramo síncrono nuevo mayor que el del plan.

## Medición «después» (T11, R3, R4 y R5)

- **Orden:** `pnpm --filter @ikrive/web perf:csv-import` (2026-12-10 13:35:36, 2,6 s).
- **Entorno:** la misma máquina, el mismo Node y el mismo `L = 9,94`. Es la tercera y última ejecución autorizada.
- **Carga al arrancar:** 6,5 de media de 1 minuto. Venía de las suites que acababan de terminar; no había nada en paralelo.

```
CSV_IMPORT_PERF {"rows":3000,"runs":5,"medianMs":156.14,"minMs":154,"calls":{"run":56,"query":6,"total":62},"callMs":9.94,"modelledMs":772.42,"phases":{"decodeMs":0.16,"parseMs":10.21,"planMs":3.58},"maxBlockMs":10.37,"dryRunMedianMs":31.81,"fingerprint":"6d6a667617f2949740515ccf2d518ca55583ca9d2df80ba17c25999173884524","node":"v24.19.0","cpu":"Intel(R) Core(TM) i7-14700F"}
```

| Métrica | Antes | Después | Criterio |
|---|---|---|---|
| `medianMs` (Node) | 7 098,39 | 156,14 | — |
| `minMs` | 7 086,90 | 154,00 | — |
| `calls` (run / query / total) | 2 912 / 2 916 / 5 828 | 56 / 6 / 62 | — |
| `modelledMs` (`L = 9,94`) | 65 028,71 | **772,42 (1,2 %)** | ≤ 50 % ✅ (R3) |
| `decodeMs` / `parseMs` / `planMs` | 0,16 / 10,08 / 61,56 | 0,16 / 10,21 / 3,58 | — |
| `maxBlockMs` | 64,01 | **10,37** | ≤ antes ✅ (R4) |
| `dryRunMedianMs` | 85,32 | 31,81 | — |
| `fingerprint` | `6d6a6676…4524` | `6d6a6676…4524` | idéntica ✅ (R5) |

**Prueba en el móvil (opcional, Gate 2 › Decisión 1):**

- APK debug, 3000 repostajes, «En este teléfono».
- Antes: ~65 s (#93, 2026-12-04, con el CSV de aquella prueba).
- Después (2026-12-10, hecha por el leader a petición del humano): HONOR ABR-NX1 (Android 16), APK debug de esta rama (árbol de trabajo sobre `b01c3a2`) instalada con `adb install -r`.
  - Montaje: un vehículo vacío nuevo, «Perf 112», y el CSV `fuelioRefuels(3000)` del dataset de la medición, cargado en el asistente por CDP (Playwright `connectOverCDP`).
  - Tiempos, medidos por reloj desde el host:
    - Vista previa: **~1,1 s**, desde elegir el fichero hasta que se habilita «Importar».
    - Import: **~3,0 s**, desde el clic en «Importar» hasta que aparece «Importación terminada».
  - Resultado: 2910 repostajes creados, 30 omitidos y 60 con error (30 de parseo y 30 en conflicto). Es lo esperado del dataset.
  - Datos: antes de la prueba se hizo copia de `databases/`, `files/`, `no_backup/` y `app_webview/` en `~/ikrive-backups/2026-12-10-pre-112/`. Después se restauró, con el sha256 de `ikriveSQLite.db` idéntico (`ae1af814…215d3b`).
  - Salvedad: el «antes» no se repitió con el mismo CSV, sino que es la cifra de #93.

Si el humano repite la prueba, el CHANGELOG debe usar esa cifra en lugar de la estimada.

## Cambios por archivo

**Código del import:**

- `apps/web/src/lib/data-source/local/csv-import.ts` (T6):
  - `applyRows` genera los ids con `crypto.randomUUID()` y no usa `RETURNING`.
  - Agrupa las filas por tabla y las inserta con `insertInBatches`, que hace `INSERT` de varias filas en lotes de `floor(999 / columnas)`. El orden es lecturas, repostajes, mantenimientos y gastos: primero las lecturas, por las FK.
  - Todo va dentro de la misma `db.transaction` y por drizzle.
  - Las filas se preparan tras el `BEGIN`, que ya cede una macrotarea.
- `packages/shared/src/csv-import/apply.ts` (T7):
  - `odometerIndex`: dos árboles de Fenwick sobre las fechas comprimidas, uno con el máximo de valor por prefijo y otro con el mínimo por sufijo. Responden en O(log n) si hay conflicto, con las mismas desigualdades estrictas que `findOdometerConflict`.
  - `planCsvImport` solo llama a `validateOdometerWrite`, con el mismo array `readings` de siempre, si la fila es futura o el índice detecta conflicto. Así el conflicto devuelto es exactamente el mismo.
  - `validateOdometerWrite` y `findOdometerConflict` no cambian.

**Tests:**

- `packages/shared/src/csv-import/apply.test.ts`: nuevo `matches the reference planner on generated imports`.
  - Compara con una copia del bucle anterior sobre 40 casos generados con semilla fija (mulberry32). Los casos tienen lecturas guardadas, filas repetidas, mismos días, valores casi iguales y fechas futuras.
  - Afirma que se ejercitan todas las ramas: fecha futura, conflicto con una lectura guardada, conflicto con una fila aceptada y duplicados.
  - Lo comprobé con mutaciones a mano: quitar el árbol de sufijo, desplazar el prefijo y desviar un `>` o un `<` en ±1 hacen fallar el test.
  - Las expectativas de los tests existentes no cambian; solo se han añadido imports.
- `apps/web/src/lib/data-source/local/local-csv-import.test.ts`: `describe('same result after the speed-up')` con 3 tests (T3 y T4). Los tests existentes no cambian; solo se han añadido imports.
- `apps/web/src/lib/data-source/local/__snapshots__/csv-import-equivalence.json`: generado antes del cambio.
  - sha256 `f27b2f09…889f4f`, el mismo después del cambio.
  - Tamaño: ~360 KB.

**Infraestructura de medición (T1):**

- `apps/web/src/test/bridged-sqlite.ts` y su test.
- `apps/web/src/test/csv-import-dataset.ts` y su test.
- `apps/web/vitest.perf.config.ts`.
- `apps/web/src/lib/data-source/local/csv-import.perf.ts`, con `CALL_MS = 9.94`.
- `apps/web/package.json`: script `perf:csv-import`.
- `apps/web/tsconfig.json`: incluye `vitest.perf.config.ts`.

**Docs (T10):**

- `CONTRIBUTING.md` › Tests: los `*.perf.ts` y `perf:csv-import` no forman parte de `pnpm test` y usan mucha CPU.
- `CHANGELOG.md` › `[Unreleased]` › `Changed`: de ~65 s a menos de 1 s, estimado.

## Trazabilidad

| R | Evidencia |
|---|---|
| R1 | `apps/web/src/lib/data-source/local/csv-import.perf.ts` › `measures the local import of 3000 refuels`, que imprime la línea `CSV_IMPORT_PERF`. Apoyo: `src/test/bridged-sqlite.test.ts` › `counts the calls as the device callback sends them to the plugin` y `resolves every call after a macrotask`; `src/test/csv-import-dataset.test.ts` › `generates refuels with a duplicate, an error and a conflict every 100 rows`. |
| R2 | Este informe › Medición «antes», tomada con el código del import sin cambios. |
| R3 | Tabla antes/después: `modelledMs` baja de 65 028,71 a 772,42 (1,2 %). |
| R4 | Tabla antes/después: `maxBlockMs` baja de 64,01 a 10,37. |
| R5 | Tabla antes/después: la `fingerprint` es idéntica. Además, `csv-import.perf.ts` afirma que es igual en las 6 pasadas. |
| R6 | `local-csv-import.test.ts` › `same result after the speed-up` › `matches the summaries and rows of the equivalence dataset` (snapshot sin cambios). `apply.test.ts` › `matches the reference planner on generated imports`. |
| R7 | `local-csv-import.test.ts` › `matches the summaries and rows of the equivalence dataset`: filas normalizadas con su lectura enlazada, que debe tener la misma fecha y el mismo valor. `imports a Fuelio file in one transaction`, sin editar. |
| R8 | `local-csv-import.test.ts` › `previews the equivalence dataset with the same summary`. |
| R9 | `local-csv-import.test.ts` › `rolls back the equivalence dataset when its last write fails` y `rolls back when a write fails`, sin editar. |
| R10 | `csv-import-wizard.test.tsx` › `disables the controls while importing` y `local mode: previews and imports into the device database`, sin editar y en verde. |
| R11 | `apps/api/test/csv-import.test.ts` (19 tests, sin editar) y `packages/shared/src/csv-import/apply.test.ts` (expectativas existentes sin cambios). Todo en verde. |
| R12 | `pnpm harness --full` en verde (abajo). |

## `pnpm harness --full`

```
[OK]    129 features: 111 done, 17 pending, 0 spec_ready, 0 blocked
[OK]    Feature activa: #112 local-csv-import-speed (in_progress)
[OK]    Rama actual: feat/local-csv-import-speed
[OK]    pnpm lint
[OK]    pnpm typecheck
e2e test:       Tests  6 passed (6)
packages/shared test:       Tests  368 passed (368)
packages/db test:       Tests  3 passed (3)
apps/api test:       Tests  872 passed (872)
apps/web test:       Tests  1060 passed (1060)
[OK]    pnpm test
[OK]    Arnés en verde.
```

## Desviaciones y notas

- **Tres ejecuciones de `perf:csv-import` en vez de dos.** La primera no imprimió la línea por el reporter `minimal` de Vitest, que se elige cuando lo lanza un agente. El humano autorizó una ejecución extra. `vitest.perf.config.ts` fija ahora `reporters: ['default']`.
- **Ficheros que `design.md` no lista:**
  - `apps/web/tsconfig.json` incluye `vitest.perf.config.ts`, para que pase por el typecheck como `vitest.config.ts`.
  - `src/test/bridged-sqlite.test.ts` y `src/test/csv-import-dataset.test.ts` son los tests de la infraestructura nueva.
  - `storedImportRows` vive en `csv-import-dataset.ts`: lo comparten el perf (huella) y el snapshot.
- **T8:** no hace falta ceder más al event loop. Las filas se preparan tras el `BEGIN`, y el mayor tramo síncrono baja de 64 a 10 ms.
- **H2 se abordó para dar margen a R4,** no para cumplir R3. Tras quitar los viajes, el plan (61,6 ms) habría quedado como tramo más largo, a ~1 ms del límite de R4.
- **El `L` es un modelo (Riesgos de `design.md`).** La cifra real del móvil queda pendiente de la prueba opcional de Gate 2.
