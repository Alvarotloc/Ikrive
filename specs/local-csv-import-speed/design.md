# Design — local-csv-import-speed

En el móvil (#93, APK debug, modo local) importar 3000 repostajes de Fuelio tardó ~65 s (`progress/history.md`). Esta feature primero **mide** y solo después cambia lo que la medición señale. El diseño fija la medición, la red de equivalencia y los candidatos. La optimización concreta la elige el implementer con los números y la justifica en `progress/impl_local-csv-import-speed.md`.

## Dónde se va el tiempo hoy (hipótesis a confirmar)

Flujo actual de `localCsvImport` (`local/csv-import.ts`):

1. Límite de tamaño.
2. `parseInput`, `requireVehicle` y `settingsRow`.
3. `decodeCsv` y `parseCsvImport`, síncronos.
4. Cuatro `list*` del vehículo.
5. `planCsvImport`, síncrono.
6. Un solo `db.transaction` con `applyRows`.

**Ya es una sola transacción** (un `BEGIN`, lo afirma `imports a Fuelio file in one transaction`). El coste no viene de «una transacción por fila».

| # | Candidato | Por qué es sospechoso | Cómo se ve en la medición |
|---|---|---|---|
| H1 | **Llamadas al plugin por fila.** Un repostaje son 2 llamadas: el `INSERT … RETURNING` de la lectura va por `query` (`native-sqlite.ts`) y el del repostaje por `run`. Con 3000 repostajes salen ~6000 viajes al puente de Capacitor, unos 10 ms por viaje si todo se fuese en eso. | Los ids ya se generan en JS (`$defaultFn(() => crypto.randomUUID())` en `packages/db/src/schema/*`), así que el `RETURNING` sobra. Un `INSERT` de varias filas agrupa viajes. | `calls` y tiempo modelado. |
| H2 | **Plan O(n·m).** Por cada fila, `validateOdometerWrite` copia las lecturas (`filter` por `ownReadingId`) y las recorre (`findOdometerConflict`), con las lecturas guardadas más las ya aceptadas. Con 3000 filas son ~4,5 M comparaciones y 3000 copias, en un solo tramo síncrono. | Coste de CPU que en el móvil se multiplica, y una espera larga del event loop. | Fase `plan` y `maxBlockMs`. |
| H3 | **Construir SQL con drizzle por sentencia** (~6000 veces). | Coste JS por fila. | Mediana sin latencia frente a la suma de las fases. |
| H4 | **Decodificar y parsear.** | Síncrono, pero lineal. | Fases `decode` y `parse`. |

Hipótesis descartadas de entrada:

- Una transacción por fila: no la hay.
- Los `list*` previos: son 4 consultas.

### Restricciones de cualquier optimización

- **Mismo resultado** (R5–R9).
  - Si cambia el plan, `rejected[].conflict` debe ser la **misma** lectura que hoy. `findOdometerConflict` devuelve la primera en el orden del array: primero las guardadas en el orden de `listReadings` (`desc(date), desc(value)`) y luego las aceptadas en orden de proceso. Una estructura ordenada (máximo y mínimo por prefijo) solo vale si reproduce esa elección.
  - El orden de proceso, la deduplicación por `csvRowKey` y la clave `odometer|…` que añade cada fila aceptada no cambian.
- **Atomicidad:** todas las escrituras siguen en una sola `db.transaction`. Un fallo en cualquier lote deshace todo (R9).
- **Límites de SQLite:** un `INSERT` de varias filas cabe en 999 parámetros (`SQLITE_MAX_VARIABLE_NUMBER` antiguo, para no depender de la versión de SQLCipher del plugin). Lote = `floor(999 / columnas)`.
- **Contrato del motor:** la optimización pasa por drizzle y el `AsyncRemoteCallback` (`deviceCallback` / `createMemorySqlite`), para que los tests ejerciten el mismo camino que el dispositivo. Un `INSERT` sin `RETURNING` va por `run`; uno con `RETURNING` sigue por `query` (bug de Android documentado en `native-sqlite.ts`).
- **API:** si se cambia `planCsvImport` (o un helper de `@ikrive/shared`), la API lo hereda. Sus tests no cambian de expectativas (R11). El repositorio de la API no se toca.
- **Event loop** (R4): ningún tramo síncrono nuevo más largo que el mayor de hoy. Si un cambio lo alarga, ceder con una macrotarea entre fases o entre lotes (`await new Promise((r) => setTimeout(r, 0))`). No se añade progreso por filas: la UI sigue con el botón «Importando…» de hoy.

## Medición (R1–R5)

El repo ya tiene un bench, `scripts/bench/sale-report.mjs`, pero es `.mjs` sin TypeScript y no puede importar el `DataSource` local (alias `@/`, `@ikrive/db/schema`). Por eso la medición es un fichero de Vitest con su propia configuración, **fuera de `pnpm test`**.

- **Nuevo** `apps/web/vitest.perf.config.ts`: hereda `vite.config.ts` como `vitest.config.ts`, con `include: ['src/**/*.perf.ts']`, `environment: 'node'`, `setupFiles: ['./src/test/setup-unit.ts']`, `fileParallelism: false` y un `testTimeout` amplio (10 min).
- **Nuevo** script `"perf:csv-import": "vitest run --config vitest.perf.config.ts"` en `apps/web/package.json`.
- **Nuevo** `apps/web/src/test/bridged-sqlite.ts`, que exporta `createBridgedSqlite(inner)` y devuelve `{ callback, calls }`.
  - `callback` es un `AsyncRemoteCallback` que delega en `inner`.
  - Cuenta las llamadas con la misma regla que `deviceCallback`: `run` si no es lectura ni lleva `RETURNING`, y `query` en otro caso. La regex se comparte o se copia con un comentario.
  - Resuelve cada resultado tras una macrotarea (`setTimeout(…, 0)`), como el puente de Capacitor. Así el import deja de ser un único bloque de microtareas y la espera del event loop se puede medir.
- **Nuevo** `apps/web/src/lib/data-source/local/csv-import.perf.ts`. Un solo `it`, secuencial:
  1. Genera el CSV de 3000 filas.
  2. Hace 1 pasada de calentamiento y 5 medidas. Cada pasada usa BD nueva (`openLocalDatabase` sobre el motor puenteado) y un vehículo vacío, y llama a `csvImport.import`.
  3. Mientras dura el import, un `setInterval(…, 1)` registra el mayor hueco entre ticks (`maxBlockMs`, mediana de las 5).
  4. Fases: mide `decodeCsv`, `parseCsvImport` y `planCsvImport` por separado, con los mismos argumentos que usa el import.
  5. Huella: `sha256` del JSON canónico del resumen y de las filas guardadas, sin ids ni `createdAt` y en orden estable.
  6. Imprime una línea `CSV_IMPORT_PERF {json}` con `{ rows, runs, medianMs, minMs, calls: { run, query, total }, callMs, modelledMs, phases: { decodeMs, parseMs, planMs }, maxBlockMs, dryRunMedianMs, fingerprint, node, cpu }`.
  7. `callMs` sale de `IKRIVE_PERF_CALL_MS`, o de la constante del fichero, que se fija en T2.
- **Calibración de `L` (`callMs`):** `L = (65 000 − medianMs_antes) / calls_antes`, a partir de la medición del móvil. Se calcula una vez en T2, se escribe como constante en el `.perf.ts` y se usa igual antes y después.
- **Reproducible:** el «antes» se mide en T2 con el código de producción sin cambios. Solo existen ya el `.perf.ts`, `bridged-sqlite.ts`, el dataset y la configuración. Para repetirlo más tarde: `git worktree add <scratchpad>/before <commit de T2>`, copiar esos cuatro ficheros, `pnpm install --offline` y ejecutar el script.
- **CPU:** un hilo, 6 imports de 3000 filas seguidos. Se estiman 1–3 min por ejecución y se ejecuta dos veces (antes y después). **El implementer avisa al leader antes de cada ejecución** (AGENTS.md › Reglas duras).

## Datos (R5–R9)

**Nuevo** `apps/web/src/test/csv-import-dataset.ts`, determinista (sin `Math.random` ni fecha actual; las fechas son anteriores a 2026):

- `fuelioRefuels(count)`: CSV Fuelio (cabecera como `fixtures/fuelio.csv`) con `count` filas de `## Log`. Odómetro creciente y una fecha por día. Cada 100 filas mete una repetida (duplicado), una con un número inválido (error de parse) y una con el odómetro hacia atrás (conflicto). Así la huella cubre creadas, omitidas y con error.
- `equivalenceDataset()`, que devuelve:
  - **Datos previos** para sembrar con el `DataSource` local: lecturas manuales, un repostaje igual a una fila del CSV y un gasto igual a uno del CSV.
  - **Un CSV Fuelio** de ~1000 filas con repostajes y `## Costs` (mantenimiento con y sin odómetro, y gastos). Incluye duplicados dentro del fichero y contra lo guardado, conflictos contra lo guardado y contra filas aceptadas antes, fechas futuras (año 2099) y filas con error.
  - **Un CSV LubeLogger de odómetro** que se importa después, con lecturas que coinciden con repostajes (duplicado) y lecturas en conflicto.
  - Con ~1000 filas se pasa de cualquier tamaño de lote (> 999 / columnas).

**Snapshot de equivalencia:** `apps/web/src/lib/data-source/local/__snapshots__/csv-import-equivalence.json` (`toMatchFileSnapshot`).

- Se genera con el código sin cambios (T3) y se versiona. Después del cambio no puede cambiar.
- Contiene los dos resúmenes y las filas guardadas normalizadas: lecturas `{date, value, source}`; repostajes, mantenimientos y gastos sin ids ni `createdAt`, en orden estable. Cada registro se guarda con la `{date, value, source}` de su lectura enlazada.

## Archivos por capa

**apps/web**

- Nuevos: `vitest.perf.config.ts`, `src/test/bridged-sqlite.ts`, `src/test/csv-import-dataset.ts`, `src/lib/data-source/local/csv-import.perf.ts` y `src/lib/data-source/local/__snapshots__/csv-import-equivalence.json`.
- `package.json`: script `perf:csv-import`.
- `src/lib/data-source/local/csv-import.ts`: la optimización de las escrituras, si la medición respalda H1/H3, y las cesiones, si hacen falta para R4.
- `src/lib/data-source/local/local-csv-import.test.ts`: los tests de equivalencia, de vista previa y de rollback (`describe('same result after the speed-up')`).

**packages/shared** (solo si la medición respalda H2)

- `src/csv-import/apply.ts`: el plan con la comprobación de odómetro incremental.
- `src/csv-import/apply.test.ts`: test que compara el plan nuevo con una referencia basada en `validateOdometerWrite` sobre datos generados.
- No se cambian `validateOdometerWrite` ni `findOdometerConflict`, que los usan las escrituras sueltas.

**Docs**

- `CONTRIBUTING.md` › Tests: una línea sobre `*.perf.ts` / `perf:csv-import`, que no forman parte de `pnpm test`.
- `CHANGELOG.md` › `[Unreleased]` › `Changed`: el import CSV en «En este teléfono» es más rápido, con la cifra medida.

Sin cambios de BD, migraciones, contrato HTTP, `DataSource` (`types.ts`), i18n ni UI.

## Tipos y firmas nuevas

```ts
// apps/web/src/test/bridged-sqlite.ts
export interface BridgeCalls { run: number; query: number }
export function createBridgedSqlite(inner: AsyncRemoteCallback): { callback: AsyncRemoteCallback; calls: BridgeCalls };

// apps/web/src/test/csv-import-dataset.ts
export function fuelioRefuels(count: number): string;
export function equivalenceDataset(): { seed: (local: DataSource, vehicleId: string) => Promise<void>; fuelio: string; odometer: string };
```

## Impacto en UI

Ninguno. El asistente sigue igual: spinner de la vista previa y botón «Importando…» con los controles deshabilitados. Lo cubren sin cambios `disables the controls while importing` y `local mode: previews and imports into the device database` de `csv-import-wizard.test.tsx` (R10).

## Alternativas descartadas

- **Mover parseo y plan a un Web Worker:** no reduce los viajes al puente (H1), que el plugin solo admite desde el hilo principal. Además añade un chunk y mensajes, y la pantalla ya no se bloquea.
- **Una sola llamada nativa con todas las sentencias (`executeSet` del plugin):** se salta drizzle y el `AsyncRemoteCallback`, así que los tests con better-sqlite3 no ejercitarían ese camino. También habría que añadir un método nuevo a los dos motores. El `INSERT` de varias filas por drizzle consigue la mayor parte del ahorro y sigue probado.
- **Medir solo en el teléfono:** no es reproducible sin móvil ni comparable entre commits.
- **Simular latencia real en cada pasada** (`setTimeout(…, L)` por llamada): con ~6000 llamadas serían ~60 s por pasada. El modelo `mediana + llamadas × L` da lo mismo sin gastar CPU.

## Riesgos

- **El modelo de `L` es una suposición:** atribuye al puente todo lo que el móvil tarda de más sobre Node. Si el coste real estuviera en la CPU del móvil (H2/H3), el modelo lo infravaloraría. Por eso la medición da también las fases y la mediana sin latencia, y se propone repetir la prueba en el móvil (Decisión 1).
- **Conflicto distinto en `rejected`:** un plan incremental que elija otra lectura en conflicto. Lo detectan el snapshot (R6) y el test contra la referencia.
- **Rollback parcial con lotes:** lo cubre R9.
- **Ruido:** misma máquina, mismo Node, sin otras cargas, mediana de 5 pasadas.

## Fuera de alcance

- Acelerar la vista previa (`dryRun`) más allá de lo que gane por compartir código. Su tiempo se informa (`dryRunMedianMs`).
- La velocidad del import CSV de la API y el import zip.
- Una barra de progreso por filas.

## Decisiones a validar

1. **Métrica de «la mitad»:** el criterio se evalúa con el tiempo modelado en Node (`mediana + llamadas × L`, con `L` calibrado con los 65 s de #93). En Gate 2 se **recomienda** que el humano repita la prueba del móvil (APK debug, 3000 repostajes) y anote el tiempo en `progress/impl_local-csv-import-speed.md`. No bloquea el merge, pero es la cifra de referencia: si existe, el CHANGELOG usa el tiempo del móvil antes/después en vez del modelado.
2. **Uso de CPU:** la medición corre en un hilo, con 1 calentamiento y 5 pasadas de 3000 filas (~1–3 min), dos veces en total (T2 y T11). No entra en `pnpm test` ni en `pnpm harness --full`. Los tests de equivalencia usan ~1000 filas dentro de `pnpm test`.
3. **Snapshot versionado** generado con el código actual como fuente de verdad del «mismo resultado».
4. **Si no se llega a la mitad** sin romper la equivalencia, el implementer para y avisa al leader con los números. No se relajan los requisitos.
