# Design — stats-charts-long-history

## Decisiones a validar en Gate 1

1. **Quitar los puntos, no agrupar tramos.** A partir de 61 tramos la línea de consumo se pinta sin puntos (`dot={false}`). Recharts sigue pintando el punto activo (`activeDot`) bajo el puntero, así que el tramo señalado se ve igual. Los datos y el tooltip no cambian (R3, R4). Agrupar está en «Alternativas descartadas».
2. **Umbral: 60 puntos** (`LONG_SERIES_THRESHOLD`). En el móvil el gráfico mide unos 300 px de ancho: con 60 puntos queda uno cada ~5 px, y los puntos (6 px de diámetro) ya se tocan. Es el mismo umbral para las tres series temporales.
3. **Eje X de las series largas con un número de etiquetas según el ancho.** `N = clamp(⌊anchoTrazado / 70⌋, 2, 6)` y `interval` numérico = `ceil(n / N) − 1`. `anchoTrazado` = ancho que el `ResponsiveContainer` pasa a `onResize` − eje Y (56 px) − márgenes laterales (5 + 5 px, fijados explícitamente con `margin` en los tres gráficos temporales). Con un `interval` numérico, Recharts reparte las etiquetas cada ~`anchoTrazado / N` px, así que cada una tiene al menos 70 px. Las fechas de mes miden 49–58 px (T11), y las fechas con año de #132 («2 ene 2017») caben en ese hueco. Por qué un `interval` numérico: con el de por defecto (`preserveEnd`), Recharts mide en el DOM el texto de cada etiqueta candidata (`getStringSize`), y con 3000 tramos son 3000 medidas en cada render; con un número no mide nada (`getNumberIntervalTicks`). El inconveniente es que la última etiqueta no siempre es la del último tramo. Las series cortas no cambian (R6).
   - **Historial.** (a) 6 etiquetas fijas: en T11 se solapaban en el móvil los tres gráficos. (b) 4 fijas (humano, 2026-12-16): en T11 (2.ª vuelta) «Consumo por tramo» quedaba bien, pero las fechas de mes de los dos gráficos de barras se tocaban. El cálculo de ~66 px por etiqueta usaba el ancho del contenedor (266 px), y el área de trazado mide ~200 px, lo que deja ~50 px por etiqueta. (c) Según el ancho (humano, 2026-12-16): es la versión actual.
   - **A validar: lo que sale con 70 px.** Con las medidas de T11, el área de trazado mide **~200 px en el móvil (390 px) → N = 2** y **~336 px en escritorio (1280 px, dos columnas) → N = 4**. Es menos de lo que se esperaba («6 en escritorio, ~3 en el móvil»): para tener 3 y 6 haría falta un hueco de ~56 px, y entonces no cabría «sept 2022» (58 px) ni las fechas con año de #132. Se mantienen los 70 px que pidió el humano, porque así no hay solape ni con fechas con año. Saldrían 6 con un área de 420 px o más (pantallas de una columna entre ~490 y 1023 px). Si el humano prefiere más etiquetas, solo cambia la constante `LONG_SERIES_TICK_SPACING`.
4. **Sin animación de entrada en las series largas** (`isAnimationActive={false}`). La animación vuelve a pintar todas las barras, o la curva de 3000 puntos, en cada fotograma durante ~1,5 s. Con series cortas se conserva.
5. **Las barras mensuales siguen siendo una por mes.** Su número depende de los meses, no de los registros: 3000 repostajes en 10 años son 120 meses (≤ 360 rectángulos apilados, porque Recharts no pinta los segmentos con valor 0). Agruparlas por año cambiaría lo que dice el tooltip. Sí se les aplican el eje (3) y la animación (4).
6. **«Gasto por categoría» no cambia.** Tiene una fila por categoría (como mucho ~20, el número de enums), no por registro.
7. **Sin pruebas de rendimiento pesadas.** Los tests nuevos montan una vez la sección con 3000 tramos y 240 meses en jsdom, lo mismo que los tests actuales con 2 (unos cientos de ms, un hilo). No hay benchmark ni muchas pasadas. La medida en el móvil real (apertura en frío de la ficha con 3000 repostajes, antes ~2,2 s) es manual y opcional. Si el humano quiere un benchmark automático, hay que acordarlo antes de lanzarlo.

## Estado actual

- `StatsCharts` pinta `LineChart data={consumptionBySegment}` con `dot={{ r: 3, fill }}`: un `circle` por tramo (comprobado en jsdom con Recharts 3.10.1: 3000 tramos → 3000 `circle`, ~3466 nodos SVG; sin puntos → 0 `circle`, ~465 nodos).
- Los tres gráficos de serie temporal usan el `interval` por defecto del `XAxis` y la animación por defecto.
- En jsdom, `fireEvent.mouseMove` sobre `.recharts-wrapper` activa el tooltip (con el `ResizeObserver` falso del test actual). También funciona con `dot={false}`, y el `activeDot` aparece. Así se pueden probar R3 y R8 sin E2E.

