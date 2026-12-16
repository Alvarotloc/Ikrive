# Implementación — stats-charts-long-history (#129)

**Estado: done.** Todas las tasks están hechas (T1–T16; T16 es el cambio pedido en Gate 2). La regla es nueva: el eje X de una serie larga lleva N = ⌊ancho del área de trazado / 70 px⌋ etiquetas, con N entre 2 y 6. T11 está medido en un build propio y no hay solape ni a 390 px ni a 1280 px. `pnpm harness --full` pasa en verde. El bloqueo de las dos vueltas anteriores queda resuelto.

## Cambios por archivo

- `apps/web/src/features/stats/series-density.ts` (nuevo): `LONG_SERIES_THRESHOLD = 60`, `LONG_SERIES_TICK_SPACING = 70`, `LONG_SERIES_MIN_TICKS = 2`, `LONG_SERIES_MAX_TICKS = 6`, `SeriesDensity`, `longSeriesTickCount(plotWidth)` y `seriesDensity(length, plotWidth)`. Un ancho NaN, 0 o negativo da 2 etiquetas.
- `apps/web/src/features/stats/series-density.test.ts` (nuevo): 4 tests unitarios (T2).
- `apps/web/src/features/stats/stats-charts.tsx`:
  - Constantes `Y_AXIS_WIDTH = 56` (la usan los `YAxis` de los tres gráficos temporales) y `CHART_MARGIN_X = 10`.
  - T16: constante `TIME_SERIES_MARGIN = { top: 5, right: CHART_MARGIN_X / 2, bottom: 5, left: CHART_MARGIN_X / 2 }`, pasada como `margin` a los tres gráficos temporales (`BarChart` de distancia, `LineChart` de consumo, `BarChart` de gasto). Así `usePlotWidth` ya no depende del margen por defecto de Recharts. El margen efectivo es el mismo (5 en cada lado), así que no se repiten las capturas de T11.
  - Hook local `usePlotWidth()`: empieza en 414 px y guarda `width − 56 − 10` en un `useState`.
  - `ChartFigure`: nuevo `onResize?` opcional, que se pasa al `ResponsiveContainer`.
  - En los tres gráficos temporales, `seriesDensity(serie.length, anchoTrazado)` decide `XAxis interval` e `isAnimationActive`, y en «Consumo por tramo» también `Line dot`.
  - «Gasto por categoría», `data` y los `Tooltip` no cambian.
- `apps/web/src/features/stats/vehicle-stats-section.test.tsx`:
  - El `ResizeObserver` falso informa de `observedWidth`, una variable del módulo que vuelve a 480 en `beforeEach`.
  - Los tests de T6 y T9 comparan con `longSeriesTickCount(DEFAULT_PLOT_WIDTH)`, que da 5 con 414 px.
  - Test nuevo de T15: `fits the X axis labels to the chart width`.
  - Test nuevo de T16: `draws the plot area as wide as the X axis calculation assumes`. Lee el `rect` del `clipPath` con el que Recharts recorta el área de trazado y comprueba en los tres gráficos `x = 61` (5 + 56) y `width` = 414 a 480 px y 200 a 266 px, que son los anchos que usa `usePlotWidth`. Prueba de mutación: con `left: 20` el test falla; se ha vuelto a dejar `CHART_MARGIN_X / 2`. Los tests existentes no cambian sus cifras.
  - Siguen como estaban el fixture `longHistory` y los tests de T5, T7, T8 y T10. Los tests anteriores a la feature no se han editado.
- `CHANGELOG.md`: entrada en `[Unreleased]` › `Changed` (T12, sin cambios en esta vuelta).
- `specs/stats-charts-long-history/tasks.md`: marcadas T1–T16.

## T11 — revisión visual y medida de solape

Montaje:
- `pnpm build` de esta rama, servido con `node apps/api/dist/server.js` y `NODE_ENV=production` (igual que `e2e/server.mjs`). `DATA_DIR` temporal en `/tmp/claude-1000/s/843581373413/scratchpad/stats-shots-width-GO2Bwe/data`, puerto libre 40299.
- Datos: un usuario nuevo con un vehículo y 3001 repostajes importados de un CSV de Fuelio. Dan 3000 tramos y 99 meses.
- Medida en Chrome con playwright-core y `es-ES`.

Al acabar paré el servidor por su PID (144342), después de comprobar su línea de órdenes, su cwd y su `DATA_DIR`, y borré el `DATA_DIR`.

Etiquetas del eje X medidas con `getBoundingClientRect`, en px:

| Ancho | Gráfico | Área de trazado | Etiquetas (izq–der) | Hueco mínimo | ¿Se solapan? |
|---|---|---|---|---|---|
| 390 | Distancia / Gasto por mes | 200 | ene 2017 98,69–149,33, mar 2021 199,27–250,77 | 49,94 | No |
| 390 | Consumo por tramo | 200 | 2 ene 107,55–138,45, 10 feb 205,52–240,55 | 67,07 | No |
| 1280 | Distancia / Gasto por mes | 335 | ene 2017, feb 2019, mar 2021, abr 2023 | 33,12 | No |
| 1280 | Consumo por tramo | 335 | 2 ene, 22 ene, 10 feb, 2 mar | 47,22 | No |

Salen **2 etiquetas en el móvil y 4 en escritorio**, como preveía el design. El área de trazado medida (la rejilla) coincide con la calculada: 266 − 66 = 200 y 401 − 66 = 335.

