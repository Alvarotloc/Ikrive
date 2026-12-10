# Requirements — local-csv-import-speed

«Import local»: `csvImport.import` del `DataSource` local (`apps/web/src/lib/data-source/local/csv-import.ts`). «Motor puenteado»: el motor de los tests (`createMemorySqlite`) envuelto para que, como el plugin de Capacitor, cada llamada se resuelva en una macrotarea y quede contada (design › Medición). «Medición»: `pnpm --filter @ikrive/web perf:csv-import` (design › Medición), que importa el «CSV de 3000 filas» (Fuelio sintético y determinista, design › Datos). «Tiempo modelado»: mediana del import en Node + llamadas al motor × `L`, con `L` fijado en la medición de antes. «Dataset de equivalencia»: los datos de design › Datos, sobre un vehículo con datos previos.

## Medición

## R1
El script de medición DEBE dar en una línea JSON, para el CSV de 3000 filas importado con el motor puenteado en un vehículo vacío: la mediana y el mínimo del import, las llamadas al motor (`run`, `query` y total), el tiempo modelado, el tiempo de cada fase (decodificar, parsear, planificar), la mayor espera del event loop durante el import, la huella del resultado, Node y CPU.

## R2
El informe `progress/impl_local-csv-import-speed.md` DEBE recoger la salida de la medición con el código sin cambios (commit, máquina y `L` elegido) antes de cualquier cambio en `apps/` o `packages/` que no sea de la propia medición o de los tests de equivalencia.

## R3
CUANDO se ejecuta la medición antes y después del cambio en la misma máquina, el tiempo modelado después DEBE ser como mucho la mitad del de antes.

## R4
CUANDO se ejecuta la medición antes y después del cambio en la misma máquina, la mayor espera del event loop durante el import después NO DEBE superar la de antes.

## Mismo resultado

## R5
CUANDO se importa el CSV de 3000 filas, el sistema DEBE dar la misma huella del resultado (resumen y filas guardadas) antes y después del cambio.

## R6
CUANDO se importa el dataset de equivalencia, el sistema DEBE devolver el mismo resumen (`created`, `duplicates`, `rejected` con su `conflict`, `errors`, `skipped`, `droppedFuelFields`, `encodingReplaced`) que el código anterior al cambio.

## R7
CUANDO se importa el dataset de equivalencia, el sistema DEBE dejar en la BD las mismas lecturas (fecha, valor y `source`), repostajes, mantenimientos y gastos que el código anterior al cambio, con cada repostaje y mantenimiento con odómetro enlazado a una lectura de su misma fecha y valor.

## R8
CUANDO se previsualiza (`dryRun: true`) el dataset de equivalencia, el sistema DEBE devolver el mismo resumen que el import real, con `dryRun: true`, sin escribir nada.

## R9
SI falla la escritura de la última fila aceptada del dataset de equivalencia ENTONCES el sistema DEBE rechazar el import sin dejar ninguna fila suya en la BD.

## Pantalla y API

## R10
MIENTRAS el import está en curso, el asistente DEBE mostrar el botón «Importando…» y los controles deshabilitados, como hoy.

## R11
La API DEBE dar los mismos resultados de import CSV que antes del cambio: `apps/api/test/csv-import.test.ts` y `packages/shared/src/csv-import/apply.test.ts` pasan sin cambiar sus expectativas.

## R12
El sistema DEBE pasar `pnpm harness --full` en verde.

## Acceptance → requirements

| Criterio de `feature_list.json` | Requirements |
|---|---|
| Hay una medición reproducible del import local de 3000 filas antes y después del cambio, documentada en progress/ | R1, R2 |
| El import local de 3000 filas tarda como mucho la mitad que antes, con el mismo resultado (mismas filas creadas, omitidas y con error) | R3, R5, R6, R7, R8, R9, R11 |
| La pantalla sigue sin bloquearse durante el import | R4, R10 |
| pnpm harness --full pasa en verde | R12 |