## Archivos por capa

### `packages/*`, `apps/api`, `apps/web/src/lib/data-source/`

Sin cambios. Sin migración. Las series las calcula `computeVehicleStats` (API y modo local) y no se tocan (R4, R9).

### `apps/web/src/features/stats/series-density.ts` (nuevo, lógica pura)

```ts
/** Above this many points a series is «long»: no dots, no entry animation and a sparse X axis. */
export const LONG_SERIES_THRESHOLD = 60;
/** Least room, in px, for each X axis label of a long series (month dates are 49–58 px, dates with a year ~60–75). */
export const LONG_SERIES_TICK_SPACING = 70;
/** Fewest and most X axis labels of a long series. */
export const LONG_SERIES_MIN_TICKS = 2;
export const LONG_SERIES_MAX_TICKS = 6;

export interface SeriesDensity {
  long: boolean;
  /** `XAxis.interval`: Recharts' default for short series, every n-th label for long ones. */
  interval: 'preserveEnd' | number;
  /** `isAnimationActive` of the series. */
  animate: boolean;
}

/** Labels that fit on the X axis of a long series drawn `plotWidth` px wide: ⌊plotWidth / 70⌋ within [2, 6]. */
export function longSeriesTickCount(plotWidth: number): number;
// NaN, 0 or negative widths → 2 (LONG_SERIES_MIN_TICKS)

export function seriesDensity(length: number, plotWidth: number): SeriesDensity;
// length ≤ 60 → { long: false, interval: 'preserveEnd', animate: true }   (plotWidth does not matter)
// length > 60 → { long: true, interval: Math.ceil(length / longSeriesTickCount(plotWidth)) - 1, animate: false }
```

`seriesDensity` gana un parámetro en vez de un helper aparte para que el cableado siga siendo una sola llamada por gráfico.

### `apps/web/src/features/stats/stats-charts.tsx`

- Constantes `Y_AXIS_WIDTH = 56` (la usan los `YAxis` de los tres gráficos temporales, para que no se desincronice) y `CHART_MARGIN_X = 10` (márgenes laterales, 5 + 5). Los tres gráficos temporales pasan un `margin` explícito construido a partir de esa constante (`{ left: 5, right: 5, … }`), para no depender del valor por defecto de Recharts (cambio pedido en Gate 2, 2026-12-16). Queda pendiente para #132 sustituir el hueco fijo de 70 px por el ancho medido de las etiquetas.
- `ChartFigure` acepta un `onResize?: (width: number) => void` opcional y lo pasa a `ResponsiveContainer` (`onResize={(width) => onResize?.(width)}`). «Gasto por categoría» no lo usa.
- Un hook local `usePlotWidth()` devuelve `[plotWidth, onResize]`. Empieza en `INITIAL_DIMENSION.width − Y_AXIS_WIDTH − CHART_MARGIN_X` (414 px, el mismo primer pintado que ahora), y `onResize` guarda `width − Y_AXIS_WIDTH − CHART_MARGIN_X` en un `useState`. React no repinta si el valor no cambia. Hay uno por gráfico temporal: los tres miden lo mismo en la rejilla actual, pero así no dependen de eso.
- `const consumption = seriesDensity(consumptionBySegment.length, consumptionWidth)`, y lo mismo para `distanceByMonth` y `spendingByMonth`.
- «Consumo por tramo»: `XAxis interval={consumption.interval}`; `Line dot={consumption.long ? false : { r: 3, fill: COLORS.primary }} isAnimationActive={consumption.animate}`. El `Tooltip` (`labelFormatter`, `formatter`) no se toca.
- «Distancia por mes» y «Gasto por mes»: `XAxis interval={…}` y `isAnimationActive={…}` en cada `Bar`. `data` sigue siendo la serie completa.
- «Gasto por categoría»: sin cambios.

No hay textos nuevos (i18n), ni componentes nuevos, ni cambios de estilo. En modo oscuro y en el móvil se ve igual. Los estados vacíos no cambian.

### `CHANGELOG.md`

`[Unreleased]` › `Changed`: «La sección de estadísticas de la ficha abre más rápido con historiales largos: con más de 60 tramos el gráfico de consumo deja de pintar un punto por tramo, los ejes muestran menos fechas y los gráficos largos no se animan al aparecer. Las cifras y lo que muestra cada gráfico al pasar el dedo o el puntero no cambian.»

## Tests

