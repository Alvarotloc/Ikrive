# Implementación — consumption-axis-year (#132)

**Estado: done.** `sdd: false`, sin spec: guiado por la `description` y los `acceptance` de la feature. Checks del arnés en verde, ejecutados de uno en uno (restricción de CPU).

## Cambios por archivo

- `apps/web/src/features/stats/format.ts`
  - Formateador `shortDateWithYear` (`Intl.DateTimeFormat` con `day`, `month: 'short'`, `year`, UTC): «2 ene 2017» en `es`, «Jan 2, 2017» en `en`. Sigue el mismo patrón que `shortDate` y `month`, sin cadenas a mano.
  - `spansSeveralYears(dates)`: dice si unas fechas `YYYY-MM-DD` caen en más de un año natural.
- `apps/web/src/features/stats/series-density.ts`
  - Sale `LONG_SERIES_TICK_SPACING = 70`. Entra `LONG_SERIES_LABEL_GAP = 12`, que es el hueco mínimo entre etiquetas.
  - `longSeriesTickCount(plotWidth, labelWidth)` = ⌊plotWidth / (labelWidth + 12)⌋, entre 1 y 6.
  - `seriesDensity(length, plotWidth, labelWidth)`.
  - Funciones puras e inyectables para medir:
    - `widestLabel(labels, measure)`: mide cada etiqueta distinta una vez y devuelve la más ancha.
    - `createTextMeasurer(font, createCanvas?)`: un `OffscreenCanvas` y su contexto por medidor, y `measureText` en memoria. Si no hay canvas (jsdom, navegadores antiguos), estima 0,6 × tamaño de letra por carácter.
    - `axisFont(style, defaultSize)`: compone la fuente del canvas a partir de un estilo computado.
    - `calibrate(measure, drawn)`: escala todas las medidas al ancho real con el que el navegador pinta una etiqueta.
- `apps/web/src/features/stats/stats-charts.tsx`
  - «Consumo por tramo» usa `format.shortDateWithYear` en el eje X si `spansSeveralYears(endDate de los tramos)`, y `format.shortDate` si no. El `Tooltip` no se toca.
  - Hook nuevo `useXAxisLabelWidth(series, key, formatLabel)`. Solo trabaja con series largas (más de 60 puntos). En cada render, un `useLayoutEffect` lee una sola vez por gráfico el estilo computado y `getComputedTextLength()` de la primera etiqueta del eje. La primera etiqueta es siempre la del primer punto, porque `interval` cuenta desde él, así que su texto es estable y no hay oscilación. Si todavía no hay etiqueta, usa la fuente de la `figure` con el tamaño de `tick`. El estado no cambia si la medida es la misma. Un `useMemo` mide con canvas todas las etiquetas formateadas, ya calibradas.
  - `ChartFigure` recibe un `figureRef` opcional.
  - Constante `TICK_FONT_SIZE = 12`, que usa `tick`.
- `apps/web/src/features/stats/format.test.ts`: casos de `shortDateWithYear` y `spansSeveralYears`.
- `apps/web/src/features/stats/series-density.test.ts`: reescrito para la nueva firma, con tests de `widestLabel`, `createTextMeasurer` (canvas falso y fallback), `calibrate` y `axisFont`.
- `apps/web/src/features/stats/vehicle-stats-section.test.tsx`:
  - Hoja de estilo por test (`addStylesheet`, quitada en `afterEach`) que da 12 px a las etiquetas. jsdom ignora el atributo SVG `font-size` y devolvería 16 px.
  - Helpers `fittingLabels` y `xAxisLabels`. El texto de las etiquetas está en `.recharts-xAxis-tick-labels`, no en `.recharts-xAxis`.
  - Tests nuevos:
    - `leaves the year out of the X axis labels when all the segments end in the same year`
    - `adds the year to the X axis labels when the segments end in more than one year` (también comprueba el tooltip)
    - `measures the X axis labels with a canvas in the font of the axis`
    - `scales the measures to the width of a drawn X axis label`
  - Tests ajustados:
    - `does not paint a dot per segment with 3000 segments`: ahora comprueba además que las etiquetas llevan año.
    - `keeps one bar per month and its tooltip with 240 months`
    - `fits the X axis labels to the chart width (266 px)`: espera `[2, 3, 2]`, porque las fechas de un solo año («29 ago») son más estrechas que los meses («ene 2006»).
- `CHANGELOG.md`: una línea en `[Unreleased]` › `Changed`.

## Trazabilidad (acceptance → test)

