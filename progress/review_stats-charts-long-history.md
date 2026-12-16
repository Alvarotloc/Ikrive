# Review — #129 stats-charts-long-history

**Veredicto:** APPROVED

## Reapertura (2026-12-16): tests largos cerca del timeout en la CI

Se revisa solo el diff sin commitear: `apps/web/src/features/stats/vehicle-stats-section.test.tsx`, el cambio de `feature_list.json` (#129 de `done` a `in_progress`), `progress/current.md` y la sección nueva de `progress/impl_stats-charts-long-history.md`.

### Alcance
- [x] `git diff HEAD --stat -- apps packages docker` muestra un solo fichero, el test. No hay cambios en el código de producción.
- [x] No se sube ningún timeout. El diff no añade `timeout`, `testTimeout` ni un tercer argumento a `it`/`it.each`. La configuración de vitest no cambia.
- [x] `feature_list.json` solo cambia el `status` de #129.

### Trazabilidad requirements ↔ tests, después del cambio
- R1: [x] `does not paint a dot per segment with 3000 segments`. Sin cambios y con `longHistory`.
- R2: [x] `paints a dot of radius 3 per segment with few segments`. Sin cambios.
- R3: [x] `shows the same segment tooltip with 3000 segments` y `shows the segment tooltip of a short series`. Sin cambios.
- R4/R8: [x] `keeps one bar per month and its tooltip with 240 months`. Sin cambios y con `longHistory`.
- R5: [x] `fits the X axis labels to the chart width (266 px)` → exactamente `[2,2,2]`, y `(1000 px)` → `[6,6,6]`. Coinciden con N = ⌊(ancho − 66) / 70⌋ acotado entre 2 y 6: 200/70 → 2 y 934/70 → 13, que se acota a 6. Con 120 puntos, `interval` = ⌈120/N⌉ − 1, así que salen exactamente N etiquetas. Área de trazado: `draws the plot area … (480 px)` → `{x: 61, width: 414}` y `(266 px)` → `{x: 61, width: 200}`, en los tres gráficos temporales. Afirman lo mismo que antes.
- R6: [x] `keeps Recharts' default X axis labels on a short series at the chart width`. Con `withData` a 266 px salen `[2,2,2]`: es el mismo caso que antes, ahora como test aparte. También lo cubre `series-density.test.ts`, que no cambia.
- R7: [x] `series-density.test.ts`, que no cambia.
- R9: [x] `keeps the key figures and the category chart with a long history`. Ahora no compara con un montaje de `withData`, sino con los valores literales de `withData`. Comprueba las seis cifras con su formato (`14.600 km`, `6,54 L/100 km`, €/km a 3 decimales, coste total), el desglose completo del coste total, que no aparece ninguna «—», las categorías del eje Y en orden y la leyenda. Es igual de estricto que antes: cualquier cambio en una cifra o en una categoría con el historial largo hace fallar el test. Además, ya no depende de que el montaje corto sea correcto. Los literales coinciden con los del primer test del fichero (allí en mi/USD) y con los datos de `withData`, que `longHistory` y `mediumHistory` heredan con `...`.
- R10: [x] El implementer pasó `pnpm harness --full` en verde (web 1140 tests). Por el límite de recursos, no lo he repetido. Lo pasará el leader antes del merge.

### `mediumHistory`
- [x] Tiene 120 tramos y 120 meses, más del doble de `LONG_SERIES_THRESHOLD` (60). Así entra en la rama `long` de `seriesDensity`, que es lo que prueban R5, el área de trazado y R9. La cobertura con 3000 tramos y 240 meses se mantiene en R1, R3 y R4/R8, que siguen usando `longHistory`.
- [x] Que 120 sea múltiplo de 2 y de 6 hace exacta la igualdad de R5. Con 3000 y 240 también lo era, así que la afirmación no se debilita.

### Sigue fallando con el código revertido
- [x] El informe del implementer dice que, con `stats-charts.tsx` de `main`, fallan los dos casos de R5 (`[40,40,40]` y `[120,120,120]`), R1 y R4/R8, y que el diff del fichero quedó vacío al restaurarlo. Lo he comprobado sobre el código: en `main` los gráficos usan `interval` `preserveEnd` y pintan los puntos, así que con 120 puntos salen muchas más de 2 o 6 etiquetas. `git status` confirma que `stats-charts.tsx` no tiene cambios. No he repetido la mutación, porque mi rol no me permite modificar ficheros en `apps/`, ni siquiera de forma temporal.
- R9 y los tests del área de trazado pasan también con `main`, como en la revisión anterior. Es lo esperado: R9 es un requisito de no regresión, y el área de trazado protege T16 frente a cambios futuros.

### Ejecución
Hice una sola ejecución, `vitest run src/features/stats/vehicle-stats-section.test.tsx --maxWorkers=4`, con `pgrep -f vitest` vacío antes y después. Pasaron los 20 tests en 10,53 s. El test más lento fue el de R9, con 667 ms; antes tardaba 1223 ms en local y 5101 ms en la CI. Todos los tests montan la sección una sola vez.

### Hallazgos
Ninguno.

### Avisos para el humano (no bloquean)
- La estimación de unos 2,8 s en la CI para el test más lento es una extrapolación del implementer (×4,2). Se confirmará cuando vuelva a pasar la CI del PR.
- R9 se comprueba ahora con 120 puntos y no con 3000. Las cifras no dependen de la longitud de la serie: salen de `stats`, y el componente solo cambia entre corta y larga, cosa que se cumple con 120.

## Revisión anterior (Gate 2, T16)

Segunda revisión tras el cambio pedido en Gate 2 (T16: `margin` explícito a partir de `CHART_MARGIN_X`). El resto del diff no ha cambiado respecto a la revisión anterior, salvo el test nuevo y la ampliación de los acceptance de #132 (que pasa a cubrir la medida real del ancho de las etiquetas; es otra feature y aquí no se evalúa).

Revisado contra el spec vigente (R5 con N = ⌊área de trazado / 70 px⌋ acotado entre 2 y 6, decisión del humano del 2026-12-16). La entrada #132 de `feature_list.json` se ignora, como pidió el leader.

## Trazabilidad requirements ↔ tests
- R1: [x] `vehicle-stats-section.test.tsx` › `does not paint a dot per segment with 3000 segments` (con 3000 tramos hay curva, `svg` y 0 `.recharts-line-dots circle`)
- R2: [x] `vehicle-stats-section.test.tsx` › `paints a dot of radius 3 per segment with few segments` (2 `circle` con `r="3"`)
- R3: [x] `vehicle-stats-section.test.tsx` › `shows the same segment tooltip with 3000 segments` y `shows the segment tooltip of a short series`. El literal de referencia es `'5 ene 2025 – 1 feb 2025640 km'` / `'Consumo : 6,44 L/100 km'`. El tramo se localiza por sus fechas y su distancia y su consumo se comparan con los de ese mismo tramo, y en el fixture son únicos por tramo.
- R4: [x] El mismo test del tooltip (encuentra un tramo arbitrario de los 3000) y `keeps one bar per month and its tooltip with 240 months` (240 barras, y en «Gasto por mes» tantas barras como valores distintos de 0)
- R5: [x] `series-density.test.ts` › `fits one label every 70 px between 2 and 6` (tabla de anchos con sus límites, 0 y NaN) y `shows at most the labels that fit on a long series`. `vehicle-stats-section.test.tsx` › `fits the X axis labels to the chart width` (exactamente [2,2,2] a 266 px y [6,6,6] a 1000 px en los tres gráficos temporales), además de T6/T9 con `≤ longSeriesTickCount(414)`. T16: `draws the plot area as wide as the X axis calculation assumes` lee el `rect` del `clipPath` del área de trazado y afirma `{ x: 61, width: 414 }` a 480 px y `{ x: 61, width: 200 }` a 266 px en los tres gráficos temporales. Así fija que margen izquierdo + eje Y = 61 y que el ancho real coincide con el que calcula `usePlotWidth`. Si cambia `left` o `right` del margen o el `width` del `YAxis` sin pasar por las constantes, el test falla. T11 lo mide en un navegador real.
- R6: [x] `series-density.test.ts` › `keeps the defaults up to 60 points` (`interval: 'preserveEnd'` con cualquier ancho). En el componente, el caso `withData` a 266 px y T7 dan 2 etiquetas en los tres gráficos.
- R7: [x] `series-density.test.ts` › `marks a series of 61 points as long` / `keeps the defaults up to 60 points` (`animate`). El cableado sale del mismo objeto `seriesDensity` que el de R1. En jsdom no se puede observar más, y el design (sección Tests) lo acepta.
- R8: [x] `keeps one bar per month and its tooltip with 240 months` (número de barras y tooltip con el mes y los tres importes del mismo mes)
- R9: [x] `keeps the key figures and the category chart with a long history` (textos de `withData` = textos de `longHistory`, y las categorías comprobadas literalmente)
- R10: [x] `pnpm harness --full` en verde, ejecutado por el reviewer (shared 387, db 3, api 955, web 1137), vuelto a ejecutar en esta revisión

## Tasks
- T1–T16: [x]. T16: `TIME_SERIES_MARGIN = { top: 5, right: CHART_MARGIN_X / 2, bottom: 5, left: CHART_MARGIN_X / 2 }` se pasa como `margin` a los dos `BarChart` y al `LineChart` temporales, y no se ha tocado el de «Gasto por categoría». Los tests existentes no cambian sus cifras. Hay una desviación menor en T8: el caso gemelo es un test aparte. Está justificada en el informe del implementer.

## Checkpoints
- C1: [x] El arnés está en verde, la única feature activa es #129 y la rama es `feat/stats-charts-long-history`.
- C2: [x] Están los tres ficheros, R1–R10 en EARS, la tabla cubre los 5 acceptance, todas las tasks están `[x]` y cada R tiene su test, que he leído.
- C3: [x] El diff toca `series-density.ts`/`.test.ts`, `stats-charts.tsx`, `vehicle-stats-section.test.tsx`, `CHANGELOG.md`, specs y progress, como dice el design. No hay refactors ajenos. La entrada #132 se ha excluido, como se pidió.
- C4: [x] No toca la API ni la BD. La lógica pura es de presentación y está en `features/stats/`, como el design. No hay textos nuevos, así que i18n no aplica.
- C5: [x] Sin `any`, sin `@ts-ignore` y sin `console.log`. Las fechas del fixture son `YYYY-MM-DD` en UTC.
- C6: [x] Harness en verde. Los tests afirman valores concretos. Las capturas en claro, oscuro y móvil están referenciadas y existen (he revisado `stats-mobile.png`: en el móvil salen 2 etiquetas por gráfico, sin solape).
- C7: [x] `impl_` tiene archivos, mapa R→test, T11 medido y la salida del harness. `current.md` está al día. `PLAN.md` no necesita cambios, porque la feature no cierra fase.

## Hallazgos
Ninguno bloqueante.

## Avisos para el humano (no bloquean)
- Con la regla de 70 px salen **2 etiquetas en el móvil y 4 en escritorio** (dos columnas), menos de lo que se esperaba al principio. Si quieres más, solo hay que cambiar `LONG_SERIES_TICK_SPACING`, pero entonces habría que volver a medir el solape (sobre todo con las fechas con año de #132).
- Con T16 ya está resuelto el aviso anterior sobre el ancho del eje Y y los márgenes: los dos salen de constantes y hay un test que compara el área real con la calculada. Ese test también pasaría sin T16 (el margen por defecto de Recharts es 5), pero eso es lo esperado: protege frente a cambios futuros, no frente al estado de antes.
- El hueco de 70 px por etiqueta sigue fijo. El design (decisión 3 y riesgos) lo deja para #132.
- En el móvil, el primer fotograma se pinta con 5 etiquetas (ancho inicial de 414 px) y luego pasa a 2. Es el riesgo que acepta el design.
- Con un `interval` numérico, la última etiqueta no siempre es la del último punto. Está asumido en el design (decisión 3).
- El eje de «Consumo por tramo» no muestra el año («2 ene», «10 feb»). Se resuelve en #132.

## Cambios requeridos
Ninguno.