- `series-density.test.ts` (unit, Node): los límites 60/61 (con cualquier ancho), `longSeriesTickCount` (0, NaN, 100, 200, 279, 280, 336, 420, 1000 px → 2, 2, 2, 2, 3, 4, 4, 6, 6) e `interval` con 61, 240 y 3000 puntos y anchos 200, 336 y 1000, con `ceil(n / (interval + 1)) ≤ longSeriesTickCount(ancho)`.
- **Ancho en jsdom.** El `ResizeObserver` falso de `vehicle-stats-section.test.tsx` informa de `{ width: observedWidth, height: 240 }` en `observe()`, y Recharts llama ahí a `onResize`. En jsdom, `getBoundingClientRect` da 0, pero eso solo llega a `setContainerSize`, no a `onResize`. `observedWidth` es una variable del módulo que vale 480 y se restablece en `beforeEach`. Con 480 el área es de 414 px → 5 etiquetas, y los tests de T6 y T9 comparan con `longSeriesTickCount(414)`. El test de T15 la pone a 266 (área de 200 px, el móvil de T11) → 2 etiquetas, y a 1000 → 6, en los tres gráficos temporales con `longHistory`. Con `withData` y 266 px siguen saliendo las 2 etiquetas de siempre (R6).
- `vehicle-stats-section.test.tsx` (jsdom): un fixture `longHistory` con 3000 tramos generados (fechas consecutivas, consumo y distancia distintos en cada tramo) y 240 meses en `distanceByMonth`/`spendingByMonth`. Las cifras y `spending` son las de `withData`, para comparar. Los selectores son `.recharts-line-dots circle` (puntos), `.recharts-xAxis .recharts-cartesian-axis-tick` (etiquetas) y `.recharts-bar-rectangle` (barras). El tooltip se lee de `.recharts-tooltip-wrapper` tras `fireEvent.mouseMove(wrapper, { clientX, clientY })`.
- La animación (R7) no se ve en el DOM de jsdom. Se cubre con el test unitario de `seriesDensity` (`animate`), y el test de componente de R1 cubre el cableado, porque `dot` e `isAnimationActive` salen del mismo `seriesDensity`.

## Alternativas descartadas

- **Agrupar tramos (p. ej. media semanal o mensual) a partir del umbral.** Bajaría también el número de vértices de la curva, pero el tooltip dejaría de mostrar un tramo real: o muestra una media que no aparece en ningún registro, o tiene que explicar la agrupación. Eso contradice «los tooltips no cambian para los datos que se muestran» y obliga a decidir cómo se ponderan los tramos. La curva es un único `path`: su coste no está en el número de elementos.
- **Muestrear la serie (LTTB o uno de cada n).** Oculta tramos (un consumo anómalo puede desaparecer del gráfico) y rompe R4.
- **Para el eje X: un máximo fijo (6, luego 4, o 3).** Con 6 o con 4 las etiquetas se solapaban en el móvil (T11). Con 3 fijas cabrían, pero en escritorio se perdería información. Ver el historial de la decisión 3.
- **Para el eje X: dejar que Recharts elija (`preserveEnd` con `minTickGap`).** No hay solape, pero vuelve a medir en el DOM el texto de cada etiqueta, que es lo que la decisión 3 quiere evitar con 3000 tramos.
- **Para el eje X: un formato de mes más corto («ene 17»).** Cambia lo que muestra el eje y no ayuda a las fechas con año de #132.
- **Cargar `recharts` en diferido o cambiar de librería.** Ataca el tamaño del bundle, no los 3000 elementos, y es un cambio mucho mayor. Queda fuera.

## Riesgos

- El tooltip en jsdom depende de las coordenadas del `ResizeObserver` falso (480×240). Si una versión futura de Recharts cambia cómo calcula el índice activo, el test de R3 fallaría. Para no depender del índice exacto, el test busca en la serie el tramo cuyas fechas muestra el tooltip y comprueba que su distancia y su consumo son los de ese mismo tramo.
- **El ancho del eje Y y los márgenes son constantes.** Si un `YAxis` cambia de `width` o un gráfico cambia de `margin` sin pasar por las constantes, el área calculada deja de coincidir con la real. Para evitarlo, los tres `YAxis` usan `Y_AXIS_WIDTH` y los tres gráficos pasan `margin={TIME_SERIES_MARGIN}`, construido a partir de `CHART_MARGIN_X` (T16), y un test compara el área de trazado que dibuja Recharts con la que supone el cálculo. El hueco fijo de 70 px por etiqueta sigue siendo una estimación; #132 lo sustituye por el ancho medido de las etiquetas. T11 mide el solape en el navegador real, a 390 px y a 1280 px.
- **Primer pintado.** Antes del primer `onResize` se usan los 414 px iniciales (5 etiquetas). En el móvil se pinta un fotograma con 5 y luego 2. Ese fotograma ya existía con el `initialDimension` actual. Es aceptable.
- **Fechas con año (#132).** «22 sept 2022» puede medir ~75 px. Con N = ⌊ancho / 70⌋ el hueco real es ≥ 70 px y normalmente más (200 / 2 = 100, 336 / 4 = 84), pero en el peor caso quedaría justo. #132 debe volver a medirlo y, si hace falta, subir `LONG_SERIES_TICK_SPACING`.

## Fuera de alcance

- Rendimiento del resto de la ficha (los historiales ya están paginados en #111) y tamaño del bundle de Recharts.
- Cambiar cómo calculan las series la API o el modo local.
- Zoom, selector de rango de fechas o vista por años.
