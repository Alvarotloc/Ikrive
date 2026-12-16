# Design — stats-charts-long-history

## Decisiones a validar en Gate 1

1. **Quitar los puntos, no agrupar tramos.** A partir de 61 tramos la línea de consumo se pinta sin puntos (`dot={false}`). Recharts sigue pintando el punto activo (`activeDot`) bajo el puntero, así que el tramo señalado se ve igual. Los datos y el tooltip no cambian (R3, R4). Agrupar está en «Alternativas descartadas».
2. **Umbral: 60 puntos** (`LONG_SERIES_THRESHOLD`). En el móvil el gráfico mide unos 300 px de ancho: con 60 puntos queda uno cada ~5 px, y los puntos (6 px de diámetro) ya se tocan. Es el mismo umbral para las tres series temporales.
3. **Eje X con como mucho 6 etiquetas en las series largas** (`interval` numérico = `ceil(n / 6) − 1`). Con el `interval` por defecto (`preserveEnd`), Recharts mide en el DOM el texto de cada etiqueta candidata (`getStringSize`) para decidir cuáles caben: con 3000 tramos son 3000 medidas en cada render. Con un `interval` numérico no mide nada (`getNumberIntervalTicks`). El inconveniente es que la última etiqueta no siempre es la del último tramo.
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
/** Most X axis labels of a long series. */
export const LONG_SERIES_MAX_TICKS = 6;

export interface SeriesDensity {
  long: boolean;
  /** `XAxis.interval`: Recharts' default for short series, every n-th label for long ones. */
  interval: 'preserveEnd' | number;
  /** `isAnimationActive` of the series. */
  animate: boolean;
}

export function seriesDensity(length: number): SeriesDensity;
// length ≤ 60 → { long: false, interval: 'preserveEnd', animate: true }
// length > 60 → { long: true, interval: Math.ceil(length / 6) - 1, animate: false }
```

### `apps/web/src/features/stats/stats-charts.tsx`

- `const consumption = seriesDensity(consumptionBySegment.length)`, y lo mismo para `distanceByMonth` y `spendingByMonth`.
- «Consumo por tramo»: `XAxis interval={consumption.interval}`; `Line dot={consumption.long ? false : { r: 3, fill: COLORS.primary }} isAnimationActive={consumption.animate}`. El `Tooltip` (`labelFormatter`, `formatter`) no se toca.
- «Distancia por mes» y «Gasto por mes»: `XAxis interval={…}` y `isAnimationActive={…}` en cada `Bar`. `data` sigue siendo la serie completa.
- «Gasto por categoría»: sin cambios.

No hay textos nuevos (i18n), ni componentes nuevos, ni cambios de estilo. En modo oscuro y en el móvil se ve igual. Los estados vacíos no cambian.

### `CHANGELOG.md`

`[Unreleased]` › `Changed`: «La sección de estadísticas de la ficha abre más rápido con historiales largos: con más de 60 tramos el gráfico de consumo deja de pintar un punto por tramo, los ejes muestran menos fechas y los gráficos largos no se animan al aparecer. Las cifras y lo que muestra cada gráfico al pasar el dedo o el puntero no cambian.»

## Tests

- `series-density.test.ts` (unit, Node): los límites 60/61, `interval` con 61, 3000 y 240 puntos, con `ceil(n / (interval + 1)) ≤ 6`.
- `vehicle-stats-section.test.tsx` (jsdom): un fixture `longHistory` con 3000 tramos generados (fechas consecutivas, consumo y distancia distintos en cada tramo) y 240 meses en `distanceByMonth`/`spendingByMonth`. Las cifras y `spending` son las de `withData`, para comparar. Los selectores son `.recharts-line-dots circle` (puntos), `.recharts-xAxis .recharts-cartesian-axis-tick` (etiquetas) y `.recharts-bar-rectangle` (barras). El tooltip se lee de `.recharts-tooltip-wrapper` tras `fireEvent.mouseMove(wrapper, { clientX, clientY })`.
- La animación (R7) no se ve en el DOM de jsdom. Se cubre con el test unitario de `seriesDensity` (`animate`), y el test de componente de R1 cubre el cableado, porque `dot` e `isAnimationActive` salen del mismo `seriesDensity`.

## Alternativas descartadas

- **Agrupar tramos (p. ej. media semanal o mensual) a partir del umbral.** Bajaría también el número de vértices de la curva, pero el tooltip dejaría de mostrar un tramo real: o muestra una media que no aparece en ningún registro, o tiene que explicar la agrupación. Eso contradice «los tooltips no cambian para los datos que se muestran» y obliga a decidir cómo se ponderan los tramos. La curva es un único `path`: su coste no está en el número de elementos.
- **Muestrear la serie (LTTB o uno de cada n).** Oculta tramos (un consumo anómalo puede desaparecer del gráfico) y rompe R4.
- **Cargar `recharts` en diferido o cambiar de librería.** Ataca el tamaño del bundle, no los 3000 elementos, y es un cambio mucho mayor. Queda fuera.

## Riesgos

- El tooltip en jsdom depende de las coordenadas del `ResizeObserver` falso (480×240). Si una versión futura de Recharts cambia cómo calcula el índice activo, el test de R3 fallaría. Para no depender del índice exacto, el test busca en la serie el tramo cuyas fechas muestra el tooltip y comprueba que su distancia y su consumo son los de ese mismo tramo.
- Con `interval` numérico, algunas etiquetas podrían solaparse en anchos muy estrechos (6 fechas cortas en ~260 px caben). Se revisa con una captura móvil.

## Fuera de alcance

- Rendimiento del resto de la ficha (los historiales ya están paginados en #111) y tamaño del bundle de Recharts.
- Cambiar cómo calculan las series la API o el modo local.
- Zoom, selector de rango de fechas o vista por años.
