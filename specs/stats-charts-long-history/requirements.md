# Requirements — stats-charts-long-history

«Gráficos»: los cuatro de `StatsCharts` (`apps/web/src/features/stats/stats-charts.tsx`): «Distancia por mes», «Consumo por tramo», «Gasto por mes» y «Gasto por categoría». «Serie»: el array que pinta cada uno (`stats.series.distanceByMonth`, `consumptionBySegment`, `spendingByMonth`, `categorySpendingRows(stats.spending)`). «Serie larga»: una serie de más de 60 puntos (`LONG_SERIES_THRESHOLD`). «Serie corta»: 60 puntos o menos.

## Consumo por tramo

## R1
MIENTRAS la serie de «Consumo por tramo» sea larga, el sistema NO DEBE pintar un punto (`circle` de `.recharts-line-dots`) por tramo.

## R2
MIENTRAS la serie de «Consumo por tramo» sea corta, el sistema DEBE pintar un punto de radio 3 por tramo, como ahora.

## R3
CUANDO el usuario pasa el puntero sobre «Consumo por tramo» con una serie larga, el sistema DEBE mostrar el tooltip de un tramo de la serie con el mismo contenido que con una serie corta: fechas de inicio y fin, distancia y consumo formateados como ahora.

## Todos los gráficos de serie temporal

## R4
El sistema DEBE pasar a cada gráfico su serie completa, sin agregar, muestrear ni recortar puntos.

## R5
MIENTRAS la serie de «Consumo por tramo», «Distancia por mes» o «Gasto por mes» sea larga, el sistema DEBE pintar en su eje X como mucho N etiquetas, con N = ⌊ancho medido del área de trazado / 70 px⌋ acotado entre 2 y 6.

«Área de trazado»: el ancho del `ResponsiveContainer` menos el eje Y (56 px) y los márgenes laterales del gráfico (5 + 5 px). Historial: 6 etiquetas fijas → 4 fijas → según el ancho (decisiones del humano del 2026-12-16, ver la decisión 3 del design).

## R6
MIENTRAS la serie de un gráfico sea corta, el sistema DEBE elegir las etiquetas de su eje X como ahora (`interval` por defecto de Recharts, `preserveEnd`).

## R7
MIENTRAS la serie de «Consumo por tramo», «Distancia por mes» o «Gasto por mes» sea larga, el sistema DEBE pintarla sin animación de entrada.

## R8
MIENTRAS la serie de «Distancia por mes» o «Gasto por mes» sea larga, el sistema DEBE seguir pintando una barra por mes y serie con valor distinto de 0, con el tooltip del mes como ahora.

## Cifras

## R9
El sistema NO DEBE cambiar las cifras clave de la sección de estadísticas ni el contenido de «Gasto por categoría» con historiales largos.

## Verificación

## R10
El sistema DEBE pasar `pnpm harness --full` en verde.

## Acceptance → requirements

| Criterio de `feature_list.json` | Requirements |
|---|---|
| Con 3000 repostajes, el gráfico de consumo por tramo no pinta un elemento SVG por tramo (sin puntos a partir de un umbral, o tramos agrupados); hay un test que lo comprueba | R1, R5 |
| Con pocos tramos el gráfico se ve como ahora | R2, R6 |
| Los valores de las estadísticas y los tooltips no cambian para los datos que se muestran | R3, R4, R8, R9 |
| Revisar también el resto de gráficos de stats-charts.tsx con historiales largos | R5, R7, R8, R9 |
| pnpm harness --full pasa en verde | R10 |