| Acceptance | Test |
|---|---|
| Año en las etiquetas si los tramos abarcan más de un año; si no, como ahora | `vehicle-stats-section.test.tsx` › `adds the year to the X axis labels when the segments end in more than one year`, `leaves the year out of the X axis labels when all the segments end in the same year`, `does not paint a dot per segment with 3000 segments` (3000 tramos con año). `format.test.ts` › `formats months and dates in UTC with the user's locale` y `spansSeveralYears` |
| El tooltip no cambia | `adds the year to the X axis labels…` (tooltip con año en el eje), `shows the segment tooltip of a short series` y `shows the same segment tooltip with 3000 segments` (sin cambios) |
| Test de componente con un año y con varios | Los dos primeros de la fila anterior |
| Número de etiquetas según el ancho medido (canvas, una vez por gráfico), con test unitario | `series-density.test.ts` › `fits as many labels as their measured width and the gap allow, between 1 and 6`, `never lets two labels of a long series overlap`, `widestLabel`, `createTextMeasurer`, `calibrate` y `axisFont`. `vehicle-stats-section.test.tsx` › `measures the X axis labels with a canvas in the font of the axis`, `scales the measures to the width of a drawn X axis label` y `fits the X axis labels to the chart width (266 px / 1000 px)` |
| Sin solape en móvil ni en escritorio, con año y con letra aumentada | `never lets two labels of a long series overlap` (unitario) y la medida en navegador de abajo |
| Captura móvil con 3000 repostajes | Abajo |
| `pnpm harness --full` en verde | Abajo (pasos uno a uno) |

## Revisión visual y medida de solape (3000 repostajes)

