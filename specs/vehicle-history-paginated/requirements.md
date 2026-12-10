# Requirements — vehicle-history-paginated

«Ficha»: la página `/vehicles/:id`. «Historial»: cada una de sus listas de registros: repostajes (`FuelLogsSection`), mantenimientos (`MaintenanceSection`) y gastos (`ExpensesSection`). «Tamaño de página»: 20 registros (`HISTORY_PAGE_SIZE`). «Orden del historial»: el que ya usa cada sección (`sortFuelLogs`, `sortRecords`, `sortExpenses`), tras aplicar el filtro de categoría si lo hay. «Página `n`»: los registros de las posiciones `(n−1)·20 … n·20−1` de ese orden.

## Paginación

## R1
CUANDO se abre la ficha, cada historial DEBE pintar solo la página 1 (como mucho 20 filas, los registros más recientes).

## R2
CUANDO el usuario pulsa «Siguiente», «Anterior», «Primera» o «Última» en el paginador de un historial, el sistema DEBE pintar la página correspondiente en lugar de la actual, sin añadir sus filas a las ya pintadas.

## R3
MIENTRAS un historial tenga más registros que el tamaño de página, el sistema DEBE mostrar bajo la lista un paginador con el rango visible y el total (p. ej. «21–40 de 3000»).

## R4
MIENTRAS un historial tenga 20 registros o menos, el sistema NO DEBE mostrar su paginador.

## R5
MIENTRAS un historial esté en su primera página, el sistema DEBE desactivar los botones «Primera» y «Anterior» de su paginador.

## R6
MIENTRAS un historial esté en su última página, el sistema DEBE desactivar los botones «Siguiente» y «Última» de su paginador.

## R7
El paginador DEBE ser un `nav` con un nombre accesible propio de su historial y anunciar el rango en una región `aria-live="polite"`.

## R8
CUANDO el usuario cambia el filtro de categoría de mantenimientos o de gastos, el sistema DEBE volver a la página 1 de ese historial.

## R9
SI la página actual deja de existir porque el historial se ha quedado con menos registros (borrado o edición) ENTONCES el sistema DEBE pintar la última página que sí existe.

## R10
CUANDO un historial de mantenimientos se pagina, el sistema DEBE agrupar por año solo los registros de la página actual, con el año como encabezado de cada grupo.

## R16
CUANDO el usuario pulsa un botón del paginador y ese botón queda desactivado en la página nueva, el sistema DEBE mover el foco al botón activo del lado contrario del paginador.

## R17
CUANDO el usuario cambia de página en un historial, el sistema DEBE desplazar la vista al principio de ese historial.

## Orden, totales y backends

## R11
El sistema DEBE pintar en cada página los registros en el orden del historial, de modo que recorrer todas las páginas da la misma secuencia que la lista completa antes de esta feature.

## R12
CUANDO se abre la ficha con 3000 repostajes, el sistema DEBE mostrar las mismas cifras de estadísticas y de gasto en mantenimiento que devuelve la capa de datos, sin calcularlas a partir de las filas pintadas.

## R13
MIENTRAS la app esté en el modo «En este teléfono», el sistema DEBE paginar los historiales igual que con la API (mismo tamaño de página y mismo orden).

## Textos

## R14
El sistema DEBE tener todos los textos del paginador en `es.json` y `en.json`.

## Verificación

## R15
El sistema DEBE pasar `pnpm harness --full` en verde.

## Acceptance → requirements

| Acceptance (`feature_list.json`) | Requirements |
|---|---|
| La ficha del vehículo muestra un número acotado de repostajes (y de mantenimientos y gastos si les pasa lo mismo) y permite ver el resto sin cargar la lista entera en el DOM | R1, R2, R3, R4, R5, R6, R7, R8, R9, R10, R13, R14, R16, R17 |
| Con 3000 repostajes la ficha abre sin pintar las 3000 filas; hay un test que lo comprueba | R1, R12, R13 |
| El orden y los totales del vehículo no cambian | R11, R12 |
| pnpm harness --full pasa en verde | R15 |