Lo demás que se comprobó en claro, oscuro y móvil:
- «Consumo por tramo» no pinta ningún punto (0 `circle`).
- Hay 99 barras en «Distancia por mes» y 132 en «Gasto por mes».
- El tooltip muestra las fechas, la distancia y el consumo de un mismo tramo, por ejemplo «29 may 2020 – 30 may 2020 · 465 km · Consumo : 6,5 L/100 km».
- La sección se pinta en unos 480–505 ms (orientativo).

En `shots.mjs`, la columna `ticks` sale a 0 porque su selector no encuentra las etiquetas. Los recuentos y los huecos buenos son los de `measure.mjs`.

Capturas y scripts (fuera del repo):
- Claro: `/tmp/claude-1000/s/843581373413/scratchpad/stats-shots-width-GO2Bwe/shots/stats-light.png`, tooltip: `/tmp/claude-1000/s/843581373413/scratchpad/stats-shots-width-GO2Bwe/shots/consumption-tooltip-light.png`
- Oscuro: `/tmp/claude-1000/s/843581373413/scratchpad/stats-shots-width-GO2Bwe/shots/stats-dark.png`, tooltip: `/tmp/claude-1000/s/843581373413/scratchpad/stats-shots-width-GO2Bwe/shots/consumption-tooltip-dark.png`
- Móvil (390×844 @2x): `/tmp/claude-1000/s/843581373413/scratchpad/stats-shots-width-GO2Bwe/shots/stats-mobile.png`, tooltip: `/tmp/claude-1000/s/843581373413/scratchpad/stats-shots-width-GO2Bwe/shots/consumption-tooltip-mobile.png`
- Scripts: `/tmp/claude-1000/s/843581373413/scratchpad/stats-shots-width-GO2Bwe/signup.mjs`, `/tmp/claude-1000/s/843581373413/scratchpad/stats-shots-width-GO2Bwe/seed-csv.mjs`, `/tmp/claude-1000/s/843581373413/scratchpad/stats-shots-width-GO2Bwe/shots.mjs` y `/tmp/claude-1000/s/843581373413/scratchpad/stats-shots-width-GO2Bwe/measure.mjs`. Este último ahora informa también del área de trazado y de los huecos.

Observación que no bloquea: con datos sintéticos que oscilan entre 5 y 8 L/100 km, la curva de consumo se ve como una banda maciza. Se debe a los datos, no a esta feature.

## Trazabilidad

| R | Test |
|---|---|
| R1 | `vehicle-stats-section.test.tsx` › `does not paint a dot per segment with 3000 segments` |
| R2 | `vehicle-stats-section.test.tsx` › `paints a dot of radius 3 per segment with few segments` |
| R3 | `vehicle-stats-section.test.tsx` › `shows the same segment tooltip with 3000 segments`. El formato de referencia está en `shows the segment tooltip of a short series` |
| R4 | `vehicle-stats-section.test.tsx` › `shows the same segment tooltip with 3000 segments` y `keeps one bar per month and its tooltip with 240 months` |
| R5 | `series-density.test.ts` › `fits one label every 70 px between 2 and 6` y `shows at most the labels that fit on a long series`. `vehicle-stats-section.test.tsx` › `fits the X axis labels to the chart width`, `does not paint a dot per segment with 3000 segments` y `keeps one bar per month and its tooltip with 240 months`. Que el área real coincide con la del cálculo (T16): `draws the plot area as wide as the X axis calculation assumes`. Además, la medida de T11 |
| R6 | `series-density.test.ts` › `keeps the defaults up to 60 points`. `vehicle-stats-section.test.tsx` › `paints a dot of radius 3 per segment with few segments` y `fits the X axis labels to the chart width` (el caso `withData` a 266 px) |
| R7 | `series-density.test.ts` › `marks a series of 61 points as long` y `keeps the defaults up to 60 points`. El cableado lo cubre el test de R1, que sale del mismo `seriesDensity` |
| R8 | `vehicle-stats-section.test.tsx` › `keeps one bar per month and its tooltip with 240 months` |
| R9 | `vehicle-stats-section.test.tsx` › `keeps the key figures and the category chart with a long history` |
| R10 | `pnpm harness --full` (abajo) |

## `pnpm harness --full`

```
[OK]    Feature activa: #129 stats-charts-long-history (in_progress)
[OK]    pnpm lint
[OK]    pnpm typecheck
packages/db      Tests 3 passed
packages/shared  Test Files 47 passed, Tests 387 passed
e2e              Tests 6 passed
apps/api         Test Files 62 passed, Tests 955 passed
apps/web         Test Files 139 passed, Tests 1137 passed
[OK]    pnpm test
[OK]    Arnés en verde.
```

## Desviaciones del spec

- T8: el «caso gemelo con `withData`» es un test aparte, `shows the segment tooltip of a short series`, y no un bloque dentro del test de T8. Fija el formato de referencia literal y comprueba que el helper `segmentTooltip` lo reproduce. El test de 3000 tramos usa ese mismo helper.
- Ninguna otra.
- Nota para el leader (no es desviación del código): `design.md`, apartado de riesgos («El ancho del eje Y está escrito a mano»), sigue diciendo que «el gráfico no fija `margin`», lo que contradice la decisión 3 y T16. No lo he editado porque el spec no es mío; conviene actualizar esa frase.