Montaje:
- `pnpm build` de esta rama, servido con `node apps/api/dist/server.js` y `NODE_ENV=production` (como `e2e/server.mjs`), puerto 47731.
- `DATA_DIR` temporal en `/tmp/claude-1000/s/523705794220/scratchpad/axis-year-1tcDEf/data`, en un directorio creado con `mktemp -d`.
- Datos: usuario nuevo y 3001 repostajes diarios desde el 1-1-2017, importados de un CSV de Fuelio (scripts de #129 copiados). Dan 3000 tramos y 99 meses, de 2017 a 2025.
- Medida en Chrome con playwright-core y `es-ES`.

Al acabar paré el servidor por su PID, después de comprobar su línea de órdenes, su cwd y su `DATA_DIR`, y borré el `DATA_DIR`. Tras recompilar la web tuve que reiniciarlo una vez (mismo procedimiento), porque el servidor no sirve los assets nuevos sin reiniciar.

Etiquetas del eje X de «Consumo por tramo» medidas con `getBoundingClientRect`. En ningún caso hay solape (`minGap` ≥ 0) ni etiquetas fuera del SVG.

| Caso | Área de trazado | Etiquetas | Hueco mínimo (px) |
|---|---|---|---|
| Móvil 390 px (claro y oscuro) | 200 | 2 ene 2017, 10 feb 2021 | 37,8 |
| Escritorio 1280 px (claro y oscuro) | 335 | 2 ene 2017, 29 sept 2019, 25 jun 2022 | 42,9 |
| Móvil 320 px (≈ 390 px con zoom del 122 %) | 130 | 2 ene 2017 | — |
| Móvil, etiquetas pintadas a 18 px (como un zoom de texto) | 200 | 2 ene 2017 | — |
| Escritorio, etiquetas a 18 px | 335 | 2 ene 2017, 10 feb 2021 | 74,1 |
| Móvil, perfil de Chrome con letra por defecto 24 y mínima 20 | 219 | 2 ene 2017, 10 feb 2021 | 47,3 |
| Escritorio, mismo perfil | 574 | 6 fechas, de 2 ene 2017 a 7 nov 2023 | 26,1 |

En los gráficos por mes, móvil: 2 (`ene 2017`, `mar 2021`, hueco 50); escritorio: 4 (hueco 33,1). Con la letra aumentada tampoco hay solapes. Detalle completo en `/tmp/claude-1000/s/523705794220/scratchpad/axis-year-1tcDEf/measure.log` y `/tmp/claude-1000/s/523705794220/scratchpad/axis-year-1tcDEf/measure-text18.log`.

Hallazgo que motivó `calibrate`: con la letra mínima de Chrome a 20 px, el estilo computado de la etiqueta SVG dice 20 px, pero Chrome la pinta a 12 px. Sin calibrar, el gráfico se quedaba en 1 etiqueta. Con la calibración salen las que caben de verdad, que son las de la tabla.

El tooltip sigue igual, por ejemplo «17 dic 2019 – 18 dic 2019 · 647 km · Consumo : 6,3 L/100 km».

Capturas (fuera del repo), en `/tmp/claude-1000/s/523705794220/scratchpad/axis-year-1tcDEf/shots/`:
- **Móvil con 3000 repostajes:** `/tmp/claude-1000/s/523705794220/scratchpad/axis-year-1tcDEf/shots/consumption-mobile.png` y la sección entera, `/tmp/claude-1000/s/523705794220/scratchpad/axis-year-1tcDEf/shots/stats-mobile.png`. En esta, la cabecera fija de la app tapa una franja: es un artefacto de la captura por elemento.
- Oscuro: `/tmp/claude-1000/s/523705794220/scratchpad/axis-year-1tcDEf/shots/consumption-mobile-dark.png` y `/tmp/claude-1000/s/523705794220/scratchpad/axis-year-1tcDEf/shots/stats-desktop-dark.png`
- Claro, escritorio: `/tmp/claude-1000/s/523705794220/scratchpad/axis-year-1tcDEf/shots/stats-desktop-light.png`
- Letra aumentada:
  - `/tmp/claude-1000/s/523705794220/scratchpad/axis-year-1tcDEf/shots/consumption-mobile-text18.png`
  - `/tmp/claude-1000/s/523705794220/scratchpad/axis-year-1tcDEf/shots/consumption-mobile-minfont20.png`
  - `/tmp/claude-1000/s/523705794220/scratchpad/axis-year-1tcDEf/shots/stats-desktop-minfont20.png`
  - `/tmp/claude-1000/s/523705794220/scratchpad/axis-year-1tcDEf/shots/consumption-mobile-320.png`
- Tooltips: `consumption-tooltip-*.png` en el mismo directorio.
- Script de medida: `/tmp/claude-1000/s/523705794220/scratchpad/axis-year-1tcDEf/measure.mjs`

## Checks (equivalente a `pnpm harness --full`, paso a paso)

No se lanzó `pnpm harness --full` tal cual, porque arranca las suites en paralelo. Se ejecutaron sus pasos de uno en uno. Antes de cada vitest se comprobó con `pgrep -fa vitest` que no hubiera otro, y todos se lanzaron con `--maxWorkers=4`.

```
node scripts/harness/check.mjs          [OK] Arnés en verde (rama feat/consumption-axis-year)
pnpm lint                               Checked 732 files. No fixes applied.
pnpm typecheck                          apps/api Done, apps/web Done
apps/web        vitest --maxWorkers=4   Test Files 141 passed, Tests 1168 passed
apps/api        vitest --maxWorkers=4   Tests 955 passed
packages/shared vitest --maxWorkers=4   Test Files 47 passed, Tests 387 passed
packages/db     vitest --maxWorkers=4   Tests 3 passed
e2e             vitest --maxWorkers=4   Tests 6 passed
apps/mobile     node --test             tests 45, pass 45
```

Además de la suite completa de web, el directorio `src/features/stats` se ejecutó varias veces mientras iteraba, siempre de una en una. Su test más lento tarda unos 640 ms.

## Decisiones y desviaciones

- **«Abarcan más de un año» se mide con la `endDate` de los tramos**, que es la fecha que muestran las etiquetas. Un único año de etiquetas sigue sin año aunque el primer tramo empiece en diciembre del año anterior: el eje no es ambiguo y el tooltip ya muestra las dos fechas completas.
- **`LONG_SERIES_MIN_TICKS` pasa de 2 a 1.** Con la letra muy grande o en pantallas muy estrechas, dos etiquetas no caben (p. ej. 18 px a 390 px), y el acceptance pide que no se solapen. Un ancho no medido (NaN) da ahora 1 etiqueta en vez de 2. En la práctica no ocurre, porque el ancho inicial es 414 px.
- **El hueco fijo de 70 px se sustituye por el ancho de la etiqueta más ancha + 12 px.** El número de etiquetas depende de la más ancha («sept» en español), así que en el móvil los meses siguen siendo 2, como antes. Con fechas de un solo año («29 ago») caben 3.
- **«Una vez por gráfico».** Por gráfico y render se hace una lectura de estilo computado y una de `getComputedTextLength` de una sola etiqueta, y se crea un canvas cuando cambia la serie o la fuente. Después, `measureText` en memoria para cada etiqueta distinta, sin tocar el DOM. Con 3000 tramos son hasta 3000 `format` + `measureText`, memorizados. Medir solo una muestra no daría la más ancha en todos los idiomas.
- **Calibración con la etiqueta pintada** (`calibrate`): no venía en el encargo. Se añadió porque la medida real demostró que el estilo computado no siempre coincide con lo que se pinta (letra mínima de Chrome). Es una única medida del DOM por gráfico.
- **Canvas:** se usa `OffscreenCanvas` (Chrome 69+, Firefox 105+, Safari 16.4+). Así jsdom, que no lo tiene, cae en el fallback sin registrar el «Not implemented: HTMLCanvasElement.prototype.getContext». Sin canvas, la estimación es 0,6 × tamaño de letra por carácter.

## Avisos (no bloquean)

- Si la fuente web (Plus Jakarta Sans) carga después del primer render, no se vuelve a medir hasta el siguiente render (redimensionar, nuevos datos). El hueco de 12 px absorbe la diferencia entre la fuente de reserva y la definitiva. En todas las medidas la fuente ya estaba cargada.
- La primera etiqueta de «Consumo por tramo» está centrada en el borde izquierdo del área de trazado y entra en la zona del eje Y, como ya pasaba en #129. No se corta.
- Con la letra aumentada en el móvil, el gráfico puede quedarse con 1 etiqueta aunque quepan 2 muy justas: el cálculo es conservador por diseño.
